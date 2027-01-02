import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Client } from "@upstash/qstash";
import { GET as adminGET, POST as adminPOST } from "../src/app/api/admin/pouch/route.ts";
import { POST as deletePOST } from "../src/app/api/member/delete/route.ts";
import { POST as confirmPOST } from "../src/app/api/pay/confirm/route.ts";
import { POST as webhookPOST } from "../src/app/api/pay/webhook/route.ts";
import { POST as orderPOST } from "../src/app/api/pouch/order/route.ts";

import { getPouchPack } from "../src/config/pouch.ts";
import { runHeldChecks } from "../src/lib/jobs/hold.ts";
import { saveTalk } from "../src/lib/disciple/talk.ts";
import { runWatchdog } from "../src/lib/jobs/watchdog.ts";
import { deleteMember, type Member } from "../src/lib/member/members.ts";
import { addPouch, lotsLeft, memberLock, pouchBalance, pouchLog, takePouch, type PouchLog } from "../src/lib/member/pouch.ts";
import { confirmOrder, createPouchOrder, payDeps, refundOrder } from "../src/lib/pay/orders.ts";
import { creditPouchOrder, pouchOrderRows, refundPouchOrder, refundUntil, type PouchOrderRow } from "../src/lib/pay/pouch-orders.ts";
import { cancelPayment, type TossPayment, type TossResult } from "../src/lib/pay/toss.ts";
import { setQstashForTest } from "../src/lib/queue.ts";
import { getOrder, listOpenOrderIds, setRedisForTest, updateOrderStatus } from "../src/lib/store.ts";
import { Browser } from "./helpers/browser.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const BOUGHT = "2027-01-05T12:00:00+09:00";
const at = (iso: string) => new Date(iso);
const LATER = at("2027-01-06T12:00:00+09:00");
type Cancel = Parameters<typeof payDeps.cancel>[0];
const ADMIN_KEY = "test-admin-key-0123456789";
const admin = (key: string | null, body?: unknown) =>
  new Request("https://www.hyeanassi.kr/api/admin/pouch", { method: body ? "POST" : "GET", headers: { ...(key ? { "x-admin-key": key } : {}), "x-forwarded-for": "9.9.9.9" }, ...(body ? { body: JSON.stringify(body) } : {}) });

describe("복주머니 사기와 환불", () => {
  let mem: MemoryRedis;
  let member: Member;
  let phone: Browser;
  const real = { ...payDeps };
  const savedEnv: Record<string, string | undefined> = {};
  let confirms: { orderId: string; amount: number }[] = [];
  let cancels: Cancel[] = [];
  let published: string[] = [];
  let confirmReply: TossResult;
  let cancelReply: () => Promise<TossResult>;
  let found: TossPayment | null;

  beforeEach(async () => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    for (const k of ["PAYLOAD_ENCRYPTION_KEY", "TOSS_CLIENT_KEY", "DISCIPLE_CHAT", "OPS_EMAIL", "ADMIN_KEY"]) savedEnv[k] = process.env[k];
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    process.env.TOSS_CLIENT_KEY = "test_gck_x";
    process.env.ADMIN_KEY = ADMIN_KEY;
    delete process.env.DISCIPLE_CHAT;
    delete process.env.OPS_EMAIL;
    confirms = [];
    cancels = [];
    published = [];
    confirmReply = { ok: true, approvedAt: BOUGHT };
    cancelReply = async () => ({ ok: true });
    payDeps.confirm = async (a) => (confirms.push({ orderId: a.orderId, amount: a.amount }), confirmReply);
    payDeps.cancel = async (a) => (cancels.push(a), cancelReply());
    found = null;
    payDeps.find = async () => found;
    setQstashForTest({ publishJSON: async (o: { url: string }) => (published.push(o.url), { messageId: "m" }) } as unknown as Client);
    phone = new Browser();
    member = await phone.login("100");
  });
  afterEach(() => {
    setRedisForTest(null);
    setQstashForTest(null);
    Object.assign(payDeps, real);
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const balance = () => pouchBalance(member.userId);
  const kinds = async () => (await pouchLog(member.userId)).map((l) => `${l.kind}${l.n}`);
  async function buy(pack = "p5"): Promise<string> {
    const { order } = await createPouchOrder({ userId: member.userId, pack: getPouchPack(pack)!, back: "/ask/hong", now: at(BOUGHT) });
    const r = await confirmOrder({ orderId: order.orderId, paymentKey: `pk_${order.orderId}`, amount: order.amount });
    assert.equal(r.ok, true);
    return order.orderId;
  }
  const gift = () => addPouch(member.userId, { at: BOUGHT, kind: "gift", n: 1 });
  const use = async (n: number) => {
    for (let i = 0; i < n; i++) assert.equal((await takePouch(member.userId, "hong")).ok, true);
  };
  /** 마지막 질문의 답이 저장됐다 */
  const answered = async () => saveTalk(member.userId, "hong", { at: BOUGHT, question: "q", answer: "a", next: [], paid: (await pouchLog(member.userId)).at(-1)!.at, birth: "b" });

  it("주문은 로그인한 회원만, 금액은 서버 가격표로만 만든다", async () => {
    const res = await orderPOST(phone.request("/api/pouch/order", { body: { pack: "p5", amount: 1, back: "https://evil.com" } }));
    const r = (await res.json()) as { orderId: string; amount: number; orderName: string; clientKey: string };
    assert.deepEqual([r.amount, r.orderName, r.clientKey], [4800, "복주머니 5개", "test_gck_x"]);
    const o = await getOrder(r.orderId);
    assert.match(r.orderId, /^p_[A-Za-z0-9_-]{24}$/);
    assert.equal(o?.status, "pending");
    assert.deepEqual(o?.pouch, { userId: member.userId, count: 5, back: "/pouch" });
    assert.ok((await mem.ttl(`order:${r.orderId}`)) > 0);
    assert.equal((await orderPOST(new Browser().request("/api/pouch/order", { body: { pack: "p5" } }))).status, 401);
    assert.equal((await orderPOST(phone.request("/api/pouch/order", { body: { pack: "p100" } }))).status, 400);
    assert.equal((await orderPOST(phone.request("/api/pouch/order", { body: { pack: "p5" }, origin: "https://evil.com" }))).status, 403);
    process.env.DISCIPLE_CHAT = "0";
    assert.equal((await orderPOST(phone.request("/api/pouch/order", { body: { pack: "p5" } }))).status, 503);
  });

  it("승인되면 복주머니를 넣고 오던 화면으로 보낸다. 리포트는 만들지 않는다", async () => {
    const { order } = await createPouchOrder({ userId: member.userId, pack: getPouchPack("p11")!, back: "/ask/hong", now: at(BOUGHT) });
    // 결제 앱이 로그인하지 않은 다른 브라우저로 돌아와도 주문에 적힌 회원에게 들어간다
    const res = await confirmPOST(new Browser("9.9.9.9").request("/api/pay/confirm", { body: { orderId: order.orderId, paymentKey: "pk", amount: 9900 } }));
    assert.deepEqual(await res.json(), { ok: true, reportUrl: "/ask/hong?paid=1", orderName: "복주머니 11개", amount: 9900, already: false, pouch: true, guest: false });
    assert.equal(await balance(), 11);
    assert.deepEqual(await kinds(), ["buy11"]);
    assert.equal((await getOrder(order.orderId))?.status, "credited");
    assert.equal(await mem.ttl(`order:${order.orderId}`), -1);
    assert.deepEqual(published, []);
  });

  it("새로고침·동시 요청·감시 작업이 겹쳐도 한 번만 들어간다", async () => {
    const id = await buy();
    const again = await confirmOrder({ orderId: id, paymentKey: `pk_${id}`, amount: 4800 });
    assert.ok(again.ok && again.already && again.pouch);
    await Promise.all([creditPouchOrder(id), creditPouchOrder(id), creditPouchOrder(id)]);
    await runWatchdog(Date.now() + 3600_000);
    assert.equal(await balance(), 5);
    assert.equal(confirms.length, 1);
  });

  it("승인 뒤 넣기 전에 끊겼으면 새로고침이나 감시 작업이 채운다(생성·환불하지 않는다)", async () => {
    for (const recover of ["refresh", "watchdog"] as const) {
      const { order } = await createPouchOrder({ userId: member.userId, pack: getPouchPack("p3")!, back: "/pouch", now: at(BOUGHT) });
      await updateOrderStatus(order.orderId, { status: "paid", paymentKey: "pk", approvedAt: BOUGHT });
      const before = await balance();
      if (recover === "refresh") assert.ok((await confirmOrder({ orderId: order.orderId, paymentKey: "pk", amount: 2900 })).ok);
      else {
        // 15분이 지나기 전에는 건드리지 않는다
        await runWatchdog(Date.parse(BOUGHT) + 60_000);
        assert.equal(await balance(), before);
        assert.equal((await runWatchdog(Date.parse(BOUGHT) + 16 * 60_000)).requeued, 1);
      }
      assert.equal(await balance(), before + 3, recover);
      assert.equal((await getOrder(order.orderId))?.status, "credited");
    }
    assert.deepEqual([published, cancels, confirms], [[], [], []]);
  });

  it("넣은 뒤 상태를 바꾸기 전에 끊겼어도 두 번 넣지 않는다", async () => {
    const id = await buy();
    await updateOrderStatus(id, { status: "paid" });
    assert.equal(await creditPouchOrder(id), "already");
    assert.equal(await balance(), 5);
    assert.equal((await getOrder(id))?.status, "credited");
  });

  it("금액이 다르거나 토스가 거절하면 넣지 않는다", async () => {
    const { order } = await createPouchOrder({ userId: member.userId, pack: getPouchPack("p1")!, back: "/pouch", now: at(BOUGHT) });
    assert.deepEqual(await confirmOrder({ orderId: order.orderId, paymentKey: "pk", amount: 1 }), { ok: false, reason: "amount_mismatch" });
    confirmReply = { ok: false, code: "REJECT_CARD_COMPANY", message: "", status: 400 };
    assert.deepEqual(await confirmOrder({ orderId: order.orderId, paymentKey: "pk", amount: 990 }), { ok: false, reason: "toss", code: "REJECT_CARD_COMPANY" });
    assert.equal(await balance(), 0);
  });

  it("한 번 낸 990원으로 다른 묶음을 받지 못한다", async () => {
    const first = (await createPouchOrder({ userId: member.userId, pack: getPouchPack("p1")!, back: "/pouch", now: at(BOUGHT) })).order;
    assert.equal((await confirmOrder({ orderId: first.orderId, paymentKey: "pk_1", amount: 990 })).ok, true);
    const big = (await createPouchOrder({ userId: member.userId, pack: getPouchPack("p11")!, back: "/pouch", now: at(BOUGHT) })).order;
    confirmReply = { ok: false, code: "ALREADY_PROCESSED_PAYMENT", message: "", status: 400 };
    found = { orderId: first.orderId, totalAmount: 990, state: "DONE", approvedAt: BOUGHT };
    assert.deepEqual(await confirmOrder({ orderId: big.orderId, paymentKey: "pk_1", amount: 9900 }), { ok: false, reason: "toss", code: "OTHER_PAYMENT" });
    assert.equal(await balance(), 1);
  });

  it("토스의 답을 못 받았어도 결제됐으면 감시 작업이 넣어 준다", async () => {
    const { order } = await createPouchOrder({ userId: member.userId, pack: getPouchPack("p5")!, back: "/pouch", now: at(BOUGHT) });
    confirmReply = { ok: false, code: "HTTP_504", message: "", status: 504 };
    found = { orderId: order.orderId, totalAmount: 4800, state: "IN_PROGRESS" };
    assert.deepEqual(await confirmOrder({ orderId: order.orderId, paymentKey: "pk", amount: 4800 }), { ok: false, reason: "checking", code: "HTTP_504" });
    found = { orderId: order.orderId, totalAmount: 4800, state: "DONE", approvedAt: BOUGHT };
    assert.equal((await runWatchdog(Date.now() + 6 * 60_000)).requeued, 1);
    assert.equal(await balance(), 5);
    assert.equal((await getOrder(order.orderId))?.status, "credited");
  });

  it("넣기 전에 환불이 시작된 주문은 새로고침해도 넣지 않는다", async () => {
    const { order } = await createPouchOrder({ userId: member.userId, pack: getPouchPack("p11")!, back: "/pouch", now: at(BOUGHT) });
    await updateOrderStatus(order.orderId, { status: "paid", paymentKey: "pk", approvedAt: BOUGHT });
    cancelReply = async () => {
      throw new Error("socket hang up");
    };
    assert.deepEqual(await refundPouchOrder(order.orderId, "ERROR", { full: true }), { ok: false, reason: "pending", code: "NETWORK" });
    assert.deepEqual(await confirmOrder({ orderId: order.orderId, paymentKey: "pk", amount: 9900 }), { ok: false, reason: "refunded" });
    assert.equal(await balance(), 0);
    cancelReply = async () => ({ ok: true });
    await runWatchdog(Date.now() + 16 * 60_000);
    assert.deepEqual([(await getOrder(order.orderId))?.status, await balance()], ["refunded", 0]);
  });

  it("결제하는 사이 탈퇴했으면 승인하지 않고, 승인과 겹쳤으면 전액 환불한다", async () => {
    const a = (await createPouchOrder({ userId: member.userId, pack: getPouchPack("p5")!, back: "/pouch", now: at(BOUGHT) })).order;
    const b = (await createPouchOrder({ userId: member.userId, pack: getPouchPack("p5")!, back: "/pouch", now: at(BOUGHT) })).order;
    payDeps.confirm = async () => {
      await deleteMember(member);
      return { ok: true, approvedAt: BOUGHT };
    };
    assert.deepEqual(await confirmOrder({ orderId: a.orderId, paymentKey: "pk_a", amount: 4800 }), { ok: false, reason: "refunded" });
    assert.deepEqual(cancels.map((c) => [c.paymentKey, c.cancelAmount]), [["pk_a", undefined]]);
    assert.equal((await getOrder(a.orderId))?.refundAmount, 4800);
    assert.deepEqual(await confirmOrder({ orderId: b.orderId, paymentKey: "pk_b", amount: 4800 }), { ok: false, reason: "member_gone" });
    assert.deepEqual(await mem.keys("pouch:m_*"), []);
  });

  it("환불: 선물을 먼저 쓴 것으로 보고, 낸 돈에서 쓴 개수 × 990원을 뺀다", async () => {
    await gift();
    const id = await buy("p5");
    await use(3); // 선물 1 + 산 것 2
    const listed = async () => (await pouchOrderRows()).map((x) => [x.used, x.amount, x.until, x.state]);
    assert.deepEqual(await listed(), [[2, 2820, "2027-01-12", "ok"]]);
    assert.deepEqual(await refundPouchOrder(id, "CUSTOMER_REQUEST", { now: LATER }), { ok: true, amount: 2820 });
    assert.equal(cancels[0].cancelAmount, 2820);
    assert.equal(cancels[0].cancelReason, "고객 요청");
    assert.equal(await balance(), 0);
    assert.deepEqual(await kinds(), ["gift1", "buy5", "use-1", "use-1", "use-1", "refund-3"]);
    const o = await getOrder(id);
    assert.deepEqual([o?.status, o?.refundAmount, o?.refundReason, o?.refunding], ["refunded", 2820, "CUSTOMER_REQUEST", undefined]);
    assert.deepEqual((await listed()).map((x) => [x[1], x[3]]), [[2820, "refunded"]]);
    assert.deepEqual(await refundPouchOrder(id, "CUSTOMER_REQUEST", { now: LATER }), { ok: true, already: true, amount: 2820 });
    assert.equal(cancels.length, 1);
  });

  it("하나도 안 썼으면 전액 취소, 다 썼으면 돌려줄 것이 없다", async () => {
    const a = await buy("p3");
    assert.deepEqual(await refundPouchOrder(a, "CUSTOMER_REQUEST", { now: LATER }), { ok: true, amount: 2900 });
    assert.equal("cancelAmount" in cancels[0], false);
    const b = await buy("p1");
    await use(1);
    assert.deepEqual(await refundPouchOrder(b, "CUSTOMER_REQUEST", { now: LATER }), { ok: false, reason: "used" });
    assert.equal(cancels.length, 1);
    // 운영자가 전액을 돌려줄 때(미성년자 결제 취소)
    assert.deepEqual(await refundPouchOrder(b, "ERROR", { full: true }), { ok: true, amount: 990 });
  });

  describe("토스 상점관리자에서 직접 취소하면(2027-01-01 사용자 결정)", () => {
    const payment = (orderId: string, state: string): TossPayment => ({ orderId, totalAmount: 4800, state });
    const soon = (min = 20) => Date.parse(BOUGHT) + min * 60_000;

    it("10분마다 도는 점검이 남은 복주머니를 거두고 환불한 주문으로 적는다. 토스에 취소를 다시 부르지 않고, 한 번만 거둔다", async () => {
      await gift();
      const id = await buy("p5");
      await use(3); // 선물 1 + 산 것 2
      found = payment(id, "DONE");
      assert.equal((await runWatchdog(soon())).cancelled, 0);
      assert.equal(await balance(), 3);
      found = payment(id, "CANCELED");
      const r = await runWatchdog(soon());
      assert.deepEqual([r.cancelled, r.requeued], [1, 0]);
      assert.equal(await balance(), 0);
      assert.deepEqual(await kinds(), ["gift1", "buy5", "use-1", "use-1", "use-1", "refund-3"]);
      const o = await getOrder(id);
      assert.deepEqual([o?.status, o?.refundAmount, o?.refundReason], ["refunded", 4800, "TOSS_CONSOLE"]);
      assert.equal((await pouchOrderRows())[0].state, "refunded");
      assert.equal((await runWatchdog(soon())).cancelled, 0);
      assert.equal(cancels.length, 0);
      assert.equal(await balance(), 0);
    });

    it("다른 주문의 결제면 건드리지 않고, 일부만 취소한 것은 거두지 않고 운영자에게 한 번만 알린다", async () => {
      const id = await buy("p5");
      found = payment("p_other", "CANCELED");
      assert.equal((await runWatchdog(soon())).cancelled, 0);
      found = payment(id, "PARTIAL_CANCELED");
      const before = console.error;
      const alerts: string[] = [];
      console.error = (...a: unknown[]) => void alerts.push(a.join(" "));
      try {
        assert.equal((await runWatchdog(soon())).cancelled, 1);
        assert.equal((await runWatchdog(soon())).cancelled, 0);
      } finally {
        console.error = before;
      }
      assert.equal(alerts.filter((a) => a.includes("OPS_ALERT partial")).length, 1);
      assert.deepEqual([await balance(), (await getOrder(id))?.status], [5, "credited"]);
    });

    it("산 지 사흘이 지난 결제는 한 시간에 한 번만 물어보고, 한 달이 지나면 묻지 않는다. 토스가 답하지 않아도 다른 일은 계속한다", async () => {
      const id = await buy("p5");
      let asks = 0;
      const ask = (min: number) => {
        asks = 0;
        payDeps.find = async () => (asks++, payment(id, "DONE"));
        return runWatchdog(soon(min));
      };
      for (const [min, want] of [[20, 1], [2 * 1440, 1], [5 * 1440 + 30, 0], [5 * 1440 + 60 - 30, 0], [5 * 1440 + 60, 1], [32 * 1440, 0]] as const) {
        // 정각을 지난 첫 번째 점검만(BOUGHT는 12:00)
        await ask(min);
        assert.equal(asks, want, `${min}분 뒤`);
      }
      payDeps.find = async () => {
        throw new Error("toss find 500");
      };
      assert.equal((await runWatchdog(soon())).cancelled, 0);
      assert.equal(await balance(), 5);
    });

    it("웹훅을 등록했으면 바로 반영한다. 웹훅의 글은 믿지 않고 토스에 다시 물어본다", async () => {
      const id = await buy("p5");
      const hook = (data: unknown, eventType = "PAYMENT_STATUS_CHANGED") =>
        webhookPOST(new Request("https://www.hyeanassi.kr/api/pay/webhook", { method: "POST", headers: { "x-forwarded-for": "8.8.8.8" }, body: JSON.stringify({ eventType, data }) })).then((r) => r.status);
      let asks = 0;
      payDeps.find = async () => (asks++, payment(id, "DONE"));
      // 승인 알림, 다른 이벤트, 모르는 주문은 토스에 묻지도 않는다
      assert.deepEqual([await hook({ orderId: id, status: "DONE" }), await hook({ orderId: id, status: "CANCELED" }, "CANCEL_STATUS_CHANGED"), await hook({ orderId: "../x", status: "CANCELED" })], [200, 200, 200]);
      assert.equal(asks, 0);
      // 취소됐다고 거짓으로 보내도 토스에서 살아 있으면 그대로다
      assert.equal(await hook({ orderId: id, status: "CANCELED" }), 200);
      assert.deepEqual([asks, await balance()], [1, 5]);
      payDeps.find = async () => payment(id, "CANCELED");
      assert.equal(await hook({ orderId: id, status: "CANCELED" }), 200);
      assert.deepEqual([await balance(), (await getOrder(id))?.status], [0, "refunded"]);
      payDeps.find = async () => {
        throw new Error("toss find 500");
      };
      const other = await buy("p3");
      assert.equal(await hook({ orderId: other, status: "CANCELED" }), 500, "나중에 다시 보내 달라고 한다");
    });
  });

  it("신청 기한은 산 날 다음 날부터 7일째까지(서울 날짜)", () => {
    const until = (iso: string) => refundUntil({ approvedAt: iso, createdAt: iso });
    assert.equal(until(BOUGHT), "2027-01-12");
    assert.deepEqual([until("2027-01-05T23:59:59+09:00"), until("2027-01-06T00:00:00+09:00")], ["2027-01-12", "2027-01-13"]);
  });

  it("토스가 거절하면 거둔 복주머니를 되돌리고, 다음에는 새 멱등 키로 다시 한다", async () => {
    const id = await buy("p5");
    await use(1);
    cancelReply = async () => ({ ok: false, code: "NOT_CANCELABLE_PAYMENT", message: "", status: 403 });
    assert.deepEqual(await refundPouchOrder(id, "CUSTOMER_REQUEST", { now: LATER }), { ok: false, reason: "toss", code: "NOT_CANCELABLE_PAYMENT" });
    assert.equal(await balance(), 4);
    assert.deepEqual(await kinds(), ["buy5", "use-1"]);
    assert.equal((await getOrder(id))?.refunding, undefined);
    await use(1);
    cancelReply = async () => ({ ok: true });
    assert.deepEqual(await refundPouchOrder(id, "CUSTOMER_REQUEST", { now: LATER }), { ok: true, amount: 2820 });
    assert.notEqual(cancels[0].idempotencyKey, cancels[1].idempotencyKey);
  });

  it("취소 요청이 끊기면 표시를 남기고, 감시 작업이 같은 금액·같은 멱등 키로 끝낸다", async () => {
    const id = await buy("p5");
    await use(2);
    cancelReply = async () => {
      throw new Error("socket hang up");
    };
    assert.deepEqual(await refundPouchOrder(id, "CUSTOMER_REQUEST", { now: LATER }), { ok: false, reason: "pending", code: "NETWORK" });
    assert.equal(await balance(), 0, "돈이 나갔을 수 있으니 복주머니는 거둔 채로 둔다");
    assert.equal((await listOpenOrderIds()).includes(id), true);
    cancelReply = async () => ({ ok: true });
    assert.equal((await runWatchdog(LATER.getTime() + 16 * 60_000)).requeued, 1);
    assert.equal(cancels[0].idempotencyKey, cancels[1].idempotencyKey);
    assert.deepEqual(cancels.map((c) => c.cancelAmount), [2820, 2820]);
    assert.deepEqual([(await getOrder(id))?.status, (await getOrder(id))?.refundAmount], ["refunded", 2820]);
    assert.equal(await balance(), 0);
    assert.equal((await listOpenOrderIds()).length, 0);
  });

  it("두 번 눌러도 취소는 한 번, 답을 받는 중에는 환불하지 않는다", async () => {
    const id = await buy("p5");
    await mem.set(memberLock(member.userId), "x", { nx: true, ex: 60 });
    assert.deepEqual(await refundPouchOrder(id, "CUSTOMER_REQUEST", { now: LATER }), { ok: false, reason: "busy" });
    await mem.del(memberLock(member.userId));
    const both = await Promise.all([1, 2].map(() => refundPouchOrder(id, "CUSTOMER_REQUEST", { now: LATER })));
    assert.equal(both.filter((r) => r.ok).length >= 1, true);
    assert.equal(cancels.length, 1);
    assert.equal(await balance(), 0);
    assert.equal(await mem.get(memberLock(member.userId)), null, "잠금은 남지 않는다");
  });

  it("관리 화면(API): 열쇠가 있어야 하고, 목록에 뜬 금액 그대로 돌려준다. 상담소를 꺼 두어도 된다", async () => {
    confirmReply = { ok: true, approvedAt: new Date().toISOString() };
    const { order } = await createPouchOrder({ userId: member.userId, pack: getPouchPack("p5")!, back: "/pouch" });
    // 결제창만 열고 만 주문은 목록에 없다
    await createPouchOrder({ userId: member.userId, pack: getPouchPack("p11")!, back: "/pouch" });
    await confirmOrder({ orderId: order.orderId, paymentKey: "pk", amount: 4800 });
    await use(1);
    await answered();
    process.env.DISCIPLE_CHAT = "0";
    for (const key of [null, "wrong-key-0123456789"]) {
      assert.equal((await adminGET(admin(key))).status, 403);
      assert.equal((await adminPOST(admin(key, { orderId: order.orderId }))).status, 403);
    }
    const list = async () => ((await (await adminGET(admin(ADMIN_KEY))).json()) as { orders: PouchOrderRow[] }).orders;
    assert.deepEqual((await list()).map((x) => [x.orderId, x.who, x.count, x.price, x.used, x.amount, x.state]), [[order.orderId, "카카오로 가입", 5, 4800, 1, 3810, "ok"]]);
    assert.equal((await adminPOST(admin(ADMIN_KEY, { orderId: "o_abcdefghijkl" }))).status, 404);
    const res = await adminPOST(admin(ADMIN_KEY, { orderId: order.orderId }));
    assert.deepEqual(await res.json(), { ok: true, amount: 3810 });
    assert.deepEqual((await list()).map((x) => [x.amount, x.state]), [[3810, "refunded"]]);
    assert.equal(await balance(), 0);
  });

  it("관리 화면: 다 썼어도 전액 환불은 할 수 있고, 탈퇴한 회원의 주문도 보인다", async () => {
    const id = await buy("p1");
    await use(1);
    await answered();
    assert.deepEqual(await (await adminPOST(admin(ADMIN_KEY, { orderId: id }))).json(), { ok: false, reason: "used" });
    await deleteMember(member);
    assert.deepEqual((await pouchOrderRows()).map((x) => [x.who, x.used, x.amount]), [["탈퇴한 회원", 1, 0]]);
    assert.deepEqual(await (await adminPOST(admin(ADMIN_KEY, { orderId: id, full: true }))).json(), { ok: true, amount: 990 });
  });

  it("답을 못 받은 질문은 쓴 것으로 치지 않는다: 전액 돌려준다", async () => {
    confirmReply = { ok: true, approvedAt: new Date().toISOString() };
    // 가입 선물 하나를 먼저 받아 둔다. 끝까지 이 하나만 남아야 한다
    assert.equal((await phone.me()).member?.balance, 1);
    const { order } = await createPouchOrder({ userId: member.userId, pack: getPouchPack("p1")!, back: "/pouch" });
    await confirmOrder({ orderId: order.orderId, paymentKey: "pk", amount: 990 });
    // 서버가 끊겨 답도 못 주고 못 돌려줬다
    await use(1);
    const res = await adminPOST(admin(ADMIN_KEY, { orderId: order.orderId }));
    assert.deepEqual(await res.json(), { ok: true, amount: 990 });
    assert.equal(await balance(), 1);
  });

  it("리포트용 환불·보류 점검은 복주머니 주문을 건드리지 않는다", async () => {
    const id = await buy("p5");
    assert.deepEqual(await refundOrder(id, "CUSTOMER_REQUEST"), { ok: false, reason: "not_found" });
    assert.deepEqual(await runHeldChecks(Date.now() + 90 * 86_400_000), { held: 0, reminded: 0, refundNeeded: 0 });
    assert.equal((await runWatchdog(Date.now() + 90 * 86_400_000)).requeued, 0);
    assert.equal((await getOrder(id))?.status, "credited");
  });

  it("답을 받거나 환불하는 중에는 탈퇴를 기다리게 한다", async () => {
    await mem.set(memberLock(member.userId), "x", { nx: true, ex: 60 });
    assert.equal((await deletePOST(phone.request("/api/member/delete", { body: {} }))).status, 409);
    await mem.del(memberLock(member.userId));
    assert.equal((await deletePOST(phone.request("/api/member/delete", { body: {} }))).status, 200);
    assert.deepEqual(await mem.keys("lock:*"), []);
  });

  it("토스 취소 요청에는 금액이 있을 때만 cancelAmount를 넣는다", async () => {
    const bodies: unknown[] = [];
    process.env.TOSS_SECRET_KEY ??= "test_sk_x";
    const fake = (async (_u: string, init: RequestInit) => (bodies.push(JSON.parse(String(init.body))), new Response("{}", { status: 200 }))) as unknown as typeof fetch;
    await cancelPayment({ paymentKey: "k", cancelReason: "고객 요청", idempotencyKey: "i", cancelAmount: 2820 }, fake);
    await cancelPayment({ paymentKey: "k", cancelReason: "고객 요청", idempotencyKey: "i" }, fake);
    assert.deepEqual(bodies, [{ cancelReason: "고객 요청", cancelAmount: 2820 }, { cancelReason: "고객 요청" }]);
  });
});

describe("묶음마다 남은 개수", () => {
  const log = (...entries: [PouchLog["kind"], number, string?][]): PouchLog[] => entries.map(([kind, n, orderId]) => ({ at: "", kind, n, orderId }));
  const left = (l: PouchLog[]) => Object.fromEntries(lotsLeft(l));

  it("선물을 먼저, 산 것은 먼저 산 것부터", () => {
    assert.deepEqual(left(log(["buy", 3, "a"], ["buy", 5, "b"], ["use", -1], ["gift", 1], ["use", -1], ["use", -1], ["use", -1], ["use", -1])), { a: 0, b: 4 });
  });
  it("돌려준 것은 쓴 묶음으로 되돌리고, 환불한 묶음은 닫는다", () => {
    assert.deepEqual(left(log(["buy", 1, "a"], ["buy", 5, "b"], ["use", -1], ["back", 1])), { a: 1, b: 5 });
    assert.deepEqual(left(log(["buy", 3, "a"], ["buy", 5, "b"], ["refund", -3, "a"], ["use", -1])), { a: 0, b: 4 });
    assert.deepEqual(left(log(["buy", 3, "a"], ["use", -1], ["refund", -2, "a"], ["back", 1], ["buy", 1, "b"], ["use", -1])), { a: 0, b: 1 });
  });
});
