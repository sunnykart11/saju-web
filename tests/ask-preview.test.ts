import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { NextResponse } from "next/server";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GET as draftGET, POST as draftPOST, type DraftInfo } from "../src/app/api/ask/draft/route.ts";
import { POST as previewPOST } from "../src/app/api/ask/preview/route.ts";
import { POST as restPOST } from "../src/app/api/ask/rest/route.ts";
import { GET as talkGET, type TalkInfo } from "../src/app/api/ask/talk/route.ts";
import { GET as kakaoCallback } from "../src/app/api/auth/kakao/callback/route.ts";
import { GET as kakaoStart } from "../src/app/api/auth/kakao/start/route.ts";
import { AskBubbles } from "../src/components/disciple/AskBubbles.tsx";
import { PreviewCard } from "../src/components/disciple/PreviewCard.tsx";
import { PRIVACY_REVISION_6 } from "../src/config/privacy-revision.ts";
import type { ChatStreamArgs } from "../src/lib/chat/client.ts";
import { chatSpendKey } from "../src/lib/chat/limits.ts";
import { askDeps } from "../src/lib/disciple/ask.ts";
import { closeHeard, heardHeld, heardToday, markHeard } from "../src/lib/disciple/keep.ts";
import { ASK_CRISIS, ASK_ERROR_MARK, ASK_FREE_MARK, ASK_MORE_MARK, readAnswer } from "../src/lib/disciple/lines.ts";
import type { Rest } from "../src/lib/disciple/preview.ts";
import { saveTalk } from "../src/lib/disciple/talk.ts";
import { carriedDraft, DRAFT_COOKIE, DRAFT_TTL } from "../src/lib/member/draft.ts";
import { kakaoDeps } from "../src/lib/member/kakao.ts";
import { finishLogin } from "../src/lib/member/login.ts";
import { birthOf, changeBirth, getMember, type MemberBirth } from "../src/lib/member/members.ts";
import { addPouch, pouchBalance, pouchLog, takePouch } from "../src/lib/member/pouch.ts";
import { SESSION_COOKIE } from "../src/lib/member/session.ts";
import { setRedisForTest } from "../src/lib/store.ts";
import { Browser } from "./helpers/browser.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const BIRTH: MemberBirth = { gender: "F", calendar: "solar", year: 1993, month: 5, day: 12, isLeapMonth: false, hour: 14, minute: 20 };
const OTHER: MemberBirth = { ...BIRTH, year: 1988, month: 2 };
const LINES = Array.from({ length: 10 }, (_, i) => `${i + 1}번째 말풍선이고 답 하나가 충분히 길어 보이게 서른 자쯤 적어 둔 줄`);
const NEXT = ["그 얘기 들려 줘", "8월엔 뭐 해?", "돈은 언제 모여?"];
const GOOD = `${LINES.join("\n")}\n---\n${NEXT.join("\n")}`;
const QUESTION = "나 이직해도 돼?";
/** 처리방침이 바뀐 다음 날 낮 */
const DAY = new Date("2027-01-02T12:00:00+09:00");

describe("가입 전 미리 듣기", () => {
  let mem: MemoryRedis;
  const ENV = ["PAYLOAD_ENCRYPTION_KEY", "DISCIPLE_CHAT", "MOCK_AI", "VERCEL_ENV", "ANTHROPIC_API_KEY", "ASK_PREVIEW", "FREE_CHAT_DAILY_USD", "GIFT_DAILY_MAX", "KAKAO_REST_API_KEY", "KAKAO_CLIENT_SECRET", "KAKAO_ADMIN_KEY"] as const;
  const saved: Record<string, string | undefined> = {};
  const realStream = askDeps.stream;
  const realNumber = kakaoDeps.memberNumber;
  const [log, error] = [console.log, console.error];
  let logs: string[] = [];
  let calls: ChatStreamArgs[] = [];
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
    calls = [];
    logs = [];
    console.log = (...a: unknown[]) => void logs.push(a.join(" "));
    console.error = (...a: unknown[]) => void logs.push(a.join(" "));
    askDeps.stream = says(GOOD);
  });
  afterEach(() => {
    mock.timers.reset();
    setRedisForTest(null);
    askDeps.stream = realStream;
    kakaoDeps.memberNumber = realNumber;
    console.log = log;
    console.error = error;
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  /** 첫 화면을 한 번 열어 기기 쿠키를 받은 손님 */
  async function visitor(ip = "1.1.1.1"): Promise<Browser> {
    const b = new Browser(ip);
    await b.me();
    return b;
  }
  const preview = async (b: Browser, body: Record<string, unknown> = {}) => b.take(await previewPOST(b.request("/api/ask/preview", { body: { who: "hong", question: QUESTION, birth: BIRTH, ...body } })));
  /** 진짜 가입처럼 선물까지 받는다 */
  async function join(b: Browser, number = "1"): Promise<string> {
    const done = (await finishLogin({ via: "kakao", identity: number, contact: number, request: b.request("/login") }))!;
    const res = NextResponse.json({});
    done.setCookies(res);
    b.take(res);
    return done.member.userId;
  }
  const rest = async (b: Browser, who = "hong") => {
    const res = b.take(await restPOST(b.request("/api/ask/rest", { body: { who } })));
    return { status: res.status, ...((await res.json()) as Partial<Rest> & { reason?: string }) };
  };
  /** heard: 들은 답만 찾아본다 */
  const draft = async (b: Browser, heard = false) => (await b.take(await draftGET(b.request(`/api/ask/draft${heard ? "?heard=1" : ""}`))).json()) as DraftInfo;
  const talks = async (b: Browser, who = "hong") => ((await (await talkGET(b.request(`/api/ask/talk?who=${who}`))).json()) as TalkInfo).talks;
  const reasonOf = async (res: Response) => [res.status, ((await res.json()) as { reason?: string }).reason];
  const heldKey = (b: Browser) => `ask:preview:${b.jar.get(DRAFT_COOKIE)!.replace(/^c\./, "")}`;

  it("앞 말풍선 셋만 내보내고, 나머지는 암호화해 한 시간만 맡아 둔다", async () => {
    for (const size of [1, 7, 40, 5000]) {
      askDeps.stream = says(GOOD, "end_turn", size);
      const b = await visitor(`2.2.2.${size % 200}`);
      const res = await preview(b);
      assert.equal(res.status, 200);
      const text = await res.text();
      assert.equal(text, LINES.slice(0, 3).join("\n") + ASK_MORE_MARK, `한 번에 ${size}자씩`);
      const read = readAnswer(text);
      assert.deepEqual([read.bubbles, read.more, read.ended, read.failed, read.free], [LINES.slice(0, 3), true, true, false, false]);
      const raw = String(await mem.get(heldKey(b)));
      // 숫자로는 가리지 않는다: 암호문은 무작위 글자라 "1993"이 우연히 들어 있을 수 있다
      assert.ok(raw.length > 200 && !/이직|말풍선|"year"/.test(raw), "저장소에 글이 그대로 남지 않는다");
      assert.ok(!res.headers.get("set-cookie")!.match(/말풍선|이직|year/));
      assert.match(res.headers.get("set-cookie")!, /saju_draft=[\w-]{22};.*HttpOnly/i);
      mock.timers.setTime(DAY.getTime() + (DRAFT_TTL + 1) * 1000);
      assert.equal(await mem.get(heldKey(b)), null, "한 시간 뒤에는 없다");
      mock.timers.setTime(DAY.getTime());
    }
    assert.ok(!logs.join("\n").match(/이직|말풍선|1993/), logs.join("\n"));
  });

  it("가입하면 선물 복주머니 하나로 같은 답을 끝까지 듣는다. 다시 불러도 한 번만 쓴다", async () => {
    const b = await visitor();
    await (await preview(b)).text();
    assert.deepEqual(await rest(b), { status: 401, ok: false, reason: "login" });
    const id = await join(b);
    assert.equal(await pouchBalance(id), 1);
    const r = await rest(b);
    assert.deepEqual([r.status, r.ok, r.answer, r.next, r.left], [200, true, LINES.join("\n"), NEXT, 0]);
    assert.equal(calls.length, 1, "AI는 처음 한 번만 부른다");

    assert.deepEqual(birthOf((await getMember(id))!), BIRTH);
    assert.deepEqual((await talks(b)).map((t) => [t.question, t.answer, t.next, t.paid]), [[QUESTION, LINES.join("\n"), NEXT, r.at]]);
    assert.equal((await pouchLog(id)).at(-1)!.at, r.at);
    // 받다가 끊겨 다시 부른 경우
    const again = await rest(b);
    assert.deepEqual([again.ok, again.answer, again.left, again.at], [true, LINES.join("\n"), 0, r.at]);
    assert.equal((await talks(b)).length, 1);
    assert.deepEqual((await pouchLog(id)).map((l) => l.kind), ["gift", "use"]);
    // 맡아 둔 생일과 답은 지웠다. 다시 들어온 화면에도 앞부분을 또 내놓지 않는다
    assert.ok(String(await mem.get(heldKey(b))).length < 200);
    assert.deepEqual(await draft(b, true), { draft: null, mine: false });
    assert.ok(!logs.join("\n").match(/이직|말풍선|1993/), logs.join("\n"));
  });

  it("아직 쓰는 중이면 다 쓸 때까지 기다렸다가 준다", async () => {
    let finish = () => {};
    const wait = new Promise<void>((ok) => (finish = ok));
    askDeps.stream = async (a) => {
      for (const l of LINES.slice(0, 4)) a.onText(`${l}\n`);
      await wait;
      return { text: GOOD, usd: 0.02, ms: 10, stopReason: "end_turn" };
    };
    const b = await visitor();
    // 앞부분은 답이 끝나기를 기다리지 않고 끝난다. 연결이 끊겨 못 받았어도 바로 다시 받을 수 있다
    assert.ok((await (await preview(b)).text()).endsWith(ASK_MORE_MARK));
    assert.deepEqual((await draft(b)).heard, LINES.slice(0, 3));
    await join(b);
    const going = rest(b);
    setTimeout(finish, 50);
    assert.equal((await going).answer, LINES.join("\n"));
  });

  it("듣다가 나갔다 오거나 끊겨도 이어진다: 들은 답만 찾아볼 때는 번호도 맡긴 질문도 지우지 않는다", async () => {
    let go = () => {};
    const wait = new Promise<void>((ok) => (go = ok));
    askDeps.stream = async (a) => {
      a.onText(`${LINES[0]}\n`);
      await wait;
      for (const l of LINES.slice(1)) a.onText(`${l}\n`);
      return { text: GOOD, usd: 0.02, ms: 10, stopReason: "end_turn" };
    };
    const b = await visitor();
    const going = await preview(b);
    assert.deepEqual(await draft(b, true), { draft: null, mine: false }, "앞부분을 아직 쓰는 중");
    go();
    await going.text();
    assert.deepEqual(await draft(b, true), { draft: { who: "hong", birth: BIRTH, question: QUESTION }, heard: LINES.slice(0, 3), mine: true });
    // 카카오로 넘어가며 맡긴 질문은 로그인하고 돌아왔을 때만 꺼낸다
    b.take(await draftPOST(b.request("/api/ask/draft", { body: { who: "daon", birth: BIRTH, question: "돈은 언제 모여?" } })));
    assert.deepEqual(await draft(b, true), { draft: null, mine: false });
    assert.deepEqual(await draft(b), { draft: { who: "daon", birth: BIRTH, question: "돈은 언제 모여?" }, mine: true });
  });

  it("다른 제자에게는 들려주지 않는다. 맡아 둔 답은 그대로 남는다", async () => {
    const b = await visitor();
    await (await preview(b)).text();
    const id = await join(b);
    assert.deepEqual(await rest(b, "daon"), { status: 404, ok: false, reason: "gone" });
    assert.equal(await pouchBalance(id), 1);
    assert.equal((await rest(b)).ok, true);
  });

  it("복주머니가 없으면 답을 맡아 둔 채 알려 주고, 채우고 오면 들려준다", async () => {
    const b = await visitor();
    await (await preview(b)).text();
    const id = await join(b);
    // 선물은 다른 제자에게 이미 썼다
    const now = new Date();
    await takePouch(id, "daon", now);
    await saveTalk(id, "daon", { at: now.toISOString(), question: "q", answer: "a", next: [], paid: now.toISOString(), birth: "x" });
    assert.deepEqual(await rest(b), { status: 402, ok: false, reason: "pouch" });
    assert.equal((await draft(b)).heard?.length, 3);
    await addPouch(id, { at: new Date().toISOString(), kind: "buy", n: 3 });
    assert.deepEqual([(await rest(b)).ok, await pouchBalance(id)], [true, 2]);
  });

  it("돌아온 손님에게 들은 데까지 다시 보여 준다. 꺼내도 지우지 않는다", async () => {
    const b = await visitor();
    await (await preview(b)).text();
    for (let i = 0; i < 2; i++) assert.deepEqual(await draft(b), { draft: { who: "hong", birth: BIRTH, question: QUESTION }, heard: LINES.slice(0, 3), mine: true });
    assert.ok(b.jar.has(DRAFT_COOKIE));
    // 들은 데까지만 준다
    assert.ok(!JSON.stringify(await draft(b)).includes("4번째"));
  });

  it("다른 브라우저로 이어받은 답은 회원이 쓰던 생일을 바꾸지 않는다", async () => {
    const a = await visitor();
    await (await preview(a)).text();
    const b = await visitor("3.3.3.3");
    const id = await join(b);
    await changeBirth((await getMember(id))!, OTHER, new Date());
    b.jar.set(DRAFT_COOKIE, carriedDraft(a.jar.get(DRAFT_COOKIE)!));
    assert.equal((await draft(b)).mine, false);
    assert.equal((await rest(b)).ok, true);
    assert.deepEqual(birthOf((await getMember(id))!), OTHER);
  });

  it("카카오에 다녀와도 이어진다. 카카오톡을 거쳐 다른 브라우저로 돌아왔으면 손님이 눌러야 들려준다", async () => {
    for (const k of ["KAKAO_REST_API_KEY", "KAKAO_CLIENT_SECRET", "KAKAO_ADMIN_KEY"]) process.env[k] = "test";
    /** home: 돌아온 브라우저 */
    const kakao = async (from: Browser, number: string, home = from) => {
      kakaoDeps.memberNumber = async () => number;
      const start = from.take(await kakaoStart(from.request("/api/auth/kakao/start?back=/ask/hong")));
      const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
      return new URL(home.take(await kakaoCallback(home.request(`/api/auth/kakao/callback?code=abc&state=${encodeURIComponent(state)}`))).headers.get("location")!).search;
    };
    const a = await visitor();
    await (await preview(a)).text();
    assert.equal(await kakao(a, "1"), "?login=new");
    assert.deepEqual([(await draft(a)).heard?.length, (await draft(a)).mine, (await rest(a)).answer], [3, true, LINES.join("\n")]);

    const b = await visitor("6.6.6.6");
    await (await preview(b)).text();
    const safari = new Browser("6.6.6.6");
    assert.equal(await kakao(b, "2", safari), "?login=again");
    assert.equal(await kakao(safari, "2"), "?login=new");
    assert.deepEqual([(await draft(safari)).heard?.length, (await draft(safari)).mine, (await rest(safari)).answer], [3, false, LINES.join("\n")]);
    assert.equal(calls.length, 2);
  });

  it("들려줄 수 없으면 AI를 부르지 않고 가입부터 권한다", async () => {
    const no = async (b: Browser, why: string) => {
      assert.equal((await b.me()).preview, false, why);
      assert.deepEqual(await reasonOf(await preview(b)), [403, "join"], why);
    };
    const b = await visitor();
    assert.equal((await b.me()).preview, true);
    mock.timers.setTime(new Date(PRIVACY_REVISION_6.effectiveAt).getTime() - 1000);
    await no(b, "처리방침이 바뀌기 전");
    mock.timers.setTime(DAY.getTime());
    process.env.ASK_PREVIEW = "0";
    await no(b, "꺼 둠");
    delete process.env.ASK_PREVIEW;
    await mem.set(chatSpendKey(new Date()), 10_000_000);
    await no(b, "하루 비용 상한");
    await mem.set(chatSpendKey(new Date()), 0);
    await join(await visitor("5.5.5.5"), "99");
    process.env.GIFT_DAILY_MAX = "1";
    await no(b, "오늘 선물이 다 나감");
    delete process.env.GIFT_DAILY_MAX;
    assert.equal(calls.length, 0);
    // 이 폰으로 선물을 받은 사람
    await join(b);
    b.jar.delete(SESSION_COOKIE);
    assert.deepEqual(await reasonOf(await preview(b)), [403, "join"], "선물이 나간 폰");
    assert.equal(calls.length, 0);
  });

  it("같은 IP에서는 하루 열 번까지, 비용은 무료 대화와 같은 하루 합계에 넣는다", async () => {
    for (let i = 0; i < 10; i++) {
      mock.timers.setTime(DAY.getTime() + i * 60_000);
      assert.equal((await preview(await visitor())).status, 200);
    }
    await new Promise((ok) => setTimeout(ok, 20));
    assert.equal(await mem.get(chatSpendKey(new Date())), 200_000);
    mock.timers.setTime(DAY.getTime() + 20 * 60_000);
    const b = await visitor();
    assert.equal((await b.me()).preview, false);
    assert.deepEqual(await reasonOf(await preview(b)), [403, "join"]);
    assert.equal(calls.length, 10);
    assert.equal((await (await visitor("9.9.9.9")).me()).preview, true, "다른 IP는 된다");
  });

  it("상담 전화·빈 말·생일은 /api/ask와 같게 가린다", async () => {
    const b = await visitor();
    const crisis = await preview(b, { question: "그냥 죽고 싶어" });
    assert.deepEqual(await crisis.json(), { ok: true, kind: "crisis", text: ASK_CRISIS });
    assert.deepEqual(await reasonOf(await preview(b, { question: "ㅎㅎ" })), [400, "blank"]);
    assert.deepEqual(await reasonOf(await preview(b, { birth: { ...BIRTH, year: 2020 } })), [400, "age"]);
    assert.deepEqual(await reasonOf(await preview(b, { birth: null })), [400, "birth"]);
    assert.deepEqual(await reasonOf(await preview(b, { who: "nobody" })), [400, "invalid"]);
    assert.equal(calls.length, 0);
  });

  it("AI가 상담 전화를 안내하면 끊지 않고 끝까지 들려주고, 가입을 권하거나 맡아 두지 않는다", async () => {
    const said = ["많이 지치셨겠어요.", "이 이야기는 사람과 먼저 나누셨으면 해요. 자살예방상담전화 109가 있어요.", "혼자 버티지 않으셔도 돼요.", "지금 바로 걸어 주세요."].join("\n");
    askDeps.stream = says(said, "end_turn", 9);
    const b = await visitor();
    const text = await (await preview(b)).text();
    assert.equal(text, said + ASK_FREE_MARK);
    const held = await draft(b);
    assert.deepEqual([held.draft, held.heard], [null, undefined]);
  });

  it("답이 못 되면 질문만 맡아 두고, 가입한 뒤 처음부터 답할 수 있게 한다", async () => {
    const broken: [string, typeof askDeps.stream, boolean][] = [
      ["처음부터 끊김", async () => Promise.reject(new Error("down")), false],
      ["셋째 말풍선 전에 잘림", says(LINES.slice(0, 2).join("\n"), "max_tokens"), false],
      ["앞부분을 보낸 뒤 끊김", async (a) => { for (const l of LINES.slice(0, 5)) a.onText(`${l}\n`); throw new Error("down"); }, true],
      ["앞부분을 보낸 뒤 잘림", says(LINES.slice(0, 6).join("\n"), "max_tokens"), true],
    ];
    for (const [i, [why, stream, heard]] of broken.entries()) {
      askDeps.stream = stream;
      const b = await visitor(`4.4.4.${i}`);
      const text = await (await preview(b)).text();
      assert.ok(text.endsWith(heard ? ASK_MORE_MARK : ASK_ERROR_MARK), why);
      await new Promise((ok) => setTimeout(ok, 10));
      const id = await join(b, `${i + 10}`);
      assert.deepEqual(await rest(b), { status: 404, ok: false, reason: "gone" }, why);
      assert.deepEqual(await draft(b), { draft: { who: "hong", birth: BIRTH, question: QUESTION }, mine: true }, why);
      assert.equal(await pouchBalance(id), 1, why);
    }
  });

  it("서버가 끊겨 영영 끝나지 않을 답은 기다리지 않는다", async () => {
    askDeps.stream = async (a) => {
      for (const l of LINES.slice(0, 4)) a.onText(`${l}\n`);
      return new Promise(() => {});
    };
    const b = await visitor();
    await (await preview(b)).text();
    const id = await join(b);
    mock.timers.setTime(DAY.getTime() + 111_000);
    assert.deepEqual(await rest(b), { status: 404, ok: false, reason: "gone" });
    assert.equal(await pouchBalance(id), 1);
  });

  it("다른 질문을 맡기면 번호가 바뀌고, 그 질문은 전처럼 한 번만 꺼낸다", async () => {
    const b = await visitor();
    await (await preview(b)).text();
    b.take(await draftPOST(b.request("/api/ask/draft", { body: { who: "daon", question: "연락 올까요?", birth: BIRTH } })));
    assert.deepEqual(await draft(b), { draft: { who: "daon", birth: BIRTH, question: "연락 올까요?" }, mine: true });
    assert.equal((await draft(b)).draft, null);
  });

  it("회원에게는 미리 듣기를 권하지 않는다", async () => {
    const b = await visitor();
    await join(b);
    assert.equal((await b.me()).preview, false);
  });
});

describe("가입 전 미리 듣기: 화면", () => {
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  it("한 폰에서 하루 한 번(한국 날짜). 한 시간 안에 다시 오면 들은 데까지 이어 보여 준다", () => {
    const s = store();
    const at = (t: string) => new Date(`2027-01-02T${t}+09:00`);
    assert.deepEqual([heardToday(s, at("10:00:00")), heardHeld(s, at("10:00:00"))], [false, false]);
    markHeard(s, at("10:00:00"));
    assert.deepEqual([heardToday(s, at("10:59:00")), heardHeld(s, at("10:59:00"))], [true, true]);
    assert.deepEqual([heardToday(s, at("11:01:00")), heardHeld(s, at("11:01:00"))], [true, false]);
    closeHeard(s, at("10:10:00"));
    assert.deepEqual([heardToday(s, at("10:20:00")), heardHeld(s, at("10:20:00"))], [true, false]);
    assert.equal(heardToday(s, new Date("2027-01-03T00:00:01+09:00")), false, "다음 날 다시 된다");
    markHeard(s, at("00:30:00"));
    assert.equal(heardToday(s, at("23:59:00")), true);
    // 저장소를 못 쓰는 브라우저
    assert.deepEqual([heardToday(null), heardHeld(null)], [false, false]);
    assert.doesNotThrow(() => markHeard(null));
  });

  it("카드: 가입 전·복주머니가 있는 회원·없는 회원에게 맞는 버튼과 값을 보여 준다", () => {
    const card = (p: { balance?: number; gift: boolean }) => renderToStaticMarkup(createElement(PreviewCard, { ...p, accent: "#fff", charge: "/pouch?back=/ask/hong", onMore() {}, onOther() {} }));
    assert.match(card({ gift: true }), /<button[^>]*>가입하고 마저 듣기<\/button>.*결제는 없어/);
    assert.ok(!card({ gift: false }).includes("결제는 없어"));
    assert.match(card({ balance: 2, gift: false }), /<button[^>]*>마저 듣기<\/button>.*지금 2개 있어/);
    assert.match(card({ balance: 0, gift: false }), /<a[^>]*href="\/pouch\?back=\/ask\/hong"[^>]*>복주머니 채우고 마저 듣기<\/a>.*990원/);
  });

  it("이미 들은 말풍선은 처음부터 다 보이고, 그다음을 기다리는 동안 점이 보인다", () => {
    const html = (p: object) => renderToStaticMarkup(createElement(AskBubbles, { who: "hong", lines: LINES.slice(0, 3), ...p }));
    const waiting = html({ heard: 3, streaming: true });
    for (const l of LINES.slice(0, 3)) assert.ok(waiting.includes(`<p>${l}</p>`));
    assert.ok(waiting.includes("사주를 보는 중"));
    assert.ok(!html({ heard: 3 }).includes("사주를 보는 중"));
  });

  it("대화창: 가입 전이고 오늘 처음이면 앞부분부터, 아니면 가입부터. 알림 문구는 미리 들을 수 있는 손님에게만", () => {
    const src = fs.readFileSync("src/components/disciple/AskScreen.tsx", "utf8").replace(/\r\n/g, "\n");
    assert.match(src, /if \(canHear\) return void hearFirst\(question\);\n\s*openSheet\(\);/);
    assert.match(src, /const canHear = Boolean\(me\?\.preview\) && !heardToday\(browserStore\(\)\);/);
    assert.match(src, /\{canHear \? \(\n\s*<p[^>]*>\n\s*보내면 생일과 질문이 답을 쓰는 AI 회사\(미국\)로 가\. 이름은 보내지 않아\./);
    // 들은 답을 둔 채 카카오로 넘어가면 그 번호를 덮어쓰지 않는다
    assert.match(src, /if \(!asked\.current \|\| part\) return true;/);
  });
});
