import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { POST as askPOST } from "../src/app/api/ask/route.ts";
import { GET as talkGET, type TalkInfo } from "../src/app/api/ask/talk/route.ts";
import { POST as birthPOST } from "../src/app/api/member/birth/route.ts";
import { POST as deletePOST } from "../src/app/api/member/delete/route.ts";
import { DISCIPLE_IDS, DISCIPLES, type DiscipleId } from "../src/config/disciples.ts";
import type { ChatStreamArgs } from "../src/lib/chat/client.ts";
import { askDeps } from "../src/lib/disciple/ask.ts";
import { ageKo, readingFacts } from "../src/lib/disciple/facts.ts";
import { dropKept, keep, readKept } from "../src/lib/disciple/keep.ts";
import { ASK_BLANK, ASK_CRISIS, ASK_ERROR_MARK, ASK_FREE_MARK, readAnswer } from "../src/lib/disciple/lines.ts";
import { SYSTEM, askPrompt } from "../src/lib/disciple/prompt.ts";
import { askedYear, askKind, isBlank, topicsOf } from "../src/lib/disciple/question.ts";
import { TALK_KEEP, recentTalk, saveTalk, talkKey } from "../src/lib/disciple/talk.ts";
import { takeLock } from "../src/lib/lock.ts";
import { birthText, draftOf, readDraft } from "../src/lib/member/birth-form.ts";
import { birthOf, getMember, type MemberBirth } from "../src/lib/member/members.ts";
import { addPouch, memberLock, pouchBalance, pouchLog, takePouch } from "../src/lib/member/pouch.ts";
import { seoulDate } from "../src/lib/years.ts";
import { setRedisForTest } from "../src/lib/store.ts";
import { Browser } from "./helpers/browser.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const BIRTH: MemberBirth = { gender: "F", calendar: "solar", year: 1993, month: 5, day: 12, isLeapMonth: false, hour: 14, minute: 20 };
const at = (s: string) => new Date(`${s}+09:00`);
const factsAt = (now: string, question: string, birth = BIRTH) => readingFacts({ birth, question, topics: topicsOf(question), now: at(now) }).text;
const lineOf = (text: string, label: string) => text.split("\n").find((l) => l.startsWith(`- ${label}`)) ?? "";

describe("제자 상담: 질문 읽기", () => {
  it("질문에서 고민 분야를 많아야 둘 읽는다", () => {
    const cases: [string, string[]][] = [
      ["2027년 나의 금전운과 이직운을 알려줘", ["돈", "일"]],
      ["헤어진 사람이 다시 연락 올까?", ["사랑"]],
      ["지나온 연도들 중에서 금전운이 좋았던 해는?", ["돈"]],
      ["오빠가 나 좋아할까?", ["사랑"]],
      ["엄마랑 자꾸 싸워", ["가족"]],
      ["요즘 왜 이렇게 지칠까?", ["건강"]],
      ["회사 다니기 너무 힘들어", ["일"]],
      ["내 사주에 남자 있어?", ["사랑"]],
      ["올해 안에 집 살 수 있을까?", ["돈"]],
      ["둘째 낳아도 될까?", ["가족"]],
      ["2027년은 어떤 해야?", []],
    ];
    for (const [q, want] of cases) assert.deepEqual(topicsOf(q), want, q);
    for (const id of DISCIPLE_IDS) for (const q of DISCIPLES[id].examples) assert.equal(topicsOf(q).length, 1, q);
  });

  it("'올해·내년'은 물어본 때의 한국 달력으로 센다", () => {
    const [dec, jan] = [seoulDate(at("2026-12-31T23:59")), seoulDate(at("2027-01-01T00:00"))];
    assert.deepEqual([dec, jan], [{ year: 2026, month: 12, day: 31 }, { year: 2027, month: 1, day: 1 }]);
    const both = (q: string) => [askedYear(q, dec), askedYear(q, jan)];
    assert.deepEqual(both("올해 이직해도 돼?"), [2026, 2027]);
    assert.deepEqual(both("내년 연애운 어때?"), [2027, 2028]);
    assert.deepEqual(both("작년엔 왜 그렇게 힘들었어?"), [2025, 2026]);
    assert.deepEqual(both("재작년엔 어땠어?"), [2024, 2025]);
    assert.deepEqual(both("새해 운세"), [2027, 2027]);
    assert.deepEqual(both("2029년에 결혼할까?"), [2029, 2029]);
    assert.deepEqual(both("나 1999년생인데 언제 결혼해?"), [null, null]);
  });

  it("질문 꼴: 지난 일 · 그럴 수 있는지 · 해도 되는지", () => {
    const cases: [string, string][] = [
      ["지나온 연도들 중에서 금전운이 좋았던 해는?", "past"],
      ["걔한테 연락 올까?", "will"],
      ["새 인연은 언제 오나요?", "will"],
      ["나 올해 이직해도 돼?", "plan"],
      ["둘째 낳아도 될까?", "plan"],
      ["2027년 나의 금전운과 이직운을 알려줘", "plan"],
    ];
    for (const [q, want] of cases) assert.equal(askKind(q), want, q);
  });

  it("무엇이 궁금한지 알 수 없는 글은 가려낸다. 이어 묻기의 '응'은 받는다", () => {
    for (const q of ["안녕", "ㅋㅋㅋ", "?", "테스트", "안녕하세요"]) assert.ok(isBlank(q, false), q);
    for (const q of ["돈", "이직", "나 언제 결혼해"]) assert.ok(!isBlank(q, false), q);
    assert.ok(!isBlank("응", true) && !isBlank("ㅇㅇ", true));
    assert.ok(isBlank("...", true));
  });
});

describe("제자 상담: 풀이 재료", () => {
  it("해가 바뀌는 순간 '볼 해'와 달이 바뀐다. 해는 숫자로만 적는다", () => {
    const dec = factsAt("2026-12-31T23:59", "나 이직해도 돼?");
    const jan = factsAt("2027-01-01T00:00", "나 이직해도 돼?");
    assert.match(lineOf(dec, "지금"), /2026년 12월 31일 목요일, 이 달은 0일 남음\. 손님이 말하는 올해는 2026년, 내년은 2027년, 작년은 2025년/);
    assert.match(lineOf(jan, "지금"), /2027년 1월 1일 금요일\. 손님이 말하는 올해는 2027년, 내년은 2028년, 작년은 2026년/);
    // 석 달도 안 남은 해보다 다음 해를 본다
    assert.match(lineOf(dec, "볼 해"), /^- 볼 해: 2027년 정미년/);
    assert.match(lineOf(jan, "볼 해"), /^- 볼 해: 2027년 정미년/);
    // 올해·내년이라고 콕 집으면 그해를 본다
    assert.match(lineOf(factsAt("2026-12-31T23:59", "내년에 이직해도 돼?"), "볼 해"), /2027년/);
    assert.match(lineOf(factsAt("2027-01-01T00:00", "내년에 이직해도 돼?"), "볼 해"), /2028년/);
    for (const t of [dec, jan]) for (const l of t.split("\n").slice(2)) assert.doesNotMatch(l, /올해|내년|작년/, l);
  });

  it("언제 물어도 지난 달은 말하지 않고, 지난 해와 앞으로 올 해가 겹치지 않는다", () => {
    for (const now of ["2026-12-31T23:59", "2027-01-01T00:00", "2027-06-30T12:00", "2027-07-01T12:00", "2027-11-28T12:00", "2028-02-29T12:00"]) {
      const today = seoulDate(at(now));
      const text = factsAt(now, "나 언제 이직하면 좋아?");
      for (const label of ["앞으로 잘 풀리는 달", "앞으로 조심할 달", "앞으로 물은 일이 생기기 쉬운 달"]) {
        const line = lineOf(text, label);
        let year = 0;
        for (const m of line.matchAll(/(?:(\d{4})년 )?(\d{1,2})월\(/g)) {
          if (m[1]) year = Number(m[1]);
          assert.ok(year * 12 + Number(m[2]) >= today.year * 12 + today.month, `${now} ${line}`);
          assert.ok(year * 12 + Number(m[2]) <= today.year * 12 + today.month + 12, `${now} ${line}`);
        }
        assert.ok(/월\(/.test(line) || line.includes("뚜렷한 달 없음"), `${now} ${line}`);
      }
      const years = (label: string) => [...lineOf(text, label).matchAll(/(\d{4})년 [가-힣]{2}년/g)].map((m) => Number(m[1]));
      assert.ok(years("지나온 해").every((y) => y < today.year), now);
      assert.ok(years("지금 해부터").every((y) => y >= today.year), now);
      assert.equal(years("지나온 해").length, 10, now);
    }
  });

  it("먼 앞날과 태어나기 전을 물어도 멈추지 않는다", () => {
    assert.match(lineOf(factsAt("2027-01-01T00:00", "2040년에 부자 될까?"), "볼 해"), /2040년 경신년\(마흔일곱 살\)/);
    assert.equal(lineOf(factsAt("2027-01-01T00:00", "1980년은 어땠어?"), "볼 해"), "");
    assert.match(lineOf(factsAt("2027-01-01T00:00", "작년에 왜 그렇게 힘들었어?"), "볼 해"), /2026년 병오년\(서른세 살\) 정재·편재, 힘들었던 해/);
    assert.match(lineOf(factsAt("2027-01-01T00:00", "2025년에 만난 사람이랑 다시 될까?"), "볼 해"), /2027년/);
    assert.deepEqual([14, 20, 21, 39, 40, 103].map(ageKo), ["열네 살", "스무 살", "스물한 살", "서른아홉 살", "마흔 살", "103살"]);
  });

  it("성별에 따라 사랑의 뜻풀이가 다르고, 이름이나 연락처는 들어가지 않는다", () => {
    const woman = factsAt("2027-01-01T00:00", "새 인연은 언제 와?");
    const man = factsAt("2027-01-01T00:00", "새 인연은 언제 와?", { ...BIRTH, gender: "M" });
    assert.match(woman, /정관 = 정식으로 만나는 남자/);
    assert.match(man, /정재 = 오래 갈 여자/);
    assert.doesNotMatch(woman + man, /undefined|NaN|\[object/);
  });
});

describe("제자 상담: 지시문", () => {
  const base = { age: 33, question: "나 이직해도 돼?", topics: topicsOf("나 이직해도 돼?"), history: [] };
  it("제자마다 자기 말투와 본보기만 받는다", () => {
    for (const id of DISCIPLE_IDS) {
      const p = askPrompt({ who: id, ...base });
      assert.match(p, new RegExp(`\\[맡은 사람\\] ${DISCIPLES[id].name}`));
      for (const other of DISCIPLE_IDS) if (other !== id) assert.ok(!p.includes(DISCIPLES[other].name), `${id}에 ${other}`);
      assert.ok(!SYSTEM.includes(DISCIPLES[id].name));
    }
  });

  it("만 19세 미만에게는 규칙과 본보기 어디에도 욕이 없다", () => {
    const swears = /존나|개뿔|개소리|개판|지랄|뻘짓|꼴값|처먹|처보|쪽팔|빡쳐|미친|염병|호구|욕쟁이|욕부터/;
    for (const question of ["나 이직해도 돼?", "걔한테 연락 올까?", "공부가 잘됐던 해는?"]) {
      for (const n of [0, 1]) {
        const history = Array.from({ length: n }, () => ({ question: "q", answer: "a" }));
        const p = (age: number) => askPrompt({ who: "hong", age, question, topics: [], history });
        assert.doesNotMatch(p(18), swears);
        assert.match(p(19), swears);
      }
    }
  });

  it("질문 꼴에 맞는 본보기를 주고, 이어 물으면 다른 본보기로 바꾼다", () => {
    const sample = (question: string, turns = 0) => /\[본보기\] (\d{4})년/.exec(askPrompt({ who: "daon", age: 30, question, topics: [], history: Array.from({ length: turns }, () => ({ question: "q", answer: "a" })) }))?.[1];
    assert.equal(sample("나 이직해도 돼?"), "2019");
    assert.equal(sample("걔한테 연락 올까?"), "2021");
    assert.equal(sample("금전운이 좋았던 해는?"), "2022");
    assert.equal(sample("그 이야기 들려 줘", 1), "2021");
    assert.equal(sample("금전운이 좋았던 해는?", 1), "2022");
  });
});

describe("제자 대화창: 받은 글과 입력칸", () => {
  it("한 줄이 말풍선 하나다. 끝 표시와 구분선은 조각만 와도 보이지 않는다", () => {
    const whole = `첫 말\n\n 둘째 말 \n셋째 말\n---\n1. 그 얘기 들려 줘\n- 8월엔 뭐 해?\n2027년엔 어때?`;
    assert.deepEqual(readAnswer(whole), { bubbles: ["첫 말", "둘째 말", "셋째 말"], next: ["그 얘기 들려 줘", "8월엔 뭐 해?", "2027년엔 어때?"], failed: false, free: false, ended: true });
    // 어디서 끊겨 들어와도 화면에 나온 말풍선은 다 받은 답의 앞부분이다
    for (const text of [whole, `첫 말\n둘째 말${ASK_ERROR_MARK}`, `첫 말\n둘째 말${ASK_FREE_MARK}`]) {
      const all = readAnswer(text).bubbles;
      for (let i = 1; i <= text.length; i++) {
        const { bubbles } = readAnswer(text.slice(0, i));
        assert.ok(bubbles.every((b, n) => (n < bubbles.length - 1 ? b === all[n] : all[n].startsWith(b))), JSON.stringify(text.slice(0, i)));
      }
    }
  });

  it("끝까지 받았는지, 복주머니를 돌려줬는지 가려낸다", () => {
    const flags = (raw: string) => {
      const { failed, free, ended } = readAnswer(raw);
      return [failed, free, ended];
    };
    assert.deepEqual(flags("첫 말\n둘째"), [false, false, false]);
    assert.deepEqual(flags(`첫 말${ASK_ERROR_MARK}`), [true, false, true]);
    assert.deepEqual(flags(ASK_ERROR_MARK), [true, false, true]);
    assert.deepEqual(flags(`첫 말${ASK_FREE_MARK}`), [false, true, true]);
    assert.deepEqual(readAnswer(ASK_ERROR_MARK).bubbles, []);
  });

  it("고정 문장: 제자마다 첫 말 셋과 되묻는 말이 있고, 홍련도 욕은 쓰지 않는다", () => {
    for (const id of DISCIPLE_IDS) {
      const { hello, quote } = DISCIPLES[id];
      for (const line of [hello.first, hello.ask, hello.again, quote, ASK_BLANK[id]]) assert.doesNotMatch(line, /존나|개뿔|지랄|미친|병신|씨발|새끼/, line);
      assert.equal(new Set(Object.values(hello)).size, 3);
    }
  });

  it("가입 전에 적은 생일과 질문은 창 저장소에만 두고, 하나씩 고치거나 지운다", () => {
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
    assert.deepEqual(readKept(store), { birth: null, question: null });
    keep({ birth: BIRTH }, store);
    keep({ question: { who: "daon", text: "돈은 언제 모여?" } }, store);
    assert.deepEqual(readKept(store), { birth: BIRTH, question: { who: "daon", text: "돈은 언제 모여?" } });
    keep({ birth: null }, store);
    assert.deepEqual(readKept(store), { birth: null, question: { who: "daon", text: "돈은 언제 모여?" } });
    dropKept(store);
    assert.equal(box.size, 0);
    box.set("saju-web:ask", "{깨진 글");
    assert.deepEqual(readKept(store), { birth: null, question: null });
    // 저장소를 못 쓰는 브라우저에서도 멈추지 않는다
    const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); }, removeItem: () => { throw new Error("denied"); } };
    keep({ birth: BIRTH }, broken);
    dropKept(broken);
    assert.deepEqual(readKept(broken), { birth: null, question: null });
  });

  it("생일 입력칸: 빠진 칸과 양력에 없는 날을 알려 주고, 고칠 때는 지금 값에서 시작한다", () => {
    const full = draftOf(BIRTH);
    const problem = (p: Partial<typeof full>) => {
      const r = readDraft({ ...full, ...p });
      return "problem" in r ? r.problem : r.birth;
    };
    assert.deepEqual(problem({}), BIRTH);
    assert.match(String(problem({ year: null })), /모두 골라/);
    assert.match(String(problem({ month: 2, day: 30 })), /2월에는 30일이 없어/);
    assert.match(String(problem({ hour: null })), /시간/);
    assert.match(String(problem({ gender: null })), /여자인지 남자인지/);
    assert.deepEqual(problem({ timeUnknown: true }), { ...BIRTH, hour: null, minute: null });
    // 음력 2월 30일은 있을 수 있다. 양력으로 바꾸면 윤달은 뜻이 없다
    assert.deepEqual(problem({ calendar: "lunar", month: 2, day: 30, isLeapMonth: true }), { ...BIRTH, calendar: "lunar", month: 2, day: 30, isLeapMonth: true });
    assert.deepEqual(problem({ isLeapMonth: true }), BIRTH);
    assert.equal(draftOf({ ...BIRTH, hour: null, minute: null }).timeUnknown, true);
    assert.match(String((readDraft(draftOf(null)) as { problem: string }).problem), /모두 골라/);
    assert.equal(birthText(BIRTH), "1993년 5월 12일(양력) 14:20 · 여자");
    assert.equal(birthText({ ...BIRTH, gender: "M", calendar: "lunar", isLeapMonth: true, hour: null, minute: null }), "1993년 5월 12일(음력 윤달) 시간 모름 · 남자");
  });
});

/** 말풍선 열 개짜리 답 */
const GOOD = `${Array.from({ length: 10 }, (_, i) => `${i + 1}번째 말풍선이고 답 하나가 충분히 길어 보이게 서른 자쯤 적어 둔 줄`).join("\n")}\n---\n그 얘기 들려 줘\n8월엔 뭐 해?\n돈은 언제 모여?`;

describe("제자에게 묻기", () => {
  let mem: MemoryRedis;
  const ENV = ["PAYLOAD_ENCRYPTION_KEY", "DISCIPLE_CHAT", "MOCK_AI", "VERCEL_ENV", "ANTHROPIC_API_KEY"] as const;
  const saved: Record<string, string | undefined> = {};
  const realStream = askDeps.stream;
  const [log, error] = [console.log, console.error];
  let logs: string[] = [];
  let calls: ChatStreamArgs[] = [];
  /** AI 흉내: 글을 조각으로 흘린다 */
  const says = (text: string, stopReason = "end_turn"): typeof askDeps.stream => async (a) => {
    calls.push(a);
    for (const c of text.match(/[\s\S]{1,40}/g) ?? []) a.onText(c);
    return { text, usd: 0.02, ms: 10, stopReason };
  };

  beforeEach(() => {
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
    setRedisForTest(null);
    askDeps.stream = realStream;
    console.log = log;
    console.error = error;
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  /** 로그인하고 복주머니 n개를 가진 손님 */
  async function guest(n: number, number = "1"): Promise<{ b: Browser; id: string }> {
    const b = new Browser();
    const { userId } = await b.login(number);
    if (n) await addPouch(userId, { at: new Date().toISOString(), kind: "gift", n });
    return { b, id: userId };
  }
  const ask = (b: Browser, body: Record<string, unknown>) => askPOST(b.request("/api/ask", { body: { who: "hong", question: "나 이직해도 돼?", birth: BIRTH, ...body } }));
  const reasonOf = async (res: Response) => [res.status, ((await res.json()) as { reason?: string }).reason];
  const talkOf = async (b: Browser, who: DiscipleId = "hong", query = "") => (await (await talkGET(b.request(`/api/ask/talk?who=${who}${query}`))).json()) as TalkInfo;

  it("복주머니 하나를 쓰고 답을 흘려보낸 뒤 그 제자의 대화에만 암호화해 남긴다", async () => {
    const { b, id } = await guest(2);
    const res = await ask(b, {});
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type")!, /text\/plain/);
    assert.equal(res.headers.get("x-pouch-left"), "1");
    assert.equal(await res.text(), GOOD);
    assert.equal(await pouchBalance(id), 1);
    assert.deepEqual(birthOf((await getMember(id))!), BIRTH);
    const talk = await talkOf(b);
    assert.equal(talk.state, "none");
    assert.deepEqual(talk.talks.map((t) => [t.question, t.answer.split("\n").length, t.next]), [["나 이직해도 돼?", 10, ["그 얘기 들려 줘", "8월엔 뭐 해?", "돈은 언제 모여?"]]]);
    assert.ok(!("paid" in talk.talks[0]) && !("birth" in talk.talks[0]));
    assert.deepEqual((await talkOf(b, "daon")).talks, []);
    // 저장소와 로그에 질문·답·생일이 그대로 남지 않는다
    const raw = JSON.stringify(await mem.lrange(talkKey(id, "hong"), 0, -1));
    assert.ok(!raw.includes("이직") && !raw.includes("말풍선"));
    assert.ok(!logs.join("\n").match(/이직|말풍선|1993/), logs.join("\n"));
    assert.equal(await mem.get(memberLock(id)), null, "잠금이 풀린다");
  });

  it("정해 둔 모델과 설정으로 부르고, 캐시는 공통 지시문에만 둔다", async () => {
    const { b } = await guest(1);
    await (await ask(b, {})).text();
    const [a] = calls;
    assert.deepEqual([a.model, a.maxTokens, a.think, a.effort, a.cache], ["claude-sonnet-5-5", 8000, true, "low", "system"]);
    assert.equal(a.system, SYSTEM);
    assert.ok(a.signal);
  });

  it("제자는 자기와 나눈 말만 안다. 이어 물으면 그 제자의 앞 대화만 넣는다", async () => {
    const { b } = await guest(3);
    askDeps.stream = says(GOOD.replaceAll("말풍선", "홍련만 아는 말"));
    await (await ask(b, {})).text();
    askDeps.stream = says(GOOD);
    await (await ask(b, { who: "daon", question: "걔한테 연락 올까?" })).text();
    await (await ask(b, { question: "그 얘기 들려 줘" })).text();
    assert.ok(!calls[1].user.includes("홍련만 아는 말") && !calls[1].user.includes("앞서 나눈 말"));
    assert.ok(calls[2].user.includes("홍련만 아는 말") && calls[2].user.includes("손님: 나 이직해도 돼?") && !calls[2].user.includes("걔한테 연락"));
  });

  it("생일을 고치면 저장하고, 그전 대화는 이어 묻기에 넣지 않는다", async () => {
    const { b, id } = await guest(3);
    await (await ask(b, {})).text();
    const other = { ...BIRTH, year: 1990 };
    assert.deepEqual(await (await birthPOST(b.request("/api/member/birth", { body: { birth: other } }))).json(), { ok: true });
    await (await ask(b, { birth: undefined, question: "돈은 언제 모여?" })).text();
    assert.equal(birthOf((await getMember(id))!)?.year, 1990);
    assert.match(calls[1].context, /서른여섯 살|서른일곱 살/);
    assert.ok(!calls[1].user.includes("앞서 나눈 말"));
    assert.equal((await talkOf(b)).talks.length, 2, "지난 대화는 그대로 보인다");
  });

  it("생일은 가입한 뒤에만 받고, 없는 날짜와 만 14세 미만은 받지 않는다", async () => {
    const { b, id } = await guest(0);
    const check = async (who: Browser, birth: unknown) => reasonOf(await birthPOST(who.request("/api/member/birth", { body: { birth } })));
    assert.deepEqual(await check(new Browser(), BIRTH), [401, "login"]);
    assert.deepEqual(await check(b, { ...BIRTH, month: 2, day: 30 }), [400, "invalid"]);
    assert.deepEqual(await check(b, { ...BIRTH, calendar: "lunar", month: 1, day: 31 }), [400, "invalid"]);
    assert.deepEqual(await check(b, { ...BIRTH, year: new Date().getFullYear() - 10 }), [400, "age"]);
    assert.equal(birthOf((await getMember(id))!), null);
    assert.deepEqual(await check(b, BIRTH), [200, undefined]);
    assert.deepEqual(birthOf((await getMember(id))!), BIRTH);
  });

  it("로그인·생일·복주머니가 없으면 AI를 부르지 않고 까닭을 알려 준다", async () => {
    assert.deepEqual(await reasonOf(await ask(new Browser(), {})), [401, "login"]);
    const { b, id } = await guest(0);
    assert.deepEqual(await reasonOf(await ask(b, { birth: undefined })), [400, "birth"]);
    assert.deepEqual(await reasonOf(await ask(b, { birth: { ...BIRTH, day: 40 } })), [400, "birth"]);
    assert.deepEqual(await reasonOf(await ask(b, {})), [402, "pouch"]);
    assert.deepEqual(await reasonOf(await ask(b, { question: "안녕" })), [400, "blank"]);
    assert.deepEqual(await reasonOf(await ask(b, { who: "evil" })), [400, "invalid"]);
    assert.equal(calls.length, 0);
    assert.equal(await pouchBalance(id), 0);
    assert.deepEqual((await pouchLog(id)).length, 0);
    assert.equal(await mem.get(memberLock(id)), null);
  });

  it("스스로를 해치려는 말에는 가입하지 않았어도 상담 전화를 알리고 복주머니를 쓰지 않는다", async () => {
    const { b, id } = await guest(1);
    for (const who of [b, new Browser()]) {
      const res = await ask(who, { question: "그냥 죽고 싶어" });
      assert.deepEqual(await res.json(), { ok: true, kind: "crisis", text: ASK_CRISIS });
    }
    assert.match(ASK_CRISIS, /109/);
    assert.equal(calls.length, 0);
    assert.equal(await pouchBalance(id), 1);
  });

  it("AI가 뜻을 알아채고 상담 전화를 안내하면 복주머니를 돌려준다", async () => {
    const { b, id } = await guest(1);
    askDeps.stream = says("많이 지치셨군요. 지금 바로 자살예방상담전화 109에 전화해 주세요.");
    assert.ok((await (await ask(b, { question: "이제 다 끝내고 싶어" })).text()).endsWith(ASK_FREE_MARK));
    assert.equal(await pouchBalance(id), 1);
    assert.equal((await talkOf(b)).talks.length, 0);
  });

  it("답을 못 만들면 복주머니를 바로 돌려준다. 아무 글도 안 나갔을 때만 한 번 더 부른다", async () => {
    const { b, id } = await guest(1);
    let n = 0;
    askDeps.stream = async () => {
      n++;
      throw new Error("anthropic 529");
    };
    assert.equal(await (await ask(b, {})).text(), ASK_ERROR_MARK);
    assert.equal(n, 2);
    // 글이 나가기 시작한 뒤 끊기면 다시 부르지 않는다
    askDeps.stream = async (a) => {
      n++;
      a.onText("결론부터 말하면");
      throw new Error("anthropic stream error");
    };
    assert.equal(await (await ask(b, {})).text(), `결론부터 말하면${ASK_ERROR_MARK}`);
    assert.equal(n, 3);
    // 첫 번째가 실패해도 두 번째가 되면 그대로 답한다
    let first = true;
    askDeps.stream = async (a) => {
      if (first) {
        first = false;
        throw new Error("anthropic 500");
      }
      return says(GOOD)(a);
    };
    assert.equal(await (await ask(b, {})).text(), GOOD);
    assert.equal(await pouchBalance(id), 0);
    assert.deepEqual((await pouchLog(id)).map((l) => l.kind), ["gift", "use", "back", "use", "back", "use"]);
  });

  it("거절·잘린 답·너무 짧은 답도 실패로 보고 돌려준다", async () => {
    const { b, id } = await guest(1);
    for (const [text, stop] of [["", "refusal"], [GOOD, "max_tokens"], ["그건 답할 수 없어", "end_turn"]] as const) {
      askDeps.stream = says(text, stop);
      assert.ok((await (await ask(b, {})).text()).endsWith(ASK_ERROR_MARK), stop);
      assert.equal(await pouchBalance(id), 1, stop);
    }
    assert.equal((await talkOf(b)).talks.length, 0);
  });

  it("손님이 중간에 나가도 끝까지 받아 저장한다", async () => {
    const { b, id } = await guest(1);
    let finish = () => {};
    const wait = new Promise<void>((ok) => (finish = ok));
    askDeps.stream = async (a) => {
      a.onText("결론부터");
      await wait;
      return says(GOOD)(a);
    };
    const res = await ask(b, {});
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    assert.equal((await talkOf(b)).state, "pending");
    finish();
    for (let i = 0; i < 50 && (await talkOf(b)).talks.length === 0; i++) await new Promise((ok) => setTimeout(ok, 5));
    const done = await talkOf(b);
    assert.deepEqual([done.state, done.talks.length], ["none", 1]);
    assert.equal(await pouchBalance(id), 0);
  });

  it("한 번에 한 질문만 받는다. 답하는 동안에는 탈퇴도 생일 고치기도 기다린다", async () => {
    const { b, id } = await guest(2);
    const release = (await takeLock(memberLock(id), 60))!;
    assert.deepEqual(await reasonOf(await ask(b, {})), [409, "busy"]);
    assert.deepEqual(await reasonOf(await deletePOST(b.request("/api/member/delete", { body: {} }))), [409, "busy"]);
    assert.deepEqual(await reasonOf(await birthPOST(b.request("/api/member/birth", { body: { birth: BIRTH } }))), [409, "wait"]);
    await release();
    assert.equal(await pouchBalance(id), 2);
  });

  it("서버가 끊겨 답도 못 주고 못 돌려준 복주머니는 다음에 들어올 때 돌려준다", async () => {
    const { b, id } = await guest(1);
    await takePouch(id, "hong");
    assert.equal(await pouchBalance(id), 0);
    assert.equal((await talkOf(b)).state, "returned");
    assert.equal(await pouchBalance(id), 1);
    assert.equal((await talkOf(b)).state, "none");
    // 바로 다시 물어도 먼저 돌려준 뒤 새로 쓴다
    await takePouch(id, "daon");
    await (await ask(b, {})).text();
    assert.equal(await pouchBalance(id), 0);
    assert.deepEqual((await pouchLog(id)).map((l) => [l.kind, l.who]).slice(-3), [["use", "daon"], ["back", "daon"], ["use", "hong"]]);
  });

  it("제자마다 최근 100개만 남기고, 처음에는 열 개만 보여 준다", async () => {
    const { b, id } = await guest(0);
    for (let i = 0; i < TALK_KEEP + 3; i++) await saveTalk(id, "baek", { at: new Date().toISOString(), question: `q${i}`, answer: "a", next: [], paid: String(i), birth: "x" });
    assert.equal((await recentTalk(id, "baek")).length, TALK_KEEP);
    const first = await talkOf(b, "baek");
    assert.deepEqual([first.talks.length, first.more, first.talks.at(-1)?.question], [10, true, "q102"]);
    const all = await talkOf(b, "baek", "&all=1");
    assert.deepEqual([all.talks.length, all.more, all.talks[0].question], [100, false, "q3"]);
    assert.equal((await talkGET(new Browser().request("/api/ask/talk?who=baek"))).status, 401);
  });

  it("꺼 두면 새 질문은 받지 않고 지난 대화는 보여 준다", async () => {
    const { b, id } = await guest(1);
    await (await ask(b, {})).text();
    process.env.DISCIPLE_CHAT = "0";
    assert.deepEqual(await reasonOf(await ask(b, {})), [503, "off"]);
    assert.equal((await talkOf(b)).talks.length, 1);
    assert.equal(await pouchBalance(id), 0);
  });

  it("MOCK_AI=1이면 AI를 부르지 않고 같은 모양의 가짜 답을 준다", async () => {
    process.env.MOCK_AI = "1";
    const { b } = await guest(1);
    const text = await (await ask(b, {})).text();
    assert.match(text, /^\[MOCK\]/);
    assert.equal(calls.length, 0);
    const [t] = (await talkOf(b)).talks;
    assert.deepEqual([t.answer.split("\n").length, t.next.length], [10, 3]);
  });
});
