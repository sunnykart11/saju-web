import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { NextResponse } from "next/server";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { POST as answerPOST } from "../src/app/api/ask/guest/answer/route.ts";
import { POST as orderPOST } from "../src/app/api/ask/guest/order/route.ts";
import { GET as guestGET, POST as guestPOST, type GuestInfo } from "../src/app/api/ask/guest/route.ts";
import { POST as previewPOST } from "../src/app/api/ask/preview/route.ts";
import { POST as restPOST } from "../src/app/api/ask/rest/route.ts";
import { GET as talkGET, type TalkInfo } from "../src/app/api/ask/talk/route.ts";
import { GET as kakaoCallback } from "../src/app/api/auth/kakao/callback/route.ts";
import { GET as kakaoStart } from "../src/app/api/auth/kakao/start/route.ts";
import { POST as confirmPOST } from "../src/app/api/pay/confirm/route.ts";
import { POST as webhookPOST } from "../src/app/api/pay/webhook/route.ts";
import { AskBubbles } from "../src/components/disciple/AskBubbles.tsx";
import { GuestJoin } from "../src/components/disciple/GuestJoin.tsx";
import { GuestPay, GuestPayPop, JOIN_PERKS, JOIN_PERKS_SUB } from "../src/components/disciple/GuestPay.tsx";
import { LoginSheet } from "../src/components/disciple/LoginSheet.tsx";
import { PreviewCard } from "../src/components/disciple/PreviewCard.tsx";
import type { ChatStreamArgs } from "../src/lib/chat/client.ts";
import { chatSpendKey } from "../src/lib/chat/limits.ts";
import { askDeps, settleAsk } from "../src/lib/disciple/ask.ts";
import { GUEST_COOKIE } from "../src/lib/disciple/guest-cookie.ts";
import { GUEST_TTL, type Rest } from "../src/lib/disciple/guest.ts";
import { closeHeard, guestHere, guestOrder, heardHeld, markGuest, markHeard } from "../src/lib/disciple/keep.ts";
import { ASK_CRISIS, ASK_ERROR_MARK, ASK_FREE_MARK, ASK_MORE_MARK } from "../src/lib/disciple/lines.ts";
import { saveTalk } from "../src/lib/disciple/talk.ts";
import { runWatchdog } from "../src/lib/jobs/watchdog.ts";
import { kakaoDeps } from "../src/lib/member/kakao.ts";
import { finishLogin } from "../src/lib/member/login.ts";
import { birthOf, changeBirth, getMember, type MemberBirth } from "../src/lib/member/members.ts";
import { addPouch, pouchBalance, pouchLog, takePouch } from "../src/lib/member/pouch.ts";
import { DEVICE_COOKIE, SESSION_COOKIE } from "../src/lib/member/session.ts";
import { payDeps } from "../src/lib/pay/orders.ts";
import { loadRetryUrl, saveRetryUrl } from "../src/lib/pay-retry.ts";
import { getOrder, setRedisForTest } from "../src/lib/store.ts";
import { Browser } from "./helpers/browser.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const BIRTH: MemberBirth = { gender: "F", calendar: "solar", year: 1993, month: 5, day: 12, isLeapMonth: false, hour: 14, minute: 20 };
const OTHER: MemberBirth = { ...BIRTH, year: 1988, month: 2 };
const LINES = Array.from({ length: 6 }, (_, i) => `${i + 1}번째 말풍선이고 답 하나가 충분히 길어 보이게 서른 자쯤 적어 둔 줄`);
const NEXT = ["그 얘기 들려 줘", "8월엔 뭐 해?", "돈은 언제 모여?"];
const GOOD = `${LINES.join("\n")}\n---\n${NEXT.join("\n")}`;
/** 먼저 들려주는 앞부분 */
const FIRST = LINES.slice(0, 2);
const Q1 = "나 이직해도 돼?";
const Q2 = "그럼 언제가 좋아?";
const DAY = new Date("2027-01-02T15:00:00+09:00");
const MIN = 60_000;
/** 답의 뒷부분을 다 쓰고 저장할 때까지(흘려보내기는 앞부분에서 끝난다) */
const settle = () => new Promise((ok) => setTimeout(ok, 30));

describe("가입하지 않고 묻기(2027-01-02)", () => {
  let mem: MemoryRedis;
  const ENV = ["PAYLOAD_ENCRYPTION_KEY", "DISCIPLE_CHAT", "MOCK_AI", "VERCEL_ENV", "ANTHROPIC_API_KEY", "ASK_PREVIEW", "FREE_CHAT_DAILY_USD", "GIFT_DAILY_MAX", "TOSS_CLIENT_KEY", "TOSS_SECRET_KEY", "KAKAO_REST_API_KEY", "KAKAO_CLIENT_SECRET", "KAKAO_ADMIN_KEY", "RESEND_API_KEY", "OPS_EMAIL"] as const;
  const saved: Record<string, string | undefined> = {};
  const real = { stream: askDeps.stream, number: kakaoDeps.memberNumber, ...payDeps };
  const [log, error] = [console.log, console.error];
  let logs: string[] = [];
  let calls: ChatStreamArgs[] = [];
  let cancels: { paymentKey: string; cancelAmount?: number }[] = [];
  const says = (text: string, stopReason = "end_turn", size = 40): typeof askDeps.stream => async (a) => {
    calls.push(a);
    for (const c of text.match(new RegExp(`[\\s\\S]{1,${size}}`, "g")) ?? []) a.onText(c);
    return { text, usd: 0.02, ms: 10, stopReason };
  };

  beforeEach(() => {
    mock.timers.enable({ apis: ["Date"], now: DAY });
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    for (const k of ENV) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    process.env.TOSS_CLIENT_KEY = "test_gck_x";
    calls = [];
    logs = [];
    cancels = [];
    console.log = (...a: unknown[]) => void logs.push(a.join(" "));
    console.error = (...a: unknown[]) => void logs.push(a.join(" "));
    askDeps.stream = says(GOOD);
    payDeps.confirm = async () => ({ ok: true, state: "DONE", approvedAt: new Date().toISOString() });
    payDeps.cancel = async (a) => (cancels.push(a), { ok: true });
    payDeps.find = async () => null;
  });
  afterEach(() => {
    mock.timers.reset();
    setRedisForTest(null);
    askDeps.stream = real.stream;
    kakaoDeps.memberNumber = real.number;
    Object.assign(payDeps, { confirm: real.confirm, cancel: real.cancel, find: real.find });
    console.log = log;
    console.error = error;
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  async function visitor(ip = "1.1.1.1"): Promise<Browser> {
    const b = new Browser(ip);
    await b.me();
    return b;
  }
  const ask = async (b: Browser, body: Record<string, unknown> = {}) => b.take(await guestPOST(b.request("/api/ask/guest", { body: { who: "hong", question: Q1, birth: BIRTH, ...body } })));
  const view = async (b: Browser, who = "hong") => (await (await guestGET(b.request(`/api/ask/guest?who=${who}`))).json()) as GuestInfo;
  const order = async (b: Browser) => b.take(await orderPOST(b.request("/api/ask/guest/order", { body: { who: "hong" } })));
  const buy = async (b: Browser, home = b) => {
    const o = (await (await order(b)).json()) as { orderId: string; amount: number };
    const res = home.take(await confirmPOST(home.request("/api/pay/confirm", { body: { orderId: o.orderId, paymentKey: `pk-${o.orderId}`, amount: o.amount } })));
    return { ...o, confirmed: (await res.json()) as Record<string, unknown> };
  };
  const answer = async (b: Browser, body: Record<string, unknown> = {}) => b.take(await answerPOST(b.request("/api/ask/guest/answer", { body: { who: "hong", ...body } })));
  const talks = async (b: Browser, who = "hong") => ((await (await talkGET(b.request(`/api/ask/talk?who=${who}`))).json()) as TalkInfo).talks;
  const rest = async (b: Browser) => {
    const res = b.take(await restPOST(b.request("/api/ask/rest", { body: { who: "hong" } })));
    return { status: res.status, ...((await res.json()) as Partial<Rest> & { reason?: string }) };
  };
  const reasonOf = async (res: Response) => [res.status, ((await res.json()) as { reason?: string }).reason];
  async function join(b: Browser, number = "1"): Promise<string> {
    const done = (await finishLogin({ via: "kakao", identity: number, contact: number, request: b.request("/login") }))!;
    const res = NextResponse.json({});
    done.setCookies(res);
    b.take(res);
    return done.member.userId;
  }
  const guestKeyOf = (b: Browser, who = "hong") => `ask:guest:${b.jar.get(GUEST_COOKIE)!.replace(/^c\./, "")}:${who}`;
  /** 첫 답을 무료로 들은 손님 */
  async function asked(ip?: string): Promise<Browser> {
    const b = await visitor(ip);
    await (await ask(b)).text();
    return b;
  }
  /** 첫 답을 듣고 둘째 질문의 앞부분까지 들은 손님 */
  async function teased(ip?: string): Promise<Browser> {
    const b = await asked(ip);
    await (await ask(b, { question: Q2 })).text();
    await settle();
    return b;
  }

  it("첫 답은 가입하지 않아도 끝까지 들려주고, 대화로 암호화해 하루만 맡아 둔다. 폰마다 한 번", async () => {
    const b = await visitor();
    assert.equal((await b.me()).preview, true);
    const res = await ask(b);
    const cookies = res.headers.getSetCookie().join("\n");
    assert.match(cookies, /saju_guest=[\w-]{22}; Path=\/; HttpOnly; SameSite=lax/i);
    assert.doesNotMatch(cookies.split("\n").find((c) => c.startsWith("saju_guest"))!, /Max-Age|Expires/i, "창을 닫으면 사라진다");
    assert.ok(b.jar.has(DEVICE_COOKIE));
    assert.equal(await res.text(), GOOD);
    const v = await view(b);
    assert.deepEqual(v.view?.turns.map((t) => [t.question, t.answer, t.next]), [[Q1, LINES.join("\n"), NEXT]]);
    assert.deepEqual([v.view?.part, v.view?.birth, v.mine], [null, BIRTH, true]);
    assert.ok(!/이직|말풍선/.test(String(await mem.get(guestKeyOf(b)))), "저장소에 글이 그대로 남지 않는다");
    assert.equal((await b.me()).preview, false);
    // 같은 폰의 둘째 질문: 다른 제자에게 물어도 앞부분까지만. 앞에서 나눈 이야기를 이어 본다
    assert.equal(await (await ask(b, { question: Q2 })).text(), FIRST.join("\n") + ASK_MORE_MARK);
    assert.ok(calls[1].user.includes(Q1), "앞에서 물은 것을 이어 본다");
    assert.equal(await (await ask(b, { who: "daon", question: Q2 })).text(), FIRST.join("\n") + ASK_MORE_MARK);
    assert.ok(!calls[2].user.includes(Q1), "제자끼리 나누지 않는다");
    await settle();
    assert.deepEqual((await view(b)).view?.part, { question: Q2, heard: FIRST, state: "heard" });
    mock.timers.setTime(DAY.getTime() + (GUEST_TTL + 1) * 1000);
    assert.equal((await view(b)).view, null);
    assert.ok(!logs.join("\n").match(/이직|언제가|1993|말풍선/), logs.join("\n"));
  });

  it("둘째 질문은 990원을 바로 내면 써 둔 답을 이어서 들려준다. 결제 앱이 다른 브라우저로 돌아와도 된다", async () => {
    const b = await teased();
    const res = await order(b);
    const o = (await res.json()) as { orderId: string; amount: number; orderName: string; clientKey: string };
    assert.deepEqual([res.status, o.amount, o.orderName, o.clientKey], [200, 990, "제자에게 질문 1개", "test_gck_x"]);
    assert.match(o.orderId, /^q_/);
    const stored = (await getOrder(o.orderId))!;
    assert.deepEqual([stored.status, stored.ask, stored.pouch], ["pending", { guest: b.jar.get(GUEST_COOKIE), who: "hong" }, undefined]);
    assert.ok(!/이직|언제가|말풍선|1993/.test(JSON.stringify(stored)), "주문 기록에 질문과 생일을 적지 않는다");
    assert.deepEqual(await reasonOf(await answer(b)), [402, "unpaid"]);

    const safari = new Browser("7.7.7.7");
    const confirmed = await (await (async () => safari.take(await confirmPOST(safari.request("/api/pay/confirm", { body: { orderId: o.orderId, paymentKey: "pk", amount: 990 } }))))()).json();
    assert.deepEqual(confirmed, { ok: true, reportUrl: "/ask/hong", orderName: "제자에게 질문 1개", amount: 990, already: false, pouch: false, guest: true });
    assert.equal(safari.jar.get(GUEST_COOKIE), b.jar.get(GUEST_COOKIE));
    assert.equal((await view(safari)).view?.part?.state, "paid");
    const told = (await (await answer(safari)).json()) as { ok: boolean; answer: string; next: string[] };
    assert.deepEqual([told.ok, told.answer, told.next], [true, LINES.join("\n"), NEXT]);
    assert.equal(calls.length, 2, "답을 다시 쓰지 않는다");
    assert.equal((await getOrder(o.orderId))?.status, "answered");
    assert.deepEqual((await view(safari)).view?.turns.map((t) => t.question), [Q1, Q2]);
    assert.deepEqual(await reasonOf(await answer(safari)), [404, "gone"]);
    assert.deepEqual(cancels, []);
    // 원래 브라우저에서 이어서 또 묻고 또 낸다
    assert.ok((await (await ask(b, { question: "돈은 언제 모일까?" })).text()).endsWith(ASK_MORE_MARK));
    await settle();
    await buy(b);
    assert.equal(((await (await answer(b)).json()) as { ok: boolean }).ok, true);
    assert.deepEqual((await view(b)).view?.turns.map((t) => t.question), [Q1, Q2, "돈은 언제 모일까?"]);
  });

  it("이미 결제한 질문에는 또 결제를 받지 않는다", async () => {
    const b = await teased();
    await buy(b);
    assert.deepEqual(await reasonOf(await order(b)), [409, "paid"]);
  });

  it("앞부분을 들려줄 수 없으면(하루 비용 상한) 결제부터 받고, 결제한 뒤에 답을 쓴다", async () => {
    const b = await asked();
    await mem.set(chatSpendKey(new Date()), 10_000_000);
    assert.deepEqual(await reasonOf(await ask(b, { question: Q2 })), [402, "pay"]);
    assert.equal(calls.length, 1);
    assert.deepEqual((await view(b)).view?.part, { question: Q2, state: "pay" });
    await buy(b);
    const res = await answer(b);
    assert.match(res.headers.get("content-type")!, /text\/plain/);
    assert.equal(await res.text(), GOOD);
    assert.equal(calls.length, 2);
    assert.ok(calls[1].user.includes(Q1));
    assert.equal(await mem.get(chatSpendKey(new Date())), 10_000_000, "결제한 답은 무료 비용에 넣지 않는다");
    assert.deepEqual((await view(b)).view?.turns.map((t) => t.question), [Q1, Q2]);
  });

  it("결제한 답을 만들지 못하면 바로 전액 취소한다. 상담 전화를 안내한 답도 받지 않는다", async () => {
    const hotline = ["많이 지치셨겠어요.", "이 이야기는 사람과 먼저 나누셨으면 해요. 자살예방상담전화 109가 있어요."].join("\n");
    for (const [i, [stream, mark, reason]] of ([[async () => Promise.reject(new Error("down")), ASK_ERROR_MARK, "NO_ANSWER"], [says(hotline), ASK_FREE_MARK, "CRISIS"]] as const).entries()) {
      const b = await asked(`3.3.3.${i}`);
      await mem.set(chatSpendKey(new Date()), 10_000_000);
      await ask(b, { question: Q2 });
      const o = await buy(b);
      askDeps.stream = stream;
      const text = await (await answer(b)).text();
      assert.ok(text.endsWith(mark), text);
      const done = (await getOrder(o.orderId))!;
      assert.deepEqual([done.status, done.refundReason], ["refunded", reason]);
      assert.deepEqual(cancels.pop(), { paymentKey: `pk-${o.orderId}`, cancelReason: reason === "CRISIS" ? "상담 전화를 안내한 질문" : "질문의 답을 만들지 못함", idempotencyKey: `refund-${o.orderId}` });
      assert.equal((await view(b)).view?.part, null);
      askDeps.stream = says(GOOD);
      await mem.set(chatSpendKey(new Date()), 0);
    }
  });

  it("앞부분을 들려준 뒤 답이 끊겼으면 결제한 뒤에 처음부터 다시 쓴다", async () => {
    const b = await asked();
    askDeps.stream = async (a) => {
      for (const l of LINES.slice(0, 5)) a.onText(`${l}\n`);
      throw new Error("down");
    };
    assert.ok((await (await ask(b, { question: Q2 })).text()).endsWith(ASK_MORE_MARK));
    await settle();
    askDeps.stream = says(GOOD);
    await buy(b);
    const started = Date.now();
    assert.equal(await (await answer(b)).text(), GOOD);
    assert.ok(Date.now() - started < 5_000, "쓰다 만 답을 기다리지 않는다");
  });

  it("맡아 둔 질문이 사라진 뒤 돌아오면 그 결제를 취소한다", async () => {
    const b = await teased();
    const o = await buy(b);
    mock.timers.setTime(DAY.getTime() + (GUEST_TTL + 60) * 1000);
    assert.deepEqual(await reasonOf(await answer(b)), [404, "gone"]);
    assert.deepEqual(await reasonOf(await answer(b, { orderId: o.orderId })), [410, "refunded"]);
    assert.equal((await getOrder(o.orderId))?.status, "refunded");
    // 남의 주문번호로는 아무것도 하지 않는다
    const c = await asked("8.8.8.8");
    assert.deepEqual(await reasonOf(await answer(c, { orderId: o.orderId })), [404, "gone"]);
  });

  it("감시 작업: 결제하고 15분이 지나도 듣지 않았으면 취소하고, 들었으면 둔다", async () => {
    const left = await teased("4.4.4.1");
    const a = await buy(left);
    const stayed = await teased("4.4.4.2");
    const c = await buy(stayed);
    await answer(stayed);
    mock.timers.setTime(DAY.getTime() + 14 * MIN);
    await runWatchdog();
    assert.equal((await getOrder(a.orderId))?.status, "paid");
    mock.timers.setTime(DAY.getTime() + 16 * MIN);
    await runWatchdog();
    assert.deepEqual([(await getOrder(a.orderId))?.status, (await getOrder(a.orderId))?.refundReason], ["refunded", "NO_ANSWER"]);
    assert.equal((await getOrder(c.orderId))?.status, "answered");
    assert.equal(cancels.length, 1);
  });

  it("토스 상점관리자에서 직접 취소한 질문 하나 결제도 웹훅으로 환불한 주문이 된다", async () => {
    const b = await teased();
    const o = await buy(b);
    payDeps.find = async () => ({ orderId: o.orderId, totalAmount: 990, state: "CANCELED" });
    const res = await webhookPOST(b.request("/api/pay/webhook", { body: { eventType: "PAYMENT_STATUS_CHANGED", data: { orderId: o.orderId, status: "CANCELED" } } }));
    assert.equal(res.status, 200);
    assert.deepEqual([(await getOrder(o.orderId))?.status, (await getOrder(o.orderId))?.refundReason], ["refunded", "TOSS_CONSOLE"]);
    assert.deepEqual(await reasonOf(await answer(b)), [410, "refunded"]);
  });

  it("시간이 지나도 결제하지 않으면 둘째 답은 앞부분까지만 듣는다. 폰 번호의 기간은 들어올 때마다 새로 센다", async () => {
    const b = await asked();
    const device = b.jar.get(DEVICE_COOKIE)!;
    // 삼백 일마다 한 번씩 들어와도 무료가 다시 생기지 않는다(표시는 400일짜리다)
    for (const day of [1, 300, 600, 900]) {
      mock.timers.setTime(DAY.getTime() + day * 24 * 60 * MIN);
      // 창을 닫았다 열었다: 대화 번호는 사라지고 폰 번호만 남는다
      b.jar.delete(GUEST_COOKIE);
      assert.equal((await b.me()).preview, false, `${day}일 뒤`);
      assert.equal(b.jar.get(DEVICE_COOKIE), device);
      assert.equal(await (await ask(b, { question: Q2 })).text(), FIRST.join("\n") + ASK_MORE_MARK, `${day}일 뒤`);
      await settle();
      assert.deepEqual(await reasonOf(await answer(b)), [404, "gone"], "결제하지 않으면 나머지를 주지 않는다");
    }
  });

  it("여러 제자와 나눈 대화도, 중간에 언제 가입하든 모두 회원의 대화로 남는다. 가입 선물은 없다", async () => {
    const b = await teased();
    await buy(b);
    await answer(b);
    await (await ask(b, { who: "baek", question: "돈은 언제 모일까?" })).text();
    await settle();
    const o = (await (await b.take(await orderPOST(b.request("/api/ask/guest/order", { body: { who: "baek" } })))).json()) as { orderId: string; amount: number };
    b.take(await confirmPOST(b.request("/api/pay/confirm", { body: { orderId: o.orderId, paymentKey: "pk-baek", amount: o.amount } })));
    assert.equal(((await (await answer(b, { who: "baek" })).json()) as { ok: boolean }).ok, true);
    // 반나절 넘게 창을 열어 둔 채 있다가 가입한다
    mock.timers.setTime(DAY.getTime() + 23 * 60 * MIN);
    const id = await join(b);
    assert.deepEqual((await talks(b)).map((t) => [t.question, t.answer]), [[Q1, LINES.join("\n")], [Q2, LINES.join("\n")]]);
    assert.deepEqual((await talks(b, "baek")).map((t) => t.question), ["돈은 언제 모일까?"]);
    assert.equal(await pouchBalance(id), 0);
    // 회원의 대화라서 하루가 지나고 다른 폰에서 로그인해도 그대로 있다
    mock.timers.setTime(DAY.getTime() + 60 * 24 * 60 * MIN);
    const other = new Browser("6.6.6.6");
    await join(other);
    assert.deepEqual((await talks(other)).map((t) => t.question), [Q1, Q2]);
  });

  it("가입하면 그때까지의 대화가 남고, 앞부분만 들은 답은 복주머니를 채워 마저 듣는다", async () => {
    const b = await teased();
    const id = await join(b);
    assert.deepEqual((await talks(b)).map((t) => t.question), [Q1]);
    assert.deepEqual(birthOf((await getMember(id))!), BIRTH);
    assert.equal(await settleAsk(id), "none", "옮긴 대화 때문에 복주머니를 돌려주지 않는다");
    const empty = await rest(b);
    assert.deepEqual([empty.status, empty.reason], [402, "pouch"], "가입 선물은 없다");
    await addPouch(id, { at: new Date().toISOString(), kind: "buy", n: 1 });
    const r = await rest(b);
    assert.deepEqual([r.ok, r.answer, r.next, r.left], [true, LINES.join("\n"), NEXT, 0]);
    assert.deepEqual((await talks(b)).map((t) => t.question), [Q1, Q2]);
    const again = await rest(b);
    assert.deepEqual([again.ok, again.answer, again.left], [true, LINES.join("\n"), 0], "끊겨서 다시 불러도 한 번만 쓴다");
    assert.deepEqual((await view(b)).view?.turns, [], "손님의 대화는 옮기고 비운다");
  });

  it("전에 가입한 회원이 다시 로그인하면 대화를 이어 붙인다. 쓰던 복주머니를 잘못 돌려주지 않는다", async () => {
    const b = await visitor();
    const id = await join(b);
    const now = new Date();
    await addPouch(id, { at: now.toISOString(), kind: "buy", n: 1 });
    await takePouch(id, "hong", now);
    await saveTalk(id, "hong", { at: now.toISOString(), question: "전에 물은 것", answer: "a", next: [], paid: now.toISOString(), birth: "x" });
    await changeBirth((await getMember(id))!, OTHER, now);
    b.jar.delete(SESSION_COOKIE);
    mock.timers.setTime(DAY.getTime() + MIN);
    // 2027-01-02에 없앤 가입 선물을 받은 폰이면 첫 답도 앞부분까지만 들려준다
    assert.equal((await b.me()).preview, true);
    await mem.set(`gift:${b.jar.get(DEVICE_COOKIE)}`, "1");
    assert.equal((await b.me()).preview, false);
    await (await ask(b)).text();
    await settle();
    await buy(b);
    await answer(b);
    await join(b);
    assert.deepEqual((await talks(b)).map((t) => t.question), ["전에 물은 것", Q1]);
    assert.equal(await settleAsk(id), "none");
    assert.deepEqual([await pouchBalance(id), (await pouchLog(id)).map((l) => l.kind)], [0, ["buy", "use"]]);
    assert.deepEqual(birthOf((await getMember(id))!), OTHER, "쓰던 생일을 바꾸지 않는다");
  });

  it("결제한 질문을 가입한 뒤에 들으면 복주머니를 쓰지 않는다", async () => {
    const b = await teased();
    const o = await buy(b);
    const id = await join(b);
    const r = await rest(b);
    assert.deepEqual([r.ok, r.answer, r.left, await pouchBalance(id)], [true, LINES.join("\n"), 0, 0]);
    assert.equal((await getOrder(o.orderId))?.status, "answered");
  });

  it("카카오톡을 거쳐 다른 브라우저로 돌아와도 대화를 이어받는다. 주소로 온 것이라 생일은 쓰지 않는다", async () => {
    for (const k of ["KAKAO_REST_API_KEY", "KAKAO_CLIENT_SECRET", "KAKAO_ADMIN_KEY"]) process.env[k] = "test";
    kakaoDeps.memberNumber = async () => "2";
    const kakao = async (from: Browser, home: Browser) => {
      const start = from.take(await kakaoStart(from.request("/api/auth/kakao/start?back=/ask/hong")));
      const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
      return new URL(home.take(await kakaoCallback(home.request(`/api/auth/kakao/callback?code=abc&state=${encodeURIComponent(state)}`))).headers.get("location")!).search;
    };
    const a = await asked();
    const safari = new Browser("1.1.1.1");
    assert.equal(await kakao(a, safari), "?login=again");
    assert.equal(safari.jar.get(GUEST_COOKIE), `c.${a.jar.get(GUEST_COOKIE)}`);
    assert.equal(await kakao(safari, safari), "?login=new");
    assert.deepEqual((await talks(safari)).map((t) => t.question), [Q1]);
    // 이 브라우저에서 나누던 대화가 있으면 이어받은 것으로 바꾸지 않는다
    const own = await asked("9.9.9.1");
    const mine = own.jar.get(GUEST_COOKIE);
    await kakao(await asked("9.9.9.2"), own);
    assert.equal(own.jar.get(GUEST_COOKIE), mine);
  });

  it("무료로 들려주는 것은 같은 IP 하루 서른 번까지. 비용은 무료 대화와 같은 하루 합계에 넣는다", async () => {
    for (let i = 0; i < 30; i++) {
      mock.timers.setTime(DAY.getTime() + i * MIN);
      assert.equal((await ask(await visitor("2.2.2.2"))).status, 200);
    }
    await settle();
    assert.equal(await mem.get(chatSpendKey(new Date())), 600_000);
    mock.timers.setTime(DAY.getTime() + 31 * MIN);
    const b = await visitor("2.2.2.2");
    assert.equal((await b.me()).preview, false);
    assert.deepEqual(await reasonOf(await ask(b)), [402, "pay"]);
    assert.equal((await (await visitor("2.2.2.3")).me()).preview, true, "다른 IP는 된다");
  });

  it("첫 답을 만들지 못하면 무료를 쓴 것으로 치지 않는다. 상담 전화를 안내한 답도 그렇다", async () => {
    for (const [i, stream] of [async () => Promise.reject(new Error("down")), says("많이 지치셨겠어요. 자살예방상담전화 109가 있어요.")].entries()) {
      askDeps.stream = stream;
      const b = await visitor(`5.5.5.${i}`);
      assert.ok((await (await ask(b)).text()).endsWith(i ? ASK_FREE_MARK : ASK_ERROR_MARK));
      assert.equal((await b.me()).preview, true);
      assert.equal((await view(b)).view?.part, null);
    }
  });

  it("한 번에 한 질문만 받는다", async () => {
    let finish = () => {};
    const wait = new Promise<void>((ok) => (finish = ok));
    const b = await asked();
    askDeps.stream = async (a) => {
      for (const l of LINES.slice(0, 4)) a.onText(`${l}\n`);
      await wait;
      return { text: GOOD, usd: 0.02, ms: 10, stopReason: "end_turn" };
    };
    await (await ask(b, { question: Q2 })).text();
    assert.deepEqual(await reasonOf(await ask(b, { question: "돈은?" })), [409, "busy"]);
    finish();
    await settle();
    assert.equal((await view(b)).view?.part?.state, "heard");
  });

  it("상담 전화·빈 말·생일은 /api/ask와 같게 가린다. 회원 화면에는 무료 첫 답을 권하지 않는다", async () => {
    const b = await visitor();
    assert.deepEqual(await (await ask(b, { question: "그냥 죽고 싶어" })).json(), { ok: true, kind: "crisis", text: ASK_CRISIS });
    assert.deepEqual(await reasonOf(await ask(b, { question: "ㅎㅎ" })), [400, "blank"]);
    assert.deepEqual(await reasonOf(await ask(b, { birth: { ...BIRTH, year: 2020 } })), [400, "age"]);
    assert.deepEqual(await reasonOf(await ask(b, { birth: null })), [400, "birth"]);
    assert.deepEqual(await reasonOf(await ask(b, { who: "nobody" })), [400, "invalid"]);
    assert.equal(calls.length, 0);
    await join(b);
    assert.equal((await b.me()).preview, false);
    // 2027-01-02 전에 열어 둔 화면은 예전처럼 가입부터 권한다
    assert.deepEqual(await reasonOf(previewPOST()), [403, "join"]);
  });
});

describe("가입하지 않고 묻기: 화면", () => {
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  it("대화는 표시가 있는 창에서만 다시 보인다. 결제하고 오면 주문번호로 바꾸고, 그 뒤의 표시로 덮지 않는다", () => {
    const s = store();
    assert.deepEqual([guestHere(s), guestOrder(s)], [false, undefined]);
    markGuest(undefined, s);
    assert.deepEqual([guestHere(s), guestOrder(s)], [true, undefined]);
    markGuest("q_abc", s);
    markGuest(undefined, s);
    assert.deepEqual([guestHere(s), guestOrder(s)], [true, "q_abc"]);
    assert.deepEqual([guestHere(null), guestOrder(null)], [false, undefined]);
  });

  it("앞부분만 들은 폰: 하루 안에 가입해 다시 오면 그 답을 찾아본다(서버가 맡아 두는 시간과 같다)", () => {
    const s = store();
    const after = (seconds: number) => new Date(DAY.getTime() + seconds * 1000);
    assert.equal(heardHeld(s, DAY), false);
    markHeard(s, DAY);
    assert.deepEqual([heardHeld(s, after(GUEST_TTL - 60)), heardHeld(s, after(GUEST_TTL + 60))], [true, false]);
    closeHeard(s, after(600));
    assert.equal(heardHeld(s, after(1200)), false);
    assert.doesNotThrow(() => markHeard(null));
  });

  it("카드: 회원은 복주머니로, 가입하지 않은 손님은 질문 하나의 값을 내고 듣는다", () => {
    const card = (balance: number) => renderToStaticMarkup(createElement(PreviewCard, { balance, accent: "#fff", charge: "/pouch?back=/ask/hong", onMore() {} }));
    assert.match(card(2), /<button[^>]*>마저 듣기<\/button>.*지금 2개 있어/);
    assert.match(card(0), /<a[^>]*href="\/pouch\?back=\/ask\/hong"[^>]*>복주머니 채우기<\/a>/);
    assert.match(card(0), /복주머니가 없어\. 채우고 오면 나머지를 바로 들려줄게\./);
    for (const n of [0, 2]) assert.doesNotMatch(card(n), /아직 남았어/, "2027-01-02 사용자 결정으로 없앤 문구");
    const look = { accent: "#fff", busy: false, onPay() {}, onLogin() {} };
    const pay = (p: { heard: boolean; paid: boolean }) => renderToStaticMarkup(createElement(GuestPay, { ...look, ...p }));
    assert.match(pay({ heard: true, paid: false }), /<button[^>]*data-testid="ask-pay-button">990원 결제하고 이어서 보기<\/button>/);
    assert.match(pay({ heard: false, paid: false }), />990원 결제하고 답 보기<\/button>/);
    assert.match(pay({ heard: true, paid: true }), />결제한 답 이어서 보기<\/button>/);
    for (const html of [card(0), card(2), pay({ heard: true, paid: false }), pay({ heard: false, paid: false }), pay({ heard: true, paid: true })]) assert.doesNotMatch(html, /다른 걸 물어볼래|창을 닫으면/, "2027-01-02 사용자 결정으로 없앤 버튼과 문구");
  });

  it("결제 안내는 팝업과 대화 아래 카드가 같다: 결제 버튼 → 가입 버튼 → 빨간 할인 문구(2027-01-02 사용자가 정한 문구와 차례)", () => {
    const look = { heard: true, paid: false, accent: "#fff", busy: false, onPay() {}, onLogin() {} };
    const plain = (html: string) => html.replaceAll("<!-- -->", "").replace(/<\/?span[^>]*>/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/^\||\|$/g, "");
    const lines = "990원 결제하고 이어서 보기|회원가입하고 혜택 받기|24시간 동안 복주머니 11개를 7,900원에 살 수 있어 (원래 9,900원)";
    const pop = renderToStaticMarkup(createElement(GuestPayPop, { ...look, onClose() {} }));
    assert.equal(plain(pop), `닫기|${lines}`);
    assert.match(pop, /role="dialog"/);
    assert.match(pop, /text-\[#FF6B60\]">24시간 동안/);
    assert.equal(plain(renderToStaticMarkup(createElement(GuestPay, look))), lines);
  });

  it("가입 버튼을 누르면 뜨는 창: 제목이 버튼과 같고 혜택 두 가지를 한 줄씩 적는다(2027-01-02 사용자가 정한 문구)", () => {
    const html = renderToStaticMarkup(createElement(LoginSheet, { title: JOIN_PERKS, sub: JOIN_PERKS_SUB, methods: { kakao: true, email: true }, back: "/ask/hong", accent: "#fff", onDone() {}, onClose() {} })).replaceAll("<!-- -->", "");
    assert.match(html, /<h2[^>]*>회원가입하고 혜택 받기<\/h2>/);
    assert.ok(html.includes(">1. 지금까지 나눈 이야기를 그대로 보관해 줄게. 언제든 재접속해서 대화를 이어나갈 수 있어.<br/>2. 회원가입 후 24시간 동안 복주머니 11개를 7,900원에 살 수 있어(원래 9,900원)</p>"), html.slice(0, 900));
    const src = fs.readFileSync("src/components/disciple/AskScreen.tsx", "utf8").replace(/\r\n/g, "\n");
    assert.match(src, /part\?\.pay \? JOIN_PERKS : joinHint/);
    assert.match(src, /part\?\.pay \? JOIN_PERKS_SUB : joinHint/);
  });

  it("팝업은 앞부분이 다 나온 뒤 질문마다 한 번 뜬다. 다시 온 손님과 처음 온 손님의 둘째 질문이 같은 길을 지난다", () => {
    const src = fs.readFileSync("src/components/disciple/AskScreen.tsx", "utf8").replace(/\r\n/g, "\n");
    assert.match(src, /const toPay = part\?\.pay && !part\.paid && ready && !sheet && !order \? part\.ids\[0\] : null;/);
    assert.match(src, /if \(toPay === null \|\| popped\.current === toPay\) return;/);
    assert.match(src, /\{payPop && toPay !== null \? <GuestPayPop /);
    assert.equal((src.match(/<GuestPayPop/g) ?? []).length, 1);
  });

  it("답 뒤의 가입 권유: 이 답이 남고 11개를 7,900원에 산다고 알린다", () => {
    const html = renderToStaticMarkup(createElement(GuestJoin, { accent: "#fff", onJoin() {} })).replace(/<[^>]+>/g, "");
    assert.match(html, /가입하면 이 답을 보관해 줄게지금은 창을 닫으면 다시 볼 수 없어\. 새로 가입하면 24시간 동안 복주머니 11개를 7,900원에 살 수 있어\(원래 9,900원\)\.가입하고 이 답 보관하기/);
  });

  it("이미 들은 말풍선은 처음부터 다 보이고, 그다음을 기다리는 동안 점이 보인다", () => {
    const html = (p: object) => renderToStaticMarkup(createElement(AskBubbles, { who: "hong", lines: FIRST, ...p }));
    const waiting = html({ heard: FIRST.length, streaming: true });
    for (const l of FIRST) assert.ok(waiting.includes(`<p>${l}</p>`));
    assert.ok(waiting.includes("사주를 보는 중"));
    assert.ok(!html({ heard: FIRST.length }).includes("사주를 보는 중"));
  });

  it("대화창: 가입하지 않은 손님도 바로 묻고, 답을 다 보면 가입을 권한다. 알림 문구는 가입하지 않은 손님에게만", () => {
    const src = fs.readFileSync("src/components/disciple/AskScreen.tsx", "utf8").replace(/\r\n/g, "\n");
    assert.match(src, /if \(me\?\.member\) return void ask\(question\);\n\s*hold\(question\);\n\s*void askGuest\(question\);/);
    assert.match(src, /\{me && !me\.member \? \(\n\s*<p[^>]*>\n\s*보내면 생일과 질문이 답을 쓰는 AI 회사\(미국\)로 가\. 이름은 보내지 않아\./);
    assert.match(src, /\{joinHint && canAsk && !me\?\.member \? <GuestJoin /);
    assert.match(src, /<PaySheet order=\{order\} accent=\{ACCENT\} retryUrl=\{`\/ask\/\$\{id\}`\}/);
    // 들은 답을 둔 채 카카오로 넘어가면 그 번호를 덮어쓰지 않는다
    assert.match(src, /if \(!asked\.current \|\| part\) return true;/);
    assert.doesNotMatch(src, /heardToday|canHear|hearFirst/);
  });

  it("결제에 실패하면 묻던 대화창으로 돌아간다", () => {
    const box = new Map<string, string>();
    const before = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
    Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) } });
    try {
      saveRetryUrl("/ask/daon");
      assert.equal(loadRetryUrl(), "/ask/daon");
      for (const bad of ["/ask/kim", "/ask/hong?x=1", "https://evil.example/ask/hong"]) {
        saveRetryUrl(bad);
        assert.equal(loadRetryUrl(), "/lifetime", bad);
      }
    } finally {
      if (before) Object.defineProperty(globalThis, "sessionStorage", before);
      else delete (globalThis as Record<string, unknown>).sessionStorage;
    }
  });
});
