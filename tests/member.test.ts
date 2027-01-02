import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { GET as draftGET, POST as draftPOST } from "../src/app/api/ask/draft/route.ts";
import { POST as sendPOST } from "../src/app/api/auth/email/send/route.ts";
import { POST as verifyPOST } from "../src/app/api/auth/email/verify/route.ts";
import { GET as kakaoCallback } from "../src/app/api/auth/kakao/callback/route.ts";
import { GET as kakaoStart } from "../src/app/api/auth/kakao/start/route.ts";
import { POST as logoutPOST } from "../src/app/api/auth/logout/route.ts";
import { POST as deletePOST } from "../src/app/api/member/delete/route.ts";
import { discipleMode } from "../src/config/disciples.ts";
import { isLoginEmail } from "../src/lib/email-check.ts";
import { checkLoginCode, emailIdentity, sendLoginCode } from "../src/lib/member/email-code.ts";
import { giftReady, giveSignupGift } from "../src/lib/member/gift.ts";
import { surelyTooYoung } from "../src/lib/member/birth-form.ts";
import { safeBack, sameOrigin, siteOrigin } from "../src/lib/member/http.ts";
import { kakaoAuthorizeUrl, kakaoDeps, kakaoMemberNumber, packState, readState } from "../src/lib/member/kakao.ts";
import { contactLabel, deleteMember, findOrCreateMember, getMember, parseMemberBirth, saveBirth, birthOf } from "../src/lib/member/members.ts";
import { pouchBalance } from "../src/lib/member/pouch.ts";
import { hmac, open, sameSecret, seal } from "../src/lib/member/secret.ts";
import { setRedisForTest } from "../src/lib/store.ts";
import { Browser, SITE } from "./helpers/browser.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const BIRTH = { gender: "F", calendar: "solar", year: 1995, month: 3, day: 9, isLeapMonth: false, hour: null, minute: null } as const;
const ENV = ["PAYLOAD_ENCRYPTION_KEY", "KAKAO_REST_API_KEY", "KAKAO_CLIENT_SECRET", "KAKAO_ADMIN_KEY", "RESEND_API_KEY", "MAIL_FROM", "DISCIPLE_CHAT", "LOGIN_MAIL_DAILY", "GIFT_DAILY_MAX", "OPS_EMAIL"] as const;

describe("제자 상담소 회원", () => {
  let mem: MemoryRedis;
  const saved: Record<string, string | undefined> = {};
  const realFetch = globalThis.fetch;
  const realKakao = { ...kakaoDeps };
  /** 보낸 메일의 인증번호 */
  let mails: { to: string; code: string }[] = [];

  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    for (const k of ENV) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    process.env.KAKAO_REST_API_KEY = "rest";
    process.env.KAKAO_CLIENT_SECRET = "secret";
    process.env.KAKAO_ADMIN_KEY = "admin";
    process.env.RESEND_API_KEY = "re_test";
    process.env.MAIL_FROM = "혜안아씨 <a@hyeanassi.kr>";
    mails = [];
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { to: string[]; text: string };
      mails.push({ to: body.to[0], code: /(\d{6})/.exec(body.text)?.[1] ?? "" });
      return new Response(JSON.stringify({ id: "mail" }), { status: 200 });
    }) as typeof fetch;
  });
  afterEach(() => {
    setRedisForTest(null);
    globalThis.fetch = realFetch;
    Object.assign(kakaoDeps, realKakao);
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  async function emailLogin(b: Browser, email: string): Promise<Response> {
    const before = mails.length;
    const sent = await sendPOST(b.request("/api/auth/email/send", { body: { email, agreed: true } }));
    assert.equal(sent.status, 200, await sent.clone().text());
    assert.equal(mails.length, before + 1);
    return b.take(await verifyPOST(b.request("/api/auth/email/verify", { body: { email, code: mails.at(-1)!.code } })));
  }
  /** 카카오에 다녀온다. home: 돌아온 브라우저(다르면 카카오톡을 거친 경우) */
  async function kakaoLogin(from: Browser, number: string, opts: { back?: string; home?: Browser } = {}): Promise<Response> {
    kakaoDeps.memberNumber = async () => number;
    const start = from.take(await kakaoStart(from.request(`/api/auth/kakao/start?back=${encodeURIComponent(opts.back ?? "/ask/hong")}`)));
    const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
    const home = opts.home ?? from;
    return home.take(await kakaoCallback(home.request(`/api/auth/kakao/callback?code=abc&state=${encodeURIComponent(state)}`)));
  }

  it("스위치: 비우면 숨김, 1이면 열림, 0이면 끔", () => {
    assert.equal(discipleMode({}), "hidden");
    assert.equal(discipleMode({ DISCIPLE_CHAT: "1" }), "open");
    assert.equal(discipleMode({ DISCIPLE_CHAT: "0" }), "off");
  });

  it("암호화한 값은 되돌아오고, 확인값은 쓰임마다 다르며, 깨진 글은 null", () => {
    assert.deepEqual(open(seal({ a: 1 })), { a: 1 });
    assert.equal(open("broken"), null);
    assert.notEqual(hmac("a", "x"), hmac("b", "x"));
    assert.ok(sameSecret("abc", "abc") && !sameSecret("abc", "abd") && !sameSecret("abc", "abcd"));
  });

  it("돌아갈 곳은 정해 둔 화면만, 다른 사이트에서 온 POST는 막는다", () => {
    for (const ok of ["/ask/hong", "/ask/daon", "/ask/baek", "/pouch", "/me", "/"]) assert.equal(safeBack(ok), ok);
    for (const bad of ["https://evil.com", "//evil.com", "/ask/evil", "/ask/hong?x=1", "/report/o_1?t=2", undefined]) assert.equal(safeBack(bad), "/me");
    const b = new Browser();
    assert.equal(sameOrigin(b.request("/x", { body: {}, origin: SITE })), true);
    assert.equal(sameOrigin(b.request("/x", { body: {}, origin: "https://evil.com" })), false);
    assert.equal(siteOrigin(new Request("http://internal:3000/x", { headers: { "x-forwarded-host": "www.hyeanassi.kr", "x-forwarded-proto": "https" } })), SITE);
  });

  it("이메일 가입: 번호를 받아 넣으면 가입되고 복주머니 1개, 로그인은 쿠키로만", async () => {
    const b = new Browser();
    const res = await emailLogin(b, "Guest@naver.com");
    assert.deepEqual(await res.json(), { ok: true, created: true });
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("saju_sid="))!;
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=lax/i);
    const me = await b.me();
    assert.equal(me.member?.balance, 1);
    assert.equal(me.member?.gift, "had");
    assert.equal(me.member?.label, "Gu***@naver.com");
    // 저장소에는 토큰·이메일 원문이 없다
    const token = b.jar.get("saju_sid")!;
    const keys = await mem.keys("*");
    assert.ok(!keys.some((k) => k.includes(token) || /naver/i.test(k)));
    const userId = (await mem.get<{ userId: string }>(keys.find((k) => k.startsWith("session:"))!))!.userId;
    assert.ok(!JSON.stringify(await getMember(userId)).toLowerCase().includes("naver"));
    assert.equal((await getMember(userId))?.terms, "2027-01-01");
  });

  it("다시 오면 같은 회원으로 로그인되고 선물은 한 번뿐이다", async () => {
    const b = new Browser();
    await emailLogin(b, "guest@naver.com");
    b.take(await logoutPOST(b.request("/api/auth/logout", { body: {} })));
    assert.equal((await b.me()).member, null);
    mem.del(...(await mem.keys("login:code:*")));
    const again = await emailLogin(b, " guest@naver.com ");
    assert.deepEqual(await again.json(), { ok: true, created: false });
    assert.equal((await b.me()).member?.balance, 1);
  });

  it("같은 폰에서 새 계정을 만들면 선물이 나가지 않는다", async () => {
    const b = new Browser();
    await emailLogin(b, "one@naver.com");
    b.take(await logoutPOST(b.request("/api/auth/logout", { body: {} })));
    await emailLogin(b, "two@naver.com");
    const me = await b.me();
    assert.equal(me.member?.balance, 0);
    assert.equal(me.member?.gift, "device");
  });

  it("선물을 줄 수 있는지는 세지 않고 보기만 한다: 회원·이 폰에서 받은 사람·오늘 다 나간 날·같은 곳에서 많이 받은 날은 false", async () => {
    const ready = async (b: Browser) => (await b.me()).giftReady;
    const [phone, other] = [new Browser("1.1.1.1"), new Browser("2.2.2.2")];
    assert.equal(await ready(phone), true);
    assert.deepEqual(await mem.keys("*gift*"), [], "물어보기만 해서는 선물 수가 줄지 않는다");
    await emailLogin(phone, "one@naver.com");
    assert.equal((await phone.me()).member?.balance, 1);
    assert.equal(await ready(phone), false, "이미 회원");
    phone.take(await logoutPOST(phone.request("/api/auth/logout", { body: {} })));
    assert.equal(await ready(phone), false, "이 폰에서 받았다");
    assert.equal(await ready(other), true);
    process.env.GIFT_DAILY_MAX = "1";
    assert.equal(await ready(other), false, "오늘 줄 선물이 다 나갔다");
    delete process.env.GIFT_DAILY_MAX;
    process.env.DISCIPLE_CHAT = "0";
    assert.equal(await ready(other), false, "제자 상담소를 껐다");
    const ask = (day: string) => giftReady({ deviceId: "x".repeat(22), ip: "9.9.9.9", now: new Date(`${day}T10:00:00+09:00`) });
    await mem.set("rl:gift:9.9.9.9:20270102", 10);
    assert.deepEqual([await ask("2027-01-02"), await ask("2027-01-03")], [false, true]);
  });

  it("지메일 점·이름표는 같은 메일함으로 본다", () => {
    assert.equal(emailIdentity("A.b.C+x@Gmail.com"), "abc@gmail.com");
    assert.equal(emailIdentity("a.b@googlemail.com"), "ab@gmail.com");
    assert.equal(emailIdentity("a.b+x@naver.com"), "a.b+x@naver.com");
  });

  it("인증번호: 틀리면 다시, 다섯 번 틀리면 새로 받아야 하고, 한 번 쓰면 사라진다", async () => {
    const email = "guest@naver.com";
    assert.deepEqual(await sendLoginCode({ email, ip: "1.1.1.1" }), { ok: true });
    const { code } = mails[0];
    const wrong = code === "000000" ? "000001" : "000000";
    assert.deepEqual(await sendLoginCode({ email, ip: "1.1.1.1" }), { ok: false, reason: "wait" });
    for (let i = 0; i < 4; i++) assert.equal(await checkLoginCode(email, wrong), "wrong");
    assert.equal(await checkLoginCode(email, code), "ok");
    assert.equal(await checkLoginCode(email, code), "expired");
    assert.deepEqual(await sendLoginCode({ email, ip: "1.1.1.1" }), { ok: true });
    for (let i = 0; i < 5; i++) assert.equal(await checkLoginCode(email, wrong), "wrong");
    assert.equal(await checkLoginCode(email, mails[1].code), "expired", "다섯 번 틀린 번호는 맞는 번호도 받지 않는다");
  });

  it("하루 메일 상한에 닿으면 새 가입 메일은 멈추고, 이미 가입한 회원은 들어온다. 못 보낸 메일은 세지 않는다", async () => {
    const b = new Browser();
    await emailLogin(b, "member@naver.com");
    mem.del(...(await mem.keys("login:*")));
    process.env.LOGIN_MAIL_DAILY = "1";
    const real = globalThis.fetch;
    globalThis.fetch = (async () => new Response("{}", { status: 500 })) as typeof fetch;
    assert.deepEqual(await sendLoginCode({ email: "a@naver.com", ip: "1.1.1.1" }), { ok: false, reason: "mail" });
    globalThis.fetch = real;
    assert.deepEqual(await sendLoginCode({ email: "a@naver.com", ip: "1.1.1.1" }), { ok: true });
    // 상한에 걸린 요청이 회원 몫까지 채우지 않는다
    for (let i = 0; i < 15; i++) assert.deepEqual(await sendLoginCode({ email: `new${i}@naver.com`, ip: `2.2.2.${i}` }), { ok: false, reason: "limit" });
    const other = new Browser("3.3.3.3");
    assert.equal((await other.me()).email, true, "이메일 칸은 그대로 있다");
    await emailLogin(other, "member@naver.com");
    assert.equal((await other.me()).member?.balance, 1);
    // 회원 몫도 스무 통까지
    mem.del(...(await mem.keys("login:code:*")));
    await mem.set((await mem.keys("login:mail:*"))[0], 21);
    assert.deepEqual(await sendLoginCode({ email: "member@naver.com", ip: "4.4.4.4" }), { ok: false, reason: "limit" });
  });

  it("동의하지 않았거나 다른 사이트에서 부르거나 주소가 이상하면 메일을 보내지 않는다", async () => {
    const b = new Browser();
    assert.equal((await sendPOST(b.request("/api/auth/email/send", { body: { email: "a@naver.com" } }))).status, 400);
    assert.equal((await sendPOST(b.request("/api/auth/email/send", { body: { email: "a@naver.com", agreed: true }, origin: "https://evil.com" }))).status, 403);
    // 지메일은 +뒤를 떼고 견주므로, 이 주소가 통하면 victim의 번호가 attacker에게 갈 수 있다
    assert.equal(emailIdentity("victim+,attacker@gmail.com"), emailIdentity("victim@gmail.com"));
    for (const bad of ["victim+,attacker@gmail.com", "a@b.com,c@d.com", '"a b"@naver.com', "<a@naver.com>", "a;b@naver.com", "a@naver", "+x@gmail.com", `${"a".repeat(200)}@naver.com`]) {
      assert.equal(isLoginEmail(bad), false, bad);
      assert.equal((await sendPOST(b.request("/api/auth/email/send", { body: { email: bad, agreed: true } }))).status, 400, bad);
    }
    for (const ok of ["Guest.Name+tag@gmail.com", "a_b-c%d@mail.co.kr", "_x@naver.com", "1@a-b.kr"]) assert.ok(isLoginEmail(ok), ok);
    assert.equal(mails.length, 0);
  });

  it("꺼 둔 동안에는 전에 가입한 회원만 들어온다(환불·탈퇴). 새 회원도 새 선물도 없다", async () => {
    const [email, kakao] = [new Browser("1.1.1.1"), new Browser("2.2.2.2")];
    await emailLogin(email, "old@naver.com");
    await kakaoLogin(kakao, "100");
    mem.del(...(await mem.keys("login:code:*")));
    process.env.DISCIPLE_CHAT = "0";
    const members = (await mem.keys("member:m_*")).length;
    const [mail2, kakao2, stranger] = [new Browser("3.3.3.3"), new Browser("4.4.4.4"), new Browser("5.5.5.5")];
    assert.deepEqual(await (await emailLogin(mail2, "old@naver.com")).json(), { ok: true, created: false });
    const me = await mail2.me();
    assert.deepEqual([me.open, me.member?.balance], [false, 1]);
    assert.equal((await kakaoLogin(kakao2, "100", { back: "/me" })).headers.get("location"), `${SITE}/me?login=ok`);
    assert.equal((await kakao2.me()).member?.label, "카카오로 가입");
    // 처음 온 사람: 번호를 확인한 뒤에만 가입한 적이 없다고 알려 준다
    const no = await emailLogin(stranger, "new@naver.com");
    assert.deepEqual([no.status, await no.json()], [403, { ok: false, reason: "none" }]);
    assert.equal((await kakaoLogin(stranger, "999", { back: "/me" })).headers.get("location"), `${SITE}/me?login=none`);
    assert.equal((await stranger.me()).member, null);
    assert.equal((await mem.keys("member:m_*")).length, members);
  });

  it("카카오 값 셋이 모두 있어야 카카오 버튼을 보인다", async () => {
    assert.equal((await new Browser().me()).kakao, true);
    for (const k of ["KAKAO_REST_API_KEY", "KAKAO_CLIENT_SECRET", "KAKAO_ADMIN_KEY"]) {
      const v = process.env[k];
      delete process.env[k];
      assert.equal((await new Browser().me()).kakao, false, k);
      process.env[k] = v;
    }
  });

  it("카카오: 회원번호만 받는 주소로 보내고, 돌아오면 가입된다", async () => {
    const url = new URL(kakaoAuthorizeUrl(`${SITE}/api/auth/kakao/callback`, "s"));
    assert.equal(url.origin + url.pathname, "https://kauth.kakao.com/oauth/authorize");
    assert.equal(url.searchParams.get("redirect_uri"), "https://www.hyeanassi.kr/api/auth/kakao/callback");
    assert.equal(url.searchParams.has("scope"), false);
    const b = new Browser();
    const res = await kakaoLogin(b, "12345");
    assert.equal(res.headers.get("location"), `${SITE}/ask/hong?login=new`);
    const me = await b.me();
    assert.equal(me.member?.label, "카카오로 가입");
    assert.equal(me.member?.balance, 1);
    assert.equal((await kakaoLogin(b, "12345")).headers.get("location"), `${SITE}/ask/hong?login=ok`);
  });

  it("카카오톡을 거쳐 다른 브라우저로 돌아오면 그 코드로 로그인시키지 않고, 맡긴 질문만 이어받는다", async () => {
    const insta = new Browser("1.1.1.1");
    insta.take(await draftPOST(insta.request("/api/ask/draft", { body: { who: "hong", birth: BIRTH, question: "나 이직해도 돼?" } })));
    const chrome = new Browser("2.2.2.2");
    const res = await kakaoLogin(insta, "777", { home: chrome });
    assert.equal(res.headers.get("location"), `${SITE}/ask/hong?login=again`);
    assert.equal((await chrome.me()).member, null);
    // 그 자리에서 한 번 더 누르면 이어진다
    assert.equal((await kakaoLogin(chrome, "777")).headers.get("location"), `${SITE}/ask/hong?login=new`);
    const draft = (await chrome.take(await draftGET(chrome.request("/api/ask/draft"))).json()) as { draft: { who: string; question: string; birth: { year: number } }; mine: boolean };
    assert.equal(draft.draft.question, "나 이직해도 돼?");
    assert.equal(draft.draft.birth.year, 1995);
    // 주소로 이어받은 글은 남이 썼을 수도 있어 저절로 보내지 않는다
    assert.equal(draft.mine, false);
    // 한 번 꺼내면 없다
    assert.deepEqual(await (await draftGET(chrome.request("/api/ask/draft"))).json(), { draft: null, mine: false });
    assert.deepEqual(await mem.keys("ask:draft:*"), []);
  });

  it("같은 브라우저로 돌아오면 자기가 쓴 질문이라 바로 이어 간다. 남이 만든 주소로는 그렇게 되지 않는다", async () => {
    const take = async (b: Browser) => (await b.take(await draftGET(b.request("/api/ask/draft"))).json()) as { draft: { question: string } | null; mine: boolean };
    const write = async (b: Browser, question: string) => b.take(await draftPOST(b.request("/api/ask/draft", { body: { who: "hong", birth: BIRTH, question } })));
    const me = new Browser("1.1.1.1");
    await write(me, "나 이직해도 돼?");
    await kakaoLogin(me, "777");
    assert.deepEqual([(await take(me)).mine, me.jar.has("saju_draft")], [true, false]);
    // 남이 자기 질문을 맡기고 만든 주소를 로그인한 손님이 열었다
    const evil = new Browser("6.6.6.6");
    await write(evil, "남이 쓴 질문");
    const state = packState({ nonce: "x", back: "/ask/hong", draft: evil.jar.get("saju_draft")!, guest: "" });
    me.take(await kakaoCallback(me.request(`/api/auth/kakao/callback?code=x&state=${encodeURIComponent(state)}`)));
    const got = await take(me);
    assert.deepEqual([got.draft?.question, got.mine], ["남이 쓴 질문", false]);
  });

  it("카카오에서 취소·오류·깨진 state로 돌아와도 멈추지 않는다", async () => {
    const b = new Browser();
    const at = async (q: string) => (await kakaoCallback(b.request(`/api/auth/kakao/callback?${q}`))).headers.get("location");
    const state = encodeURIComponent(packState({ nonce: "n", back: "/ask/daon", draft: "", guest: "" }));
    assert.equal(await at(`error=access_denied&state=${state}`), `${SITE}/ask/daon?login=cancel`);
    assert.equal(await at(`error=server_error&state=${state}`), `${SITE}/ask/daon?login=fail`);
    assert.equal(await at("code=x&state=broken"), `${SITE}/me?login=again`);
    assert.equal(readState("broken"), null);
    assert.equal(await at(`code=x&state=${encodeURIComponent(packState({ nonce: "n", back: "https://evil.com", draft: "", guest: "" }))}`), `${SITE}/me?login=again`);
  });

  it("카카오 토큰 요청에는 시크릿을 넣고, 회원번호만 꺼내며, 오류는 번호만 남긴다", async () => {
    const calls: { url: string; body: string; auth: string | null }[] = [];
    const fake = (async (url: string, init?: RequestInit) => {
      calls.push({ url, body: String(init?.body ?? ""), auth: new Headers(init?.headers).get("authorization") });
      return new Response(JSON.stringify(url.includes("token") ? { access_token: "tok" } : { id: 98765, kakao_account: { email: "x@y.z" } }), { status: 200 });
    }) as unknown as typeof fetch;
    assert.equal(await kakaoMemberNumber({ code: "c", redirectUri: "r" }, fake), "98765");
    assert.match(calls[0].body, /client_secret=secret/);
    assert.equal(calls[1].auth, "Bearer tok");
    const bad = (async () => new Response(JSON.stringify({ error: "invalid_grant", error_code: "KOE320", error_description: "secret text" }), { status: 400 })) as unknown as typeof fetch;
    await assert.rejects(kakaoMemberNumber({ code: "c", redirectUri: "r" }, bad), /^Error: kakao token 400 KOE320$/);
  });

  it("같은 사람이 동시에 두 번 가입해도 회원은 하나", async () => {
    const [a, b] = await Promise.all([findOrCreateMember("kakao", "1", "1"), findOrCreateMember("kakao", "1", "1")]);
    assert.equal(a.member.userId, b.member.userId);
    assert.equal([a, b].filter((x) => x.created).length, 1);
    assert.equal((await mem.keys("member:m_*")).length, 1);
  });

  it("하루 선물 상한을 넘으면 버리지 않고 다음 날 준다", async () => {
    process.env.GIFT_DAILY_MAX = "1";
    const day1 = new Date("2027-01-02T10:00:00+09:00");
    const a = (await findOrCreateMember("kakao", "1", "1")).member;
    const b = (await findOrCreateMember("kakao", "2", "2")).member;
    assert.equal(await giveSignupGift({ member: a, deviceId: "a".repeat(22), ip: "1", now: day1 }), "given");
    assert.equal(await giveSignupGift({ member: b, deviceId: "b".repeat(22), ip: "2", now: day1 }), "later");
    assert.equal(await pouchBalance(b.userId), 0);
    assert.equal(await giveSignupGift({ member: b, deviceId: "b".repeat(22), ip: "2", now: new Date("2027-01-03T10:00:00+09:00") }), "given");
    assert.equal(await giveSignupGift({ member: (await getMember(b.userId))!, deviceId: "c".repeat(22), ip: "3", now: day1 }), "had");
    assert.equal(await pouchBalance(b.userId), 1);
  });

  it("생일은 한 번만 넣고 암호화한다. 없는 날짜와 만 14세 미만은 받지 않는다", async () => {
    const now = new Date("2027-01-02T10:00:00+09:00");
    assert.deepEqual(parseMemberBirth({ ...BIRTH, month: 2, day: 30 }, now), { ok: false, reason: "invalid" });
    assert.deepEqual(parseMemberBirth({ ...BIRTH, year: 2015 }, now), { ok: false, reason: "age" });
    // 화면은 그해 생일이 지나도 14세가 안 되는 사람만 가려낸다. 올해 14세가 되는 사람(2013년생)은 서버가 날짜까지 본다
    assert.deepEqual([2012, 2013, 2014].map((year) => surelyTooYoung({ ...BIRTH, year }, now)), [false, false, true]);
    assert.deepEqual(parseMemberBirth("x", now), { ok: false, reason: "invalid" });
    const ok = parseMemberBirth(BIRTH, now);
    assert.ok(ok.ok);
    const { member } = await findOrCreateMember("kakao", "1", "1");
    await saveBirth(member.userId, ok.birth);
    const saved = (await getMember(member.userId))!;
    assert.deepEqual(birthOf(saved), BIRTH);
    assert.ok(!JSON.stringify(saved).includes("1995"));
    assert.equal(contactLabel(saved), "카카오로 가입");
  });

  it("탈퇴하면 카카오 연결을 끊고 모두 지우며, 다른 창의 로그인도 풀린다", async () => {
    const unlinked: string[] = [];
    kakaoDeps.unlink = async (n) => (unlinked.push(n), true);
    const [phone, pc] = [new Browser("1.1.1.1"), new Browser("2.2.2.2")];
    await kakaoLogin(phone, "555");
    await kakaoLogin(pc, "555");
    assert.equal((await pc.me()).member?.balance, 1);
    const userId = (await mem.get<{ userId: string }>((await mem.keys("session:*"))[0]))!.userId;
    await mem.rpush(`talk:${userId}:hong`, "x");
    const res = phone.take(await deletePOST(phone.request("/api/member/delete", { body: {} })));
    assert.deepEqual(await res.json(), { ok: true, unlinked: true });
    assert.deepEqual(unlinked, ["555"]);
    assert.equal((await pc.me()).member, null);
    for (const p of ["member:*", "pouch:*", "talk:*"]) assert.deepEqual(await mem.keys(p), []);
    // 남는 것은 선물을 또 주지 않으려는 표시뿐이고, 누구인지는 적혀 있지 않다
    const left = await mem.keys("gift:*");
    assert.ok(!left.some((k) => k.includes("555") || k.includes(userId)));
    assert.equal((await deletePOST(phone.request("/api/member/delete", { body: {} }))).status, 401);
    await deleteMember({ userId: "m_none", via: "kakao", keyHash: "k", contact: "", createdAt: "", terms: "" });
  });

  it("탈퇴하고 다른 폰으로 다시 가입해도 선물은 또 나가지 않는다", async () => {
    kakaoDeps.unlink = async () => true;
    const [old, next] = [new Browser("1.1.1.1"), new Browser("2.2.2.2")];
    await kakaoLogin(old, "555");
    assert.equal((await old.me()).member?.balance, 1);
    old.take(await deletePOST(old.request("/api/member/delete", { body: {} })));
    assert.equal((await kakaoLogin(next, "555")).headers.get("location"), `${SITE}/ask/hong?login=new`);
    const me = await next.me();
    assert.deepEqual([me.member?.balance, me.member?.gift], [0, "device"]);
    // 다른 사람은 받는다
    const friend = new Browser("3.3.3.3");
    await kakaoLogin(friend, "556");
    assert.equal((await friend.me()).member?.balance, 1);
  });
});
