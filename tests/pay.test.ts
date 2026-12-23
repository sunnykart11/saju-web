import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Client } from "@upstash/qstash";
import type { ComputeInput } from "../src/lib/saju/compute.ts";
import { confirmOrder, createPendingOrder, newOrderId, payDeps, refundOrder } from "../src/lib/pay/orders.ts";
import { releaseHeldOrder } from "../src/lib/jobs/hold.ts";
import { allowPerMinute } from "../src/lib/rate-limit.ts";
import { setQstashForTest } from "../src/lib/queue.ts";
import { getOrder, getReport, setRedisForTest, updateOrderStatus } from "../src/lib/store.ts";
import { GET as reportGET } from "../src/app/api/report/[orderId]/route.ts";
import { POST as devStartPOST } from "../src/app/api/dev/start/route.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const input: ComputeInput = { name: "가명", gender: "F", calendar: "solar", year: 1991, month: 3, day: 9, hour: 21, minute: 10, concern: "일", question: null, maritalStatus: "single", asOf: "2026-12-08T12:00:00+09:00" };

type Call = { kind: "confirm" | "cancel"; args: Record<string, unknown> };

describe("토스 결제: 주문 → 승인 → 환불", () => {
  let mem: MemoryRedis;
  const calls: Call[] = [];
  const published: string[] = [];
  const realDeps = { ...payDeps };
  let confirmReply: Awaited<ReturnType<typeof payDeps.confirm>>;
  let cancelReply: Awaited<ReturnType<typeof payDeps.cancel>>;

  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    process.env.MOCK_AI = "1";
    calls.length = 0;
    published.length = 0;
    confirmReply = { ok: true, approvedAt: "2026-12-08T12:30:00+09:00" };
    cancelReply = { ok: true };
    payDeps.confirm = async (args) => (calls.push({ kind: "confirm", args }), confirmReply);
    payDeps.cancel = async (args) => (calls.push({ kind: "cancel", args }), cancelReply);
    setQstashForTest({ publishJSON: async (o: { url: string }) => (published.push(o.url), { messageId: "m" }) } as unknown as Client);
  });
  afterEach(() => {
    setRedisForTest(null);
    setQstashForTest(null);
    payDeps.confirm = realDeps.confirm;
    payDeps.cancel = realDeps.cancel;
    delete process.env.MOCK_AI;
  });

  async function pending() {
    // 특가 기간 밖(정가 34,900원) 시각으로 고정 — 특가는 tests/pricing.test.ts에서 따로 본다
    const { order, orderName } = await createPendingOrder({ productId: "lifetime", input, email: "a@b.c", now: new Date("2027-01-05T12:00:00+09:00") });
    return { order, orderName };
  }

  it("주문번호는 토스 규칙(영문·숫자·-_ 6~64자)이고 매번 다르다", () => {
    const a = newOrderId();
    assert.match(a, /^[A-Za-z0-9_-]{6,64}$/);
    assert.notEqual(a, newOrderId());
  });

  it("주문은 pending·서버 금액 34,900원으로 만들어지고 24시간 TTL이 걸린다", async () => {
    const { order, orderName } = await pending();
    assert.equal(order.status, "pending");
    assert.equal(order.amount, 34900);
    assert.ok(orderName.length > 0);
    const ttl = await mem.ttl(`order:${order.orderId}`);
    assert.ok(ttl > 23 * 3600 && ttl <= 24 * 3600, `ttl ${ttl}`);
  });

  it("금액이 주문과 다르면 토스 승인을 부르지 않고 거절한다", async () => {
    const { order } = await pending();
    const r = await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 100 });
    assert.deepEqual(r, { ok: false, reason: "amount_mismatch" });
    assert.equal(calls.length, 0);
    assert.equal((await getOrder(order.orderId))?.status, "pending");
  });

  it("승인 성공: paid·결제 키·승인 시각 저장, TTL 제거, 생성 시작(승인 시각 기준)", async () => {
    const { order } = await pending();
    const r = await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 34900 });
    assert.equal(r.ok, true);
    assert.ok(r.ok && r.reportUrl.startsWith(`/report/${order.orderId}?t=`));
    const o = await getOrder(order.orderId);
    assert.equal(o?.status, "paid");
    assert.equal(o?.paymentKey, "pk_1");
    assert.equal(o?.approvedAt, "2026-12-08T12:30:00+09:00");
    assert.equal(await mem.ttl(`order:${order.orderId}`), -1);
    assert.ok(published.some((u) => u.endsWith("/api/jobs/generate")));
    assert.ok((await getReport(order.orderId))?.chart, "작성 중 화면용 차트가 먼저 저장된다");
    assert.equal(calls.filter((c) => c.kind === "confirm").length, 1);
    assert.equal(calls[0].args.amount, 34900);
  });

  it("중복 승인(새로고침·뒤로 가기): 토스를 다시 부르지 않고 같은 리포트 주소", async () => {
    const { order } = await pending();
    const first = await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 34900 });
    const again = await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 34900 });
    assert.equal(again.ok, true);
    assert.ok(again.ok && first.ok && again.reportUrl === first.reportUrl && again.already);
    assert.equal(calls.filter((c) => c.kind === "confirm").length, 1);
    assert.equal(published.filter((u) => u.endsWith("/api/jobs/generate")).length, 1);
  });

  it("동시에 두 번 와도 승인은 한 번만(잠금)", async () => {
    const { order } = await pending();
    const [a, b] = await Promise.all([
      confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 34900 }),
      confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 34900 }),
    ]);
    assert.equal(calls.filter((c) => c.kind === "confirm").length, 1);
    assert.ok(a.ok || b.ok);
  });

  it("ALREADY_PROCESSED_PAYMENT는 성공으로 본다", async () => {
    const { order } = await pending();
    confirmReply = { ok: false, code: "ALREADY_PROCESSED_PAYMENT", message: "이미 처리", status: 400 };
    const r = await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 34900 });
    assert.equal(r.ok, true);
    assert.equal((await getOrder(order.orderId))?.status, "paid");
  });

  it("토스 승인 실패면 pending 그대로, 잠금을 풀어 다시 시도할 수 있다", async () => {
    const { order } = await pending();
    confirmReply = { ok: false, code: "REJECT_CARD_COMPANY", message: "거절", status: 400 };
    const r = await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 34900 });
    assert.deepEqual(r, { ok: false, reason: "toss", code: "REJECT_CARD_COMPANY" });
    assert.equal((await getOrder(order.orderId))?.status, "pending");
    assert.equal(await mem.get(`lock:confirm:${order.orderId}`), null);
    assert.equal(published.length, 0);
  });

  it("환불: 멱등 키 refund-{주문번호}로 취소 → refunded·환불 시각, 두 번째는 토스를 부르지 않는다", async () => {
    const { order } = await pending();
    await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 34900 });
    const r = await refundOrder(order.orderId, "CUSTOMER_REQUEST");
    assert.deepEqual(r, { ok: true });
    const cancel = calls.find((c) => c.kind === "cancel");
    assert.equal(cancel?.args.idempotencyKey, `refund-${order.orderId}`);
    assert.equal(cancel?.args.paymentKey, "pk_1");
    const o = await getOrder(order.orderId);
    assert.equal(o?.status, "refunded");
    assert.ok(o?.refundedAt);
    assert.equal(o?.refundReason, "CUSTOMER_REQUEST");
    const again = await refundOrder(order.orderId, "CUSTOMER_REQUEST");
    assert.deepEqual(again, { ok: true, already: true });
    assert.equal(calls.filter((c) => c.kind === "cancel").length, 1);
  });

  it("환불 실패면 상태를 바꾸지 않는다. 결제 키 없는 주문은 환불하지 않는다", async () => {
    const { order } = await pending();
    assert.deepEqual(await refundOrder(order.orderId, "ERROR"), { ok: false, reason: "no_payment" });
    await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 34900 });
    cancelReply = { ok: false, code: "FORBIDDEN_REQUEST", message: "x", status: 403 };
    const r = await refundOrder(order.orderId, "ERROR");
    assert.deepEqual(r, { ok: false, reason: "toss", code: "FORBIDDEN_REQUEST" });
    assert.equal((await getOrder(order.orderId))?.status, "paid");
  });

  it("환불된 주문: 승인 거절, 보류 발송 거부, 리포트 화면은 본문·첫마디 없음", async () => {
    const { order } = await pending();
    await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 34900 });
    await refundOrder(order.orderId, "HELD_TIMEOUT");
    assert.deepEqual(await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 34900 }), { ok: false, reason: "refunded" });
    const rel = await releaseHeldOrder(order.orderId);
    assert.equal(rel.ok, false);
    const res = await reportGET(new Request(`http://x/api/report/${order.orderId}?t=${order.viewToken}`), { params: Promise.resolve({ orderId: order.orderId }) });
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.status, "refunded");
    assert.equal(body.withheld, true);
    assert.equal(body.firstWords, null);
    assert.equal(body.chart, null);
    assert.deepEqual(body.sections, {});
  });

  it("held 주문도 환불되면 발송하지 않는다", async () => {
    const { order } = await pending();
    await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 34900 });
    await updateOrderStatus(order.orderId, { status: "held" });
    await refundOrder(order.orderId, "HELD_TIMEOUT");
    const rel = await releaseHeldOrder(order.orderId);
    assert.equal(rel.ok, false);
    assert.equal((await getOrder(order.orderId))?.status, "refunded");
  });
});

describe("안전장치", () => {
  let mem: MemoryRedis;
  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
  });
  afterEach(() => setRedisForTest(null));

  it("주문 만들기 요청 제한: 같은 IP 분당 10회", async () => {
    const now = new Date("2026-12-08T03:00:10Z");
    for (let i = 0; i < 10; i++) assert.equal(await allowPerMinute("order", "1.2.3.4", 10, now), true);
    assert.equal(await allowPerMinute("order", "1.2.3.4", 10, now), false);
    assert.equal(await allowPerMinute("order", "5.6.7.8", 10, now), true, "다른 IP는 따로 센다");
    assert.equal(await allowPerMinute("order", "1.2.3.4", 10, new Date("2026-12-08T03:01:10Z")), true, "다음 분은 새로 센다");
  });

  it("운영(NODE_ENV=production)에서는 결제 없는 생성 시작(/api/dev/start)이 404", async () => {
    const env = process.env as Record<string, string | undefined>;
    const prev = env.NODE_ENV;
    env.NODE_ENV = "production";
    try {
      const res = await devStartPOST(new Request("http://x/api/dev/start", { method: "POST", body: JSON.stringify({}) }));
      assert.equal(res.status, 404);
    } finally {
      env.NODE_ENV = prev;
    }
  });
});
