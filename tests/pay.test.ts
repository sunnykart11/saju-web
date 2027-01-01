import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Client } from "@upstash/qstash";
import type { ComputeInput } from "../src/lib/saju/compute.ts";
import { confirmOrder, createPendingOrder, newOrderId, payDeps, refundOrder } from "../src/lib/pay/orders.ts";
import { findPayment, type TossPayment, type TossResult } from "../src/lib/pay/toss.ts";
import { releaseHeldOrder } from "../src/lib/jobs/hold.ts";
import { handleGenerate } from "../src/lib/jobs/handlers.ts";
import { runWatchdog } from "../src/lib/jobs/watchdog.ts";
import { allowPerMinute } from "../src/lib/rate-limit.ts";
import { setQstashForTest } from "../src/lib/queue.ts";
import { getOrder, getReport, listOpenOrderIds, setRedisForTest, updateOrderStatus } from "../src/lib/store.ts";
import { GET as reportGET } from "../src/app/api/report/[orderId]/route.ts";
import { POST as devStartPOST } from "../src/app/api/dev/start/route.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const input: ComputeInput = { name: "가명", gender: "F", calendar: "solar", year: 1991, month: 3, day: 9, hour: 21, minute: 10, concern: "일", question: null, maritalStatus: "single", asOf: "2026-12-08T12:00:00+09:00" };

type Call = { kind: "confirm" | "cancel" | "find"; args: Record<string, unknown> };
const NO_REPLY = new Error("socket hang up");

describe("토스 결제: 주문 → 승인 → 환불", () => {
  let mem: MemoryRedis;
  const calls: Call[] = [];
  const published: string[] = [];
  const realDeps = { ...payDeps };
  let confirmReply: TossResult | Error;
  let cancelReply: Awaited<ReturnType<typeof payDeps.cancel>>;
  let findReply: TossPayment | null | Error;

  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    process.env.MOCK_AI = "1";
    calls.length = 0;
    published.length = 0;
    confirmReply = { ok: true, approvedAt: "2026-12-08T12:30:00+09:00" };
    cancelReply = { ok: true };
    findReply = null;
    const reply = <T>(r: T | Error): T => {
      if (r instanceof Error) throw r;
      return r;
    };
    payDeps.confirm = async (args) => (calls.push({ kind: "confirm", args }), reply(confirmReply));
    payDeps.cancel = async (args) => (calls.push({ kind: "cancel", args }), cancelReply);
    payDeps.find = async (key) => (calls.push({ kind: "find", args: { key } }), reply(findReply));
    setQstashForTest({ publishJSON: async (o: { url: string }) => (published.push(o.url), { messageId: "m" }) } as unknown as Client);
  });
  afterEach(() => {
    setRedisForTest(null);
    setQstashForTest(null);
    Object.assign(payDeps, realDeps);
    delete process.env.MOCK_AI;
  });
  const count = (kind: Call["kind"]) => calls.filter((c) => c.kind === kind).length;
  const pay = (orderId: string, paymentKey = "pk_1") => confirmOrder({ orderId, paymentKey, amount: 19900 });
  const taken: TossResult = { ok: false, code: "ALREADY_PROCESSED_PAYMENT", message: "이미 처리", status: 400 };
  const paidOf = (orderId: string, extra: Partial<TossPayment> = {}): TossPayment => ({ orderId, totalAmount: 19900, state: "DONE", approvedAt: "2026-12-08T12:29:00+09:00", ...extra });

  async function pending() {
    // 특가 기간 밖(정가 19,900원) 시각으로 고정 — 특가는 tests/pricing.test.ts에서 따로 본다
    const { order, orderName } = await createPendingOrder({ productId: "lifetime", input, email: "a@b.c", now: new Date("2027-01-05T12:00:00+09:00") });
    return { order, orderName };
  }

  it("주문번호는 토스 규칙(영문·숫자·-_ 6~64자)이고 매번 다르다", () => {
    const a = newOrderId();
    assert.match(a, /^[A-Za-z0-9_-]{6,64}$/);
    assert.notEqual(a, newOrderId());
  });

  it("주문은 pending·서버 금액 19,900원으로 만들어지고 24시간 TTL이 걸린다", async () => {
    const { order, orderName } = await pending();
    assert.equal(order.status, "pending");
    assert.equal(order.amount, 19900);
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
    const r = await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 19900 });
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
    assert.equal(calls[0].args.amount, 19900);
  });

  it("중복 승인(새로고침·뒤로 가기): 토스를 다시 부르지 않고 같은 리포트 주소", async () => {
    const { order } = await pending();
    const first = await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 19900 });
    const again = await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 19900 });
    assert.equal(again.ok, true);
    assert.ok(again.ok && first.ok && again.reportUrl === first.reportUrl && again.already);
    assert.equal(calls.filter((c) => c.kind === "confirm").length, 1);
    assert.equal(published.filter((u) => u.endsWith("/api/jobs/generate")).length, 1);
  });

  it("동시에 두 번 와도 승인은 한 번만(잠금)", async () => {
    const { order } = await pending();
    const [a, b] = await Promise.all([
      confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 19900 }),
      confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 19900 }),
    ]);
    assert.equal(calls.filter((c) => c.kind === "confirm").length, 1);
    assert.ok(a.ok || b.ok);
  });

  it("이미 처리된 결제(ALREADY_PROCESSED_PAYMENT)는 이 주문의 결제가 끝난 것일 때만 성공으로 본다", async () => {
    const { order } = await pending();
    confirmReply = taken;
    findReply = paidOf(order.orderId);
    assert.equal((await pay(order.orderId)).ok, true);
    const o = await getOrder(order.orderId);
    assert.deepEqual([o?.status, o?.approvedAt, o?.confirming], ["paid", "2026-12-08T12:29:00+09:00", undefined]);
  });

  it("다른 주문에 쓴 결제 키, 금액이 다르거나 취소된 결제로는 리포트를 받지 못한다", async () => {
    const wrong: [TossPayment | null, string][] = [
      [paidOf("o_other_order"), "OTHER_PAYMENT"],
      [null, "NOT_FOUND_PAYMENT"],
    ];
    const { order } = await pending();
    wrong.push([paidOf(order.orderId, { totalAmount: 990 }), "OTHER_PAYMENT"], [paidOf(order.orderId, { state: "CANCELED" }), "CANCELED"], [paidOf(order.orderId, { state: "EXPIRED" }), "EXPIRED"]);
    confirmReply = taken;
    for (const [found, code] of wrong) {
      findReply = found;
      assert.deepEqual(await pay(order.orderId), { ok: false, reason: "toss", code });
      const o = await getOrder(order.orderId);
      assert.deepEqual([o?.status, o?.paymentKey, o?.confirming], ["pending", undefined, undefined], code);
    }
    assert.equal(published.length, 0);
    // 그 뒤에 제대로 결제하면 된다
    confirmReply = { ok: true, approvedAt: "2026-12-08T12:30:00+09:00", state: "DONE" };
    assert.equal((await pay(order.orderId, "pk_2")).ok, true);
  });

  it("토스의 답을 못 받거나 토스 쪽 오류(5xx)면 결제를 찾아보고, 결제됐으면 이어 간다", async () => {
    for (const reply of [NO_REPLY, { ok: false, code: "FAILED_INTERNAL_SYSTEM_PROCESSING", message: "", status: 500 }, { ok: false, code: "HTTP_504", message: "", status: 504 }] as (TossResult | Error)[]) {
      const { order } = await pending();
      confirmReply = reply;
      findReply = paidOf(order.orderId);
      assert.equal((await pay(order.orderId)).ok, true);
      assert.equal((await getOrder(order.orderId))?.paymentKey, "pk_1");
    }
    assert.equal(published.length, 3);
  });

  it("찾아봐도 모르면 '결제되지 않았다'고 하지 않는다(checking). 다시 물어보면 새로 승인하지 않고 끝낸다", async () => {
    const { order } = await pending();
    confirmReply = NO_REPLY;
    for (const found of [NO_REPLY, paidOf(order.orderId, { state: "IN_PROGRESS" })]) {
      findReply = found;
      assert.deepEqual(await pay(order.orderId), { ok: false, reason: "checking", code: "NETWORK" });
      const o = await getOrder(order.orderId);
      assert.deepEqual([o?.status, o?.confirming?.key], ["pending", "pk_1"]);
      assert.equal(await mem.get(`lock:confirm:${order.orderId}`), null);
    }
    const asked = count("confirm");
    // 같은 주문을 다른 결제로 또 내려고 하면 앞의 결제가 분명해질 때까지 승인하지 않는다
    findReply = NO_REPLY;
    assert.deepEqual(await pay(order.orderId, "pk_2"), { ok: false, reason: "checking", code: "EARLIER" });
    findReply = paidOf(order.orderId);
    assert.equal((await pay(order.orderId)).ok, true);
    assert.equal(count("confirm"), asked, "이미 된 결제를 찾았으니 다시 승인하지 않는다");
    assert.equal(published.length, 1);
  });

  it("토스가 아직 승인하지 않은 결제면 다시 승인한다", async () => {
    const { order } = await pending();
    confirmReply = { ok: false, code: "FAILED_PAYMENT_INTERNAL_SYSTEM_PROCESSING", message: "", status: 500 };
    findReply = paidOf(order.orderId, { state: "IN_PROGRESS" });
    assert.equal((await pay(order.orderId)).ok, false);
    confirmReply = { ok: true, approvedAt: "2026-12-08T12:31:00+09:00", state: "DONE" };
    assert.equal((await pay(order.orderId)).ok, true);
    assert.equal((await getOrder(order.orderId))?.approvedAt, "2026-12-08T12:31:00+09:00");
  });

  it("손님이 창을 닫아도 감시 작업이 결제된 주문을 찾아 리포트를 만든다(5분 뒤, 새로 승인하지 않음)", async () => {
    const { order } = await pending();
    confirmReply = NO_REPLY;
    findReply = NO_REPLY;
    await pay(order.orderId);
    assert.deepEqual(await listOpenOrderIds(), [order.orderId]);
    const asked = count("confirm");
    findReply = paidOf(order.orderId);
    await runWatchdog(Date.now() + 60_000);
    assert.equal((await getOrder(order.orderId))?.status, "pending", "아직 승인 요청이 끝나지 않았을 수 있다");
    assert.equal((await runWatchdog(Date.now() + 6 * 60_000)).requeued, 1);
    const o = await getOrder(order.orderId);
    assert.deepEqual([o?.status, o?.paymentKey, o?.approvedAt, o?.confirming], ["paid", "pk_1", "2026-12-08T12:29:00+09:00", undefined]);
    assert.equal(published.length, 1);
    assert.equal(count("confirm"), asked);
    assert.equal(await mem.ttl(`order:${order.orderId}`), -1);
  });

  it("감시 작업: 결제되지 않았으면 표시만 지우고, 토스가 답하지 않으면 다음에 다시 본다", async () => {
    const { order } = await pending();
    confirmReply = NO_REPLY;
    findReply = NO_REPLY;
    await pay(order.orderId);
    assert.equal((await runWatchdog(Date.now() + 6 * 60_000)).requeued, 0);
    assert.ok((await getOrder(order.orderId))?.confirming);
    findReply = paidOf(order.orderId, { state: "EXPIRED" });
    assert.equal((await runWatchdog(Date.now() + 40 * 60_000)).requeued, 0);
    const o = await getOrder(order.orderId);
    assert.deepEqual([o?.status, o?.confirming], ["pending", undefined]);
    assert.deepEqual(await listOpenOrderIds(), []);
    assert.equal(published.length, 0);
  });

  it("입금을 기다리는 가상계좌는 받지 않고 바로 취소한다", async () => {
    const { order } = await pending();
    confirmReply = { ok: true, state: "WAITING_FOR_DEPOSIT" };
    assert.deepEqual(await pay(order.orderId), { ok: false, reason: "toss", code: "WAITING_FOR_DEPOSIT" });
    assert.equal(count("cancel"), 1);
    assert.equal((await getOrder(order.orderId))?.status, "pending");
    assert.equal(published.length, 0);
  });

  it("결제된 주문의 열람 주소는 그 결제를 한 화면(결제 키)에만 준다", async () => {
    const { order } = await pending();
    await pay(order.orderId);
    assert.deepEqual(await pay(order.orderId, "pk_guess"), { ok: false, reason: "not_found" });
    assert.equal((await pay(order.orderId)).ok, true);
  });

  it("결제 조회: 결제 키로 주문번호·금액·상태를 읽는다. 없는 결제는 null, 토스 오류는 던진다", async () => {
    const had = process.env.TOSS_SECRET_KEY;
    process.env.TOSS_SECRET_KEY = "test_gsk_x";
    try {
      const seen: [string, string][] = [];
      const fake = (status: number, body: unknown) => (async (url: string, init?: RequestInit) => (seen.push([init?.method ?? "GET", url]), new Response(JSON.stringify(body), { status }))) as unknown as typeof fetch;
      assert.deepEqual(await findPayment("pk/1", fake(200, { orderId: "o_1", totalAmount: 19900, status: "DONE", approvedAt: "2026-12-08T12:29:00+09:00" })), { orderId: "o_1", totalAmount: 19900, state: "DONE", approvedAt: "2026-12-08T12:29:00+09:00" });
      assert.equal(await findPayment("pk", fake(404, { code: "NOT_FOUND_PAYMENT" })), null);
      await assert.rejects(findPayment("pk", fake(500, {})));
      assert.deepEqual(seen[0], ["GET", "https://api.tosspayments.com/v1/payments/pk%2F1"]);
    } finally {
      if (had === undefined) delete process.env.TOSS_SECRET_KEY;
      else process.env.TOSS_SECRET_KEY = had;
    }
  });

  it("토스 승인 실패면 pending 그대로, 잠금을 풀어 다시 시도할 수 있다", async () => {
    const { order } = await pending();
    confirmReply = { ok: false, code: "REJECT_CARD_COMPANY", message: "거절", status: 400 };
    const r = await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 19900 });
    assert.deepEqual(r, { ok: false, reason: "toss", code: "REJECT_CARD_COMPANY" });
    assert.equal((await getOrder(order.orderId))?.status, "pending");
    assert.equal(await mem.get(`lock:confirm:${order.orderId}`), null);
    assert.equal(published.length, 0);
  });

  it("환불: 멱등 키 refund-{주문번호}로 취소 → refunded·환불 시각, 두 번째는 토스를 부르지 않는다", async () => {
    const { order } = await pending();
    await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 19900 });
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
    await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 19900 });
    cancelReply = { ok: false, code: "FORBIDDEN_REQUEST", message: "x", status: 403 };
    const r = await refundOrder(order.orderId, "ERROR");
    assert.deepEqual(r, { ok: false, reason: "toss", code: "FORBIDDEN_REQUEST" });
    assert.equal((await getOrder(order.orderId))?.status, "paid");
  });

  it("환불된 주문: 승인 거절, 보류 발송 거부, 리포트 화면은 본문·첫마디 없음", async () => {
    const { order } = await pending();
    await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 19900 });
    await refundOrder(order.orderId, "HELD_TIMEOUT");
    assert.deepEqual(await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 19900 }), { ok: false, reason: "refunded" });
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
    await confirmOrder({ orderId: order.orderId, paymentKey: "pk_1", amount: 19900 });
    await updateOrderStatus(order.orderId, { status: "held" });
    await refundOrder(order.orderId, "HELD_TIMEOUT");
    const rel = await releaseHeldOrder(order.orderId);
    assert.equal(rel.ok, false);
    assert.equal((await getOrder(order.orderId))?.status, "refunded");
  });
});

describe("토스 상점관리자에서 직접 취소한 리포트 결제(2027-01-01)", () => {
  it("환불한 주문으로 바뀌어 리포트 화면이 닫히고, 남은 생성·발송도 하지 않는다. 우리가 토스에 취소를 다시 부르지는 않는다", async () => {
    const mem = new MemoryRedis();
    setRedisForTest(mem as never);
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    const real = { ...payDeps };
    const published: string[] = [];
    setQstashForTest({ publishJSON: async (o: { url: string }) => (published.push(o.url), { messageId: "m" }) } as unknown as Client);
    const cancels: unknown[] = [];
    let state = "DONE";
    const { order } = await createPendingOrder({ productId: "lifetime", input, now: new Date("2027-01-05T12:00:00+09:00") });
    payDeps.confirm = async () => ({ ok: true, approvedAt: "2027-01-05T12:01:00+09:00" });
    payDeps.cancel = async (a) => (cancels.push(a), { ok: true });
    payDeps.find = async () => ({ orderId: order.orderId, totalAmount: 19900, state });
    try {
      assert.equal((await confirmOrder({ orderId: order.orderId, paymentKey: "pk_r", amount: 19900 })).ok, true);
      const now = Date.parse("2027-01-05T12:10:00+09:00");
      assert.equal((await runWatchdog(now)).cancelled, 0);
      assert.equal((await getOrder(order.orderId))?.status, "paid");
      state = "CANCELED";
      assert.equal((await runWatchdog(now)).cancelled, 1);
      const o = await getOrder(order.orderId);
      assert.deepEqual([o?.status, o?.refundAmount, o?.refundReason], ["refunded", 19900, "TOSS_CONSOLE"]);
      assert.equal((await runWatchdog(now)).cancelled, 0);
      assert.equal(cancels.length, 0);
      assert.deepEqual(await handleGenerate(order.orderId), { ok: true, skipped: true });
    } finally {
      Object.assign(payDeps, real);
      setRedisForTest(null);
      setQstashForTest(null);
    }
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
