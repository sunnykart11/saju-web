import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createElement } from "react";
import { NextResponse } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { POST as orderPOST } from "../src/app/api/pouch/order/route.ts";
import { DealPopup, DealStrip, seenThisVisit } from "../src/components/disciple/DealOffer.tsx";
import { PackCard } from "../src/components/disciple/PouchScreen.tsx";
import { DEAL_PACK, DEAL_PERCENT, getPouchPack, POUCH_DEAL, pouchRefundAmount } from "../src/config/pouch.ts";
import { takeLock } from "../src/lib/lock.ts";
import { dealOf, openDeal, packFor } from "../src/lib/member/deal.ts";
import { giveSignupGift } from "../src/lib/member/gift.ts";
import { finishLogin } from "../src/lib/member/login.ts";
import { deleteMember, getMember, type Member } from "../src/lib/member/members.ts";
import { memberLock, pouchBalance } from "../src/lib/member/pouch.ts";
import { createPouchOrder } from "../src/lib/pay/orders.ts";
import { creditPouchOrder } from "../src/lib/pay/pouch-orders.ts";
import { getOrder, setRedisForTest, updateOrderStatus } from "../src/lib/store.ts";
import { Browser } from "./helpers/browser.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe("가입 뒤 24시간 복주머니 할인", () => {
  let mem: MemoryRedis;
  const ENV = ["PAYLOAD_ENCRYPTION_KEY", "TOSS_CLIENT_KEY", "DISCIPLE_CHAT", "OPS_EMAIL", "GIFT_DAILY_MAX"] as const;
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    for (const k of ENV) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    process.env.TOSS_CLIENT_KEY = "test_gck_x";
  });
  afterEach(() => {
    setRedisForTest(null);
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  /** 이 폰에서 카카오로 들어온다(가입 선물과 할인까지 진짜 길로) */
  async function join(b: Browser, number: string): Promise<{ created: boolean; member: Member }> {
    const done = (await finishLogin({ via: "kakao", identity: number, contact: number, request: b.request("/api/auth/kakao/callback") }))!;
    const res = NextResponse.json({});
    done.setCookies(res);
    b.take(res);
    return done;
  }
  /** 가입한 지 ms만큼 지난 것으로 만든다 */
  const age = async (m: Member, ms: number) => void (await mem.hset(`member:${m.userId}`, { dealAt: new Date(Date.now() - ms).toISOString() }));
  async function order(b: Browser, body: unknown) {
    const res = await orderPOST(b.request("/api/pouch/order", { body }));
    return { status: res.status, ...((await res.json()) as { ok: boolean; reason?: string; orderId?: string; amount?: number }) };
  }

  it("값: 11개(10개 + 1개)를 9,900원 대신 7,900원, 20%", () => {
    assert.deepEqual([DEAL_PACK.count, DEAL_PACK.price, DEAL_PACK.note, POUCH_DEAL.price, POUCH_DEAL.hours, DEAL_PERCENT], [11, 9900, "10개 + 1개 더", 7900, 24, 20]);
    assert.equal(getPouchPack("p11")?.price, 9900, "가격표는 그대로 두고 할인 중인 회원에게만 바꾼다");
  });

  it("새로 가입하면 그때부터 24시간이고, 다시 로그인해도 늘어나지 않는다. 주문 금액은 서버가 정한다", async () => {
    const b = new Browser();
    const { created, member } = await join(b, "1");
    assert.equal(created, true);
    const deal = (await b.me()).member!.deal!;
    assert.ok(deal.left > DAY - 60_000 && deal.left <= DAY);
    assert.equal(deal.bought, false);

    const r = await order(b, { pack: "p11", amount: 1, shown: 7900 });
    assert.equal(r.amount, 7900);
    assert.deepEqual((await getOrder(r.orderId!))?.pouch, { userId: member.userId, count: 11, back: "/pouch", deal: true });
    const other = await order(b, { pack: "p5", shown: 4800 });
    assert.equal(other.amount, 4800);
    assert.deepEqual((await getOrder(other.orderId!))?.pouch, { userId: member.userId, count: 5, back: "/pouch" });

    await age(member, 20 * HOUR);
    assert.equal((await join(b, "1")).created, false);
    const left = (await b.me()).member!.deal!.left;
    assert.ok(left > 3.9 * HOUR && left <= 4 * HOUR, `${left}`);
  });

  it("24시간이 지나면 정말 9,900원이고, 할인가가 보이던 화면에서 누르면 주문을 만들지 않고 알린다", async () => {
    const b = new Browser();
    const { member } = await join(b, "1");
    await age(member, DAY);
    assert.equal((await b.me()).member?.deal, null);
    assert.deepEqual(await order(b, { pack: "p11", shown: 7900 }), { status: 409, ok: false, reason: "price" });
    assert.equal((await mem.keys("order:*")).length, 0);
    assert.equal((await order(b, { pack: "p11", shown: 9900 })).amount, 9900);
    // 화면이 아직 할인을 모르는 동안 눌렀으면 더 싼 값으로 판다
    await age(member, DAY - HOUR);
    assert.equal((await order(b, { pack: "p11", shown: 9900 })).amount, 7900);

    const at = (ms: number) => new Date(Date.parse("2027-01-02T09:00:00+09:00") + ms);
    const m = { ...member, dealAt: at(0).toISOString() };
    assert.deepEqual([packFor(m, "p11", at(DAY - 1))?.price, packFor(m, "p11", at(DAY))?.price], [7900, 9900]);
    assert.equal(dealOf(m, at(-HOUR))?.left, DAY, "서버 시계가 조금 어긋나도 24시간을 넘기지 않는다");
    assert.equal(packFor(m, "p100", at(0)), undefined);
  });

  it("이 할인이 생기기 전에 가입한 회원도 다시 들어오면 그때부터 24시간이 열린다(2027-01-01 저녁 사용자 결정). 할인을 보여 주지 않는 화면이 부른 것으로는 열리지 않는다", async () => {
    const old = new Browser("2.2.2.2");
    const member = await old.login("77");
    assert.equal((await old.me()).member?.deal, null, "결제 직전 화면처럼 할인을 보여 주지 않는 화면");
    assert.equal((await order(old, { pack: "p11" })).amount, 9900);
    const deal = (await old.me("?deal=1")).member!.deal!;
    assert.ok(deal.left > DAY - 60_000 && deal.left <= DAY);
    assert.equal((await order(old, { pack: "p11", shown: 7900 })).amount, 7900);
    // 다시 들어와도 늘어나지 않고, 24시간이 지나면 끝나서 다시 열리지 않는다
    await age(member, 23 * HOUR);
    const left = (await old.me("?deal=1&log=1")).member!.deal!.left;
    assert.ok(left > 0.9 * HOUR && left <= HOUR, `${left}`);
    await age(member, DAY);
    assert.equal((await old.me("?deal=1")).member?.deal, null);
    assert.equal((await order(old, { pack: "p11" })).amount, 9900);
  });

  it("탈퇴했다가 다시 가입한 사람에게는 다시 들어와도 열리지 않는다", async () => {
    const b = new Browser();
    const { member } = await join(b, "1");
    await deleteMember((await getMember(member.userId))!);
    const again = await join(b, "1");
    assert.equal(again.created, true);
    assert.equal((await b.me("?deal=1")).member?.deal, null);
    assert.equal((await getMember(again.member.userId))?.dealSkip, "rejoin");
    assert.equal((await order(b, { pack: "p11" })).amount, 9900);
  });

  it("답을 받는 중이면 이번에는 열지 않고 다음에 연다. 그사이 탈퇴한 회원의 기록을 다시 만들지 않는다", async () => {
    const b = new Browser();
    const member = await b.login("5");
    const release = (await takeLock(memberLock(member.userId), 30))!;
    assert.equal((await b.me("?deal=1")).member?.deal, null);
    await release();
    assert.ok((await b.me("?deal=1")).member?.deal);
    const gone = await new Browser().login("6");
    await deleteMember(gone);
    assert.equal(dealOf(await openDeal(gone)), null);
    assert.deepEqual(await mem.keys(`member:${gone.userId}`), []);
    process.env.DISCIPLE_CHAT = "0";
    const closed = new Browser();
    await closed.login("7");
    assert.equal((await closed.me("?deal=1")).member?.deal, null, "상담소를 꺼 두면 열지 않는다");
    delete process.env.DISCIPLE_CHAT;
    assert.ok((await closed.me("?deal=1")).member?.deal);
  });

  it("같은 폰의 새 계정도 할인은 받는다. 없애기 전에 미뤄 둔 선물을 나중에 받아도 할인 시각은 그대로다", async () => {
    const b = new Browser();
    await join(b, "1");
    const second = await join(b, "2");
    const me = (await b.me()).member!;
    assert.deepEqual([me.gift, me.balance, Boolean(me.deal)], ["ended", 0, true]);
    assert.ok(second.created);

    process.env.GIFT_DAILY_MAX = "1";
    // 오늘 나갈 하나가 먼저 나가서, 없애기 전에 가입한 이 회원의 선물은 다음 날로 미뤄졌다
    const first = new Browser("4.4.4.4");
    await first.login("4");
    assert.equal((await first.me()).member?.balance, 1);
    const phone = new Browser("3.3.3.3");
    const late = { member: await phone.login("3") };
    await phone.me("?deal=1");
    const before = (await getMember(late.member.userId))!;
    assert.ok(before.dealAt && !before.giftAt);
    assert.equal(await giveSignupGift({ member: before, deviceId: "d".repeat(22), ip: "3.3.3.3", now: new Date(Date.now() + DAY) }), "given");
    assert.equal((await getMember(late.member.userId))?.dealAt, before.dealAt);
  });

  it("할인가로 사면 11개가 들어가고 창은 더 띄우지 않는다. 환불은 낸 돈에서 쓴 만큼 뺀다", async () => {
    const b = new Browser();
    const { member } = await join(b, "1");
    const pay = async (pack: string) => {
      const { order: o } = await createPouchOrder({ userId: member.userId, pack: packFor((await getMember(member.userId))!, pack)!, back: "/pouch" });
      await updateOrderStatus(o.orderId, { status: "paid", approvedAt: new Date().toISOString() });
      assert.equal(await creditPouchOrder(o.orderId), "credited");
      return o;
    };
    await pay("p1");
    assert.equal((await b.me()).member?.deal?.bought, false, "다른 묶음을 산 것은 할인을 쓴 것이 아니다");
    assert.equal((await pay("p11")).amount, 7900);
    assert.equal((await b.me()).member?.deal?.bought, true);
    assert.equal(await pouchBalance(member.userId), 1 + 11, "산 것만. 가입 선물은 없다");
    assert.equal((await order(b, { pack: "p11", shown: 7900 })).amount, 7900, "시간 안이면 더 살 수 있다");
    assert.deepEqual([pouchRefundAmount(7900, 11, 0), pouchRefundAmount(7900, 11, 3), pouchRefundAmount(7900, 11, 8)], [7900, 4930, 0]);
  });

  it("상담소를 꺼 두면 할인을 보이지 않는다", async () => {
    const b = new Browser();
    await join(b, "1");
    process.env.DISCIPLE_CHAT = "0";
    assert.equal((await b.me()).member?.deal, null);
  });
});

describe("24시간 할인: 화면", () => {
  const plain = (html: string) => html.replaceAll("<!-- -->", "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const popup = (left: number) => renderToStaticMarkup(createElement(DealPopup, { endsAt: new Date(Date.now() + left).toISOString(), onClose() {} }));

  it("전체 화면 창: 붉은 복주머니 → 취소선 9,900원 → 7,900원 → 남은 시간 → 충전 화면으로", () => {
    const html = popup(DAY);
    const at = ['aria-label="붉은 복주머니"', "<s>9,900원</s>", ">7,900원<", "이벤트 종료까지", 'href="/pouch"'].map((s) => html.indexOf(s));
    assert.ok(at.every((i) => i > 0), `${at}`);
    assert.deepEqual(at, [...at].sort((a, b) => a - b));
    assert.match(plain(html), /24시간 한정 특가 복주머니 10개 \+ 1개 .*20% 7,900원 이벤트 종료까지 (24:00:00|23:59:59) 7,900원에 11개 받기/);
    assert.doesNotMatch(html, /새로 가입한/, "전에 가입한 회원에게도 뜬다");
  });

  it("시간이 다 되면 '이벤트 종료'이고 사러 가는 버튼이 없다", () => {
    const html = popup(-1);
    assert.match(plain(html), /7,900원 이벤트 종료 닫기/);
    assert.doesNotMatch(html, /href=|종료까지|role="timer"/);
  });

  it("충전 화면: 할인 중에는 9,900원에 줄을 긋고 빨간 '기간 한정 7,900원', 끝나면 9,900원", () => {
    const card = (price: number, left: number | null, pack = DEAL_PACK) => renderToStaticMarkup(createElement(PackCard, { pack, price, on: true, dealEndsAt: left === null ? undefined : new Date(Date.now() + left).toISOString(), onPick() {} }));
    const live = card(7900, 5 * HOUR).replaceAll("<!-- -->", "");
    assert.match(live, /<s>9,900원<\/s>/);
    assert.match(live, /text-\[#FF6B60\]">기간 한정 7,900원</);
    assert.match(plain(live), /1개에 718원 .*이벤트 종료까지 (05:00:00|04:59:59)/);
    const over = plain(card(9900, -1));
    assert.match(over, /복주머니 11개 10개 \+ 1개 더 · 1개에 900원 9,900원 이벤트 종료/);
    assert.doesNotMatch(over, /기간 한정|7,900/);
    assert.match(plain(card(990, null, getPouchPack("p1")!)), /복주머니 1개 1개에 990원 990원 $/);
  });

  it("창은 첫 화면과 내 정보에서 바로(적는 중이 아닐 때), 대화창에서는 답을 다 들은 뒤에만 띄운다. 충전 화면에는 없다", () => {
    const src = (f: string) => fs.readFileSync(`src/components/disciple/${f}.tsx`, "utf8");
    assert.match(src("HomeTop"), /<DealOffer me=\{me\} \/>/);
    assert.match(src("AskScreen"), /<DealOffer me=\{me\} on=\{heardAll && canAsk && !sheet && !input\.trim\(\) && review !== "writing"\} delay=\{DEAL_AFTER_MS\} \/>/);
    assert.match(src("MeScreen"), /<DealOffer me=\{me\} on=\{Boolean\(member\) && !moving && !adding && !editing && !naming\} \/>/);
    assert.doesNotMatch(src("PouchScreen"), /<DealOffer/);
    // 할인을 보여 주는 화면만 할인을 열어 달라고 부른다. 결제 직전 화면의 작은 링크는 부르지 않는다
    assert.match(fs.readFileSync("src/components/disciple/use-me.ts", "utf8"), /const query = \[shop \? "deal=1" : "", withLog \? "log=1" : ""\]/);
    assert.match(src("AskOneLink"), /useMe\(false, false\)/);
  });

  it("창은 들어올 때마다 한 번: 같은 방문에는 다시 띄우지 않고, 30분 넘게 쉬었다 오면 새 방문이다", () => {
    const end = "2027-01-02T10:00:00.000Z";
    const now = Date.parse("2027-01-01T12:00:00Z");
    assert.equal(seenThisVisit(end, now, null), false);
    assert.equal(seenThisVisit(end, now, { end, at: now - 29 * 60_000 }), true);
    assert.equal(seenThisVisit("2027-01-02T10:00:04.000Z", now, { end, at: now }), true, "같은 할인도 읽을 때마다 몇 초는 다르다");
    assert.equal(seenThisVisit(end, now, { end, at: now - 31 * 60_000 }), false);
    assert.equal(seenThisVisit("2027-01-02T11:00:00.000Z", now, { end, at: now }), false, "다른 회원의 할인");
  });

  it("첫 화면 맨 위 띠: 할인 시간이 남은 회원에게는 빨간 띠에 '한정특가 복주머니 채우러 가기'가 흐르고 남은 시간이 줄어든다. 누르면 충전 화면", () => {
    const strip = (balance?: number) => renderToStaticMarkup(createElement(DealStrip, { endsAt: new Date(Date.now() + 5 * HOUR).toISOString(), balance })).replaceAll("<!-- -->", "");
    const html = strip(2);
    assert.match(html, /^<a [^>]*href="\/pouch"/);
    assert.match(html, /bg-\[#D92D34\]/);
    assert.equal((html.match(/한정특가 복주머니 채우러 가기 · 10개 \+ 1개 7,900원 · 지금 2개 있어/g) ?? []).length, 3, "흐르는 글 두 벌과 읽어 주는 글");
    assert.match(html, /role="timer"[^>]*>(05:00:00|04:59:59)</);
    assert.doesNotMatch(strip(0), /지금/);
    assert.doesNotMatch(strip(), /지금/);
    // 할인 시간이 남았을 때만 이 띠이고, 끝나면 원래 띠로 돌아간다. 움직임 줄이기 설정이면 글이 멈춘다
    assert.match(fs.readFileSync("src/components/disciple/HomeTop.tsx", "utf8"), /const onSale = useOnSale\(dealEnds\);[\s\S]*\{onSale && dealEnds \? \(\s*<DealStrip endsAt=\{dealEnds\} balance=\{balance\} \/>/);
    const css = fs.readFileSync("src/app/globals.css", "utf8").replaceAll("\r\n", "\n");
    assert.match(css, /\.deal-marquee \{\n  animation: review-marquee 13s linear infinite;/);
    assert.match(css, /prefers-reduced-motion: reduce\) \{\n  \.screen-enter,\n  \.fade-up,\n  \.review-marquee,\n  \.review-strip,\n  \.deal-marquee \{\n    animation: none;/);
  });
});
