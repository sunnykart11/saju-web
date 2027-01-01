import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { checkQuestion, isCrisis } from "../src/lib/chat/topics.ts";
import { CHAT_HOLD, CHAT_LIMIT, CHAT_PREVIEW_CTA, chatAskOnly, chatMemberAsk, chatOffTopic, chatOpening, CHAT_CRISIS, CHAT_UNAVAILABLE } from "../src/lib/chat/lines.ts";
import { CHAT_SYSTEM, cleanExamples, splitChatOutput, turnInstruction } from "../src/lib/chat/prompt.ts";
import { CHAT_CALLS_PER_IP_PER_DAY, addSpend, budgetLeft, chatSpendKey, takeChatCall } from "../src/lib/chat/limits.ts";
import { DEFAULT_BIRTH_VALUES, type BirthFormValues } from "../src/lib/birth.ts";
import { markChatUsed } from "../src/lib/chat/device.ts";
import { saveChatSnapshot } from "../src/lib/chat/snapshot.ts";
import { rememberPerson } from "../src/lib/people.ts";
import { setRedisForTest } from "../src/lib/store.ts";
import { POST } from "../src/app/api/chat/route.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const birth = { name: "희수", gender: "F", calendar: "solar", year: 1995, month: 3, day: 7, hour: 9, minute: 0, concern: "사랑", question: null, maritalStatus: "unknown" };
const req = (body: unknown, ip = "1.1.1.1") => new Request("http://x/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) });

beforeEach(() => setRedisForTest(new MemoryRedis() as never));
afterEach(() => {
  setRedisForTest(null);
  delete process.env.FREE_CHAT;
  delete process.env.FREE_CHAT_DAILY_USD;
});

describe("무료 대화: 질문 거르기(AI 없이)", () => {
  it("고른 분야 낱말이 있으면 통과, 다른 분야 낱말만 있으면 막는다, 애매하면 통과", () => {
    assert.equal(checkQuestion("사랑", "지금 만나는 사람이랑 잘될까?"), "ok");
    assert.equal(checkQuestion("사랑", "이직하기 좋은 때는 언제야?"), "off_topic");
    assert.equal(checkQuestion("돈", "주식 투자는 언제 시작할까"), "ok");
    assert.equal(checkQuestion("돈", "내 사주 어때?"), "ok");
    assert.equal(checkQuestion("일", "무슨 일이 생길까?"), "ok", "'일'은 한 글자 낱말로 막지 않는다");
    assert.equal(checkQuestion("건강", "요즘 너무 지쳐서 죽고 싶어"), "crisis");
  });

  it("상담 전화를 알릴 말: 붙여 써도 알아보고, 투자·이사·이혼 고민은 걸리지 않는다", () => {
    const yes = ["죽고싶어", "그냥 죽고 싶다", "살기싫어", "회사 때문에 살기 싫다", "이런 세상에서 살기 싫어", "사라지고싶어", "살고싶지 않아", "더는 살고 싶지 않아", "그만살고싶다", "이제 그만 살래", "죽는게나을까", "죽어버릴까", "나 그냥 죽을까", "뛰어 내리고 싶어", "손목 그었어", "자살 생각만 나", "또 자해를 했어", "목숨을 끊고 싶어", "어제 유서를 썼는데", "왜 살아야 하는지 모르겠어", "살 이유가 없어", "남편 때문에 죽고 싶어"];
    const no = ["주식 투자해도 될까?", "코인에 투자해야 할까?", "혼자해도 될까?", "먼저 문자해도 돼?", "헤어지자해서 헤어졌는데 다시 올까?", "목숨 걸고 준비한 시험 붙을까?", "유서 깊은 집안이랑 결혼해도 돼?", "평생 혼자살까?", "월세 그만 살고 내 집 사고 싶어", "남편이랑 살기 싫은데 이혼해도 돼?", "남편하고 살기 싫어", "시댁이랑 같이 살기 싫은데 분가해도 돼?", "이 동네 살기 싫은데 이사할까?", "한국에서 살기 싫은데 이민 가도 돼?", "혼자 살기 싫은데 결혼할 수 있을까?", "배고파 죽겠어", "일이 많아 죽겠다 이직할까?", "손목 그만 써도 될까?", "부모님이 암인데 죽을까 봐 무서워", "이 집에 살 이유가 없는데 이사할까?"];
    for (const q of yes) assert.ok(isCrisis(q), q);
    for (const q of no) assert.ok(!isCrisis(q), q);
    assert.equal(checkQuestion("돈", "주식 투자해도 될까?"), "ok");
  });
});

describe("무료 대화: 고정 문장(이름은 코드만 넣는다)", () => {
  it("첫 말·두 번째 질문 뒤 한마디·다른 분야", () => {
    assert.equal(chatOpening("희수", "사랑"), "희수야, 특별히 첫 질문은 복비 없이 무료로 봐 줄게. 연애 쪽에서 가장 고민되는 게 뭐야?");
    assert.match(CHAT_HOLD, /전체 풀이에 바로 적어 줄게/);
    // 버튼에는 가격을 적지 않고, 무료인 것은 미리보기까지임을 앞말에서 밝힌다(2026-12-31)
    assert.match(CHAT_HOLD, /여기까지는 무료야/);
    assert.equal(CHAT_PREVIEW_CTA, "내 풀이 먼저 보기 · 무료");
    assert.match(chatOffTopic("사랑"), /^아까 고른 연애 얘기만 물어봐 줘\./);
    // 답을 주지 못해도 적은 질문은 리포트가 답한다고 알린다(2026-12-31)
    for (const t of [CHAT_UNAVAILABLE, CHAT_LIMIT]) assert.match(t, /네 질문은 적어 뒀으니까 전체 풀이 맨 앞에서 답해 줄게\. .+ 여기까지는 무료야\.$/);
  });

  it("지시문(1턴)에 이름이 없고 때(몇 월·횟수)를 아끼며, 출력은 '---'로 답과 꼬리를 나눈다", () => {
    assert.ok(!CHAT_SYSTEM.includes("희수"));
    // 1턴 대원칙(2026-12-25): 400~500자, 일상 장면 묘사, 끝은 되묻는 질문 하나, 몇 월·횟수는 말하지 않음, 건강만 아껴 말함
    assert.match(CHAT_SYSTEM, /400~500자/);
    assert.match(CHAT_SYSTEM, /일상 장면/);
    assert.match(CHAT_SYSTEM, /되묻는 질문 하나/);
    assert.match(CHAT_SYSTEM, /몇 월·계절·분기·상반기\/하반기·날짜·횟수를 말하지 않는다/);
    assert.match(CHAT_SYSTEM, /건강 분야만은 병명·증상·시기를 짚지 않고/);
    const t1 = turnInstruction({ concern: "사랑", question: "잘될까?", mainYear: 2027 });
    assert.match(t1, /\n---\n/);
    assert.match(t1, /'내년·올해' 대신 '2027년'으로/);
    assert.deepEqual(splitChatOutput("답이야.\n---\n질문1\n질문2\n질문3"), { answer: "답이야.", tail: ["질문1", "질문2", "질문3"] });
    assert.deepEqual(splitChatOutput("아직 쓰는 중"), { answer: "아직 쓰는 중", tail: [] });
    // 숫자로 시작하는 예시(2027년·3월)는 숫자를 지우지 않는다(지우던 문제), 목록 번호·기호만 지운다
    assert.deepEqual(cleanExamples(["2027년 몇 월에 와?", "1. 3월에 고백해도 돼?", "- 어디서 만나?"]), ["2027년 몇 월에 와?", "3월에 고백해도 돼?", "어디서 만나?"]);
    assert.deepEqual(cleanExamples(["1) 12월엔 어때?"]), ["12월엔 어때?"]);
  });
});

describe("무료 대화: 한도·비용 상한·API", () => {
  it("같은 IP 하루 6회, 하루 비용 상한", async () => {
    for (let i = 0; i < CHAT_CALLS_PER_IP_PER_DAY; i++) assert.equal(await takeChatCall("9.9.9.9"), true);
    assert.equal(await takeChatCall("9.9.9.9"), false);
    process.env.FREE_CHAT_DAILY_USD = "0.05";
    assert.equal(await budgetLeft(), true);
    await addSpend(0.06);
    assert.equal(await budgetLeft(), false);
    assert.match(chatSpendKey(new Date("2026-12-21T00:00:00Z")), /^chat:spend:2026-12-21$/);
  });

  it("API: AI를 부르기 전에 끝나는 경우(위기·다른 분야·끔·한도)는 고정 문장 JSON", async () => {
    const base = { turn: 1, concern: "사랑", birth };
    const j = async (r: Response) => (await r.json()) as { kind: string; text: string };
    assert.deepEqual(await j(await POST(req({ ...base, question: "죽고 싶어" }))), { kind: "crisis", text: CHAT_CRISIS });
    assert.equal((await j(await POST(req({ ...base, question: "이직해도 될까?" })))).kind, "off_topic");
    process.env.FREE_CHAT = "0";
    assert.deepEqual(await j(await POST(req({ ...base, question: "그 사람이랑 잘될까?" }))), { kind: "off", text: CHAT_UNAVAILABLE });
    delete process.env.FREE_CHAT;
    process.env.FREE_CHAT_DAILY_USD = "0.01";
    await addSpend(0.02);
    assert.equal((await j(await POST(req({ ...base, question: "그 사람이랑 잘될까?" })))).kind, "off");
    assert.equal((await POST(req({ ...base, question: "" }))).status, 400);
    // 1턴 전환(2026-12-25): 배포 전 화면이 보내는 2턴 요청은 고정 문장으로 부드럽게 끝낸다
    assert.equal((await j(await POST(req({ ...base, turn: 2, question: "언제?" })))).kind, "off");
  });
});

describe("무료 대화: MOCK_AI=1이면 AI를 부르지 않는다", () => {
  it("같은 형식(답 → --- → 꼬리)의 가짜 답", async () => {
    process.env.MOCK_AI = "1";
    try {
      const r = await POST(req({ turn: 1, concern: "사랑", birth, question: "그 사람이랑 잘될까?" }, "2.2.2.2"));
      const t = await r.text();
      assert.equal(splitChatOutput(t).tail.length, 3);
      assert.match(splitChatOutput(t).answer, /^\[MOCK\]/);
    } finally {
      delete process.env.MOCK_AI;
    }
  });
});

describe("무료 대화: 기기당 하루 1번", () => {
  it("서울 날짜로 오늘 했는지 적고 읽는다(다음 날은 다시 된다)", async () => {
    const { chatUsedToday, markChatUsed, CHAT_DEVICE_KEY } = await import("../src/lib/chat/device.ts");
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const day1 = new Date("2026-12-21T14:00:00Z"); // 서울 12-21 23:00
    assert.equal(chatUsedToday(store, day1), false);
    markChatUsed(store, day1);
    assert.equal(mem.get(CHAT_DEVICE_KEY), "2026-12-21");
    assert.equal(chatUsedToday(store, day1), true);
    assert.equal(chatUsedToday(store, new Date("2026-12-21T15:30:00Z")), false, "서울 자정이 지나면 다시 된다");
    assert.equal(chatUsedToday(null), false);
  });

  it("IP 한도는 넉넉하게(1턴 전환 뒤 대화 10번 = 10회)", () => {
    assert.equal(CHAT_CALLS_PER_IP_PER_DAY, 10);
  });
});

describe("무료 대화: 오늘 이미 쓴 기기는 답 없이 질문만 받는다(2026-12-31)", () => {
  /** 화면을 처음 그린 모양. 어제나 오늘 이 기기에서 한 일은 브라우저 저장소에 있다 */
  async function firstLook(prepare: (store: Pick<Storage, "getItem" | "setItem" | "removeItem">) => void): Promise<string> {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { FreeChat } = await import("../src/components/FreeChat.tsx");
    const { getProduct } = await import("../src/config/products.ts");
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    prepare(store);
    const g = globalThis as Record<string, unknown>;
    const env = process.env.NODE_ENV;
    g.window = { localStorage: store };
    Object.assign(process.env, { NODE_ENV: "production" });
    try {
      return renderToStaticMarkup(createElement(FreeChat, { name: MOM.name, concern: MOM.concern, product: getProduct("lifetime")!, productTitle: "평생 사주", birth: {}, accent: "#C9A35B", values: MOM, onFinish: () => undefined }));
    } finally {
      delete g.window;
      if (env === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
      else Object.assign(process.env, { NODE_ENV: env });
    }
  }
  const MOM: BirthFormValues = { ...DEFAULT_BIRTH_VALUES, name: "엄마", gender: "F", year: 1966, month: 2, day: 3, concern: "건강", agreeAge: true, agreePrivacy: true };

  it("첫 말에서 오늘은 답하지 않고 전체 풀이에서 답한다고 먼저 알린다", () => {
    assert.equal(chatAskOnly("희수", "사랑"), "희수야, 무료 상담은 하루에 한 번이라 오늘은 바로 답해 줄 수가 없어. 대신 연애 쪽에서 가장 궁금한 걸 적어 줘. 네 전체 풀이 맨 앞에서 답해 줄게.");
  });

  it("회원이 사주 목록에서 고른 사람: 무료 답 없이 질문만 받고(건너뛸 수 있다), 뒤로 가면 정보를 다시 묻지 않고 첫 화면이다", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { IntakeSteps } = await import("../src/components/IntakeSteps.tsx");
    const { getCharacter } = await import("../src/config/characters.ts");
    const { getProduct } = await import("../src/config/products.ts");
    const html = renderToStaticMarkup(createElement(IntakeSteps, { product: getProduct("lifetime")!, character: getCharacter("hyean")!, productTitle: "평생 사주", initial: MOM, startStep: "question", member: true, onSubmit: () => {}, onBack: () => {} }));
    assert.match(html, /건너뛰고 내 사주 보기/);
    assert.match(html, /<a[^>]*href="\/ask"[^>]*>←<\/a>/);
    assert.equal(chatMemberAsk("엄마", "건강"), "엄마야, 사주는 잘 받아 뒀어. 건강 쪽에서 가장 궁금한 걸 하나 적어 줘. 네 전체 풀이 맨 앞에서 답해 줄게.");
    const fs = await import("node:fs");
    assert.match(fs.readFileSync("src/components/IntakeSteps.tsx", "utf8"), /<FreeChat[\s\S]*?member=\{member\}/);
    assert.match(fs.readFileSync("src/components/FreeChat.tsx", "utf8"), /const \[askOnly\] = useState\(\(\) => member \|\| /, "회원이면 오늘 쓴 기기와 같이 질문만 받는다");
  });

  it("새로 등록한 사람도 질문을 적을 수 있고(입력 전에는 건너뛸 수 있다), AI를 부르지 않으며 단계 집계에 넣지 않는다", async () => {
    const html = await firstLook((store) => markChatUsed(store));
    assert.match(html, /건너뛰고 내 사주 보기/);
    assert.ok(!html.includes('data-testid="chat-cta"'), "질문을 받기 전에는 결제 직전 화면으로 보내지 않는다");
    const fs = await import("node:fs");
    const chat = fs.readFileSync("src/components/FreeChat.tsx", "utf8");
    assert.match(chat, /saved\?\.phase \?\? \(askOnly \? "ask2" : "ask1"\)/, "첫 질문부터 받아 두기만 한다");
    assert.match(chat, /if \(!askOnly\) trackChatStep\("chat_turn2"\);/);
  });

  it("받아 둔 질문은 사주 목록에 적어 두고, 다시 오면 그 질문과 버튼이 바로 보인다. 먼저 무료 답을 받은 사람의 대화는 그대로다", async () => {
    const html = await firstLook((store) => {
      markChatUsed(store);
      saveChatSnapshot(store, { ...MOM, name: "희수", year: 1995, concern: "사랑" }, { msgs: [{ id: 1, from: "ai", text: "먼저 받은 답" }], phase: "ask2", examples: [], first: { question: "잘될까?", answer: "먼저 받은 답" }, question2: null });
      rememberPerson(store, MOM, null, "무릎이 언제쯤 나을까?");
    });
    const text = html.replace(/<[^>]+>/g, "");
    for (const t of [chatAskOnly("엄마", "건강"), "무릎이 언제쯤 나을까?", CHAT_HOLD, CHAT_PREVIEW_CTA]) assert.ok(text.replace(/\s/g, "").includes(t.replace(/\s/g, "")), t);
    assert.ok(!text.includes("건너뛰고") && !text.includes("먼저 받은 답"));
    const fs = await import("node:fs");
    const chat = fs.readFileSync("src/components/FreeChat.tsx", "utf8");
    assert.match(chat, /rememberPerson\(browserStore\(\), values, null, q\);/);
    assert.match(chat, /if \(askOnly \|\| msgs\.length < 2/, "질문만 받은 장면은 저장하지 않는다");
  });

  it("어제 쓴 기기나 오늘 대화를 저장해 둔 사람은 지금까지와 같다", async () => {
    const yesterday = await firstLook((store) => {
      markChatUsed(store, new Date(Date.now() - 86_400_000));
      rememberPerson(store, MOM, null, "무릎이 언제쯤 나을까?");
    });
    assert.ok(!yesterday.includes("무릎이"), "오늘은 새로 무료로 물을 수 있다");
    const kept = await firstLook((store) => {
      markChatUsed(store);
      saveChatSnapshot(store, MOM, { msgs: [{ id: 1, from: "ai", text: "첫말이야" }, { id: 2, from: "me", text: "나을까?" }, { id: 3, from: "ai", text: "받은답이야" }], phase: "ask2", examples: ["a", "b", "c"], first: { question: "나을까?", answer: "받은답이야" }, question2: null });
    });
    assert.ok(kept.includes("받은답이야") && kept.includes("<textarea"));
  });
});

describe("무료 대화: 호출 설정", () => {
  it("생각을 끄고(between_tools) 명식 표는 캐시 지점, 이름은 보내지 않는다", async () => {
    const { streamChat } = await import("../src/lib/chat/client.ts");
    let sent: Record<string, unknown> = {};
    const sse = ['event: message_start\ndata: {"type":"message_start","message":{"model":"claude-sonnet-5-5","usage":{"input_tokens":10}}}', 'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"답\\n---\\n일, 돈"}}', 'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":5}}'].join("\n\n") + "\n\n";
    const fetchImpl = (async (_u: string, init: { body: string }) => {
      sent = JSON.parse(init.body);
      return new Response(sse, { status: 200 });
    }) as unknown as typeof fetch;
    process.env.ANTHROPIC_API_KEY = "test";
    const chunks: string[] = [];
    const r = await streamChat({ system: "s", context: "표", user: "u", onText: (t) => chunks.push(t), fetchImpl });
    delete process.env.ANTHROPIC_API_KEY;
    assert.deepEqual(sent.thinking, { type: "between_tools" });
    const content = (sent.messages as { content: { cache_control?: unknown }[] }[])[0].content;
    assert.deepEqual(content[0].cache_control, { type: "ephemeral" });
    assert.equal(r.text, "답\n---\n일, 돈");
    assert.equal(r.stopReason, "end_turn");
    assert.deepEqual(chunks, ["답\n---\n일, 돈"]);
  });

  it("제자 상담의 Opus 5.6에는 thinking을 보내지 않고(끌 수 없다), 거절하면 서버가 다른 모델로 이어 답하게 한다. 비용은 실제로 답한 모델 값으로 센다", async () => {
    const { streamChat } = await import("../src/lib/chat/client.ts");
    let sent: Record<string, unknown> = {};
    let headers: Record<string, string> = {};
    // 생각 조각이 먼저 오고 답이 온다
    const sse = (model: string) =>
      [
        `event: message_start\ndata: {"type":"message_start","message":{"model":"${model}","usage":{"input_tokens":1000000}}}`,
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"속생각"}}',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"답"}}',
        'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":1000000}}',
      ].join("\n\n") + "\n\n";
    const served = (model: string) =>
      (async (_u: string, init: { body: string; headers: Record<string, string> }) => {
        sent = JSON.parse(init.body);
        headers = init.headers;
        return new Response(sse(model), { status: 200 });
      }) as unknown as typeof fetch;
    const opus = { system: "s", context: "표", user: "u", model: "claude-opus-5-6", effort: "low" as const, maxTokens: 6000, cache: "system" as const, onText: () => {} };
    process.env.ANTHROPIC_API_KEY = "test";
    try {
      const r = await streamChat({ ...opus, fetchImpl: served("claude-opus-5-6") });
      assert.ok(!("thinking" in sent));
      assert.deepEqual([sent.model, sent.fallbacks, sent.max_tokens, sent.output_config], ["claude-opus-5-6", "default", 6000, { effort: "low" }]);
      assert.equal(headers["anthropic-beta"], "server-side-fallback-2026-07-01");
      assert.equal(r.text, "답", "생각 조각은 화면으로 보내지 않는다");
      assert.equal(r.usd, 4 + 20);
      assert.equal((await streamChat({ ...opus, fetchImpl: served("claude-opus-4-8") })).usd, 5 + 25, "서버가 다른 모델로 이어 답했으면 그 모델 값");
      // Sonnet 5.5(무료 대화, 제자 상담의 두 번째 시도)에는 베타 헤더도 fallbacks도 붙이지 않는다
      await streamChat({ system: "s", context: "표", user: "u", onText: () => {}, fetchImpl: served("claude-sonnet-5-5") });
      assert.deepEqual([sent.model, sent.thinking, "fallbacks" in sent, "anthropic-beta" in headers], ["claude-sonnet-5-5", { type: "between_tools" }, false, false]);
    } finally {
      delete process.env.ANTHROPIC_API_KEY;
    }
  });
});

describe("무료 대화: 이 기기에 저장·복원(AI를 다시 부르지 않는다)", () => {
  it("같은 사람·같은 고민이면 복원, 다르면 없음, 7일 지나면 지운다, 끝난 대화만 재접속 복원", async () => {
    const { saveChatSnapshot, loadChatSnapshot, loadFinishedChat, CHAT_SNAPSHOT_KEY } = await import("../src/lib/chat/snapshot.ts");
    const { DEFAULT_BIRTH_VALUES } = await import("../src/lib/birth.ts");
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    const v = { ...DEFAULT_BIRTH_VALUES, name: "희수", concern: "사랑" as const, agreeAge: true, agreePrivacy: true };
    const snap = { msgs: [{ id: 1, from: "ai" as const, text: "첫 말" }, { id: 2, from: "me" as const, text: "잘될까?" }, { id: 3, from: "ai" as const, text: "답" }], phase: "ask2" as const, examples: ["a", "b", "c"], first: { question: "잘될까?", answer: "답" }, question2: null };
    const t0 = Date.UTC(2026, 11, 20);
    saveChatSnapshot(store, v, snap, t0);
    assert.deepEqual(loadChatSnapshot(store, v, t0 + 1000), snap);
    assert.equal(loadChatSnapshot(store, { ...v, concern: "돈" }, t0), null, "다른 고민");
    assert.equal(loadChatSnapshot(store, { ...v, day: 2 }, t0), null, "다른 생일");
    assert.equal(loadFinishedChat(store, t0), null, "끝나지 않은 대화는 재접속 복원하지 않는다");
    saveChatSnapshot(store, v, { ...snap, phase: "done" }, t0);
    assert.equal(loadFinishedChat(store, t0)?.name, "희수");
    saveChatSnapshot(store, v, { ...snap, phase: "hold", question2: "그 사람이 먼저 연락 올까?" }, t0);
    assert.equal(loadFinishedChat(store, t0)?.name, "희수", "두 번째 질문까지 간 대화도 재접속 복원");
    assert.equal(mem.has("saju-web:chat"), false, "옛 2턴 저장본 키는 지운다");
    assert.equal(loadChatSnapshot(store, v, t0 + 8 * 86_400_000), null, "7일이 지나면 없음");
    assert.equal(mem.has(CHAT_SNAPSHOT_KEY), false, "지난 것은 지운다");
  });

  it("화면: 저장본은 바로 보이고(instant), 말풍선은 나온 어절만 그려 글과 함께 늘어난다(reserve=false)", async () => {
    const fs = await import("node:fs");
    const chat = fs.readFileSync("src/components/FreeChat.tsx", "utf8");
    assert.match(chat, /instant=\{restoredIds\.has\(m\.id\)\} reserve=\{false\}/);
    assert.match(chat, /loadChatSnapshot\(browserStore\(\), values\)/);
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { WordReveal } = await import("../src/components/WordReveal.tsx");
    const spans = (html: string) => (html.match(/<span/g) ?? []).length;
    assert.equal(spans(renderToStaticMarkup(createElement(WordReveal, { text: "가 나 다", reserve: false }))), 0, "처음에는 어절 칸을 그리지 않는다(말풍선이 미리 커지지 않는다)");
    assert.equal(spans(renderToStaticMarkup(createElement(WordReveal, { text: "가 나 다" }))), 3, "기본(reserve)은 자리를 미리 잡는다");
    assert.equal(spans(renderToStaticMarkup(createElement(WordReveal, { text: "가 나 다", reserve: false, instant: true }))), 3);
    const flow = fs.readFileSync("src/components/ProductFlow.tsx", "utf8");
    assert.match(flow, /loadFinishedChat\(browserStore\(\)\)/);
  });
});

describe("무료 대화 하루 상한 알림(80%·100%, 하루 한 번씩)", () => {
  it("80%와 100%에 닿을 때 운영자 메일을 한 번씩만 보낸다", async () => {
    const sent: string[] = [];
    const realFetch = globalThis.fetch;
    process.env.OPS_EMAIL = "ops@example.test";
    process.env.RESEND_API_KEY = "test";
    process.env.MAIL_FROM = "혜안아씨 <a@example.test>";
    globalThis.fetch = (async (_u: string, init: { body: string }) => {
      sent.push((JSON.parse(init.body) as { subject: string }).subject);
      return new Response(JSON.stringify({ id: "m" }), { status: 200 });
    }) as unknown as typeof fetch;
    try {
      const at = new Date("2026-12-24T03:00:00Z");
      const env = { ...process.env, FREE_CHAT_DAILY_USD: "10" };
      await addSpend(7.9, at, env);
      assert.equal(sent.length, 0, "79%: 아직");
      await addSpend(0.2, at, env);
      assert.equal(sent.length, 1);
      assert.match(sent[0], /80%/);
      await addSpend(0.5, at, env);
      assert.equal(sent.length, 1, "80% 메일은 한 번만");
      await addSpend(1.5, at, env);
      assert.equal(sent.length, 2);
      assert.match(sent[1], /100%/);
      await addSpend(1, at, env);
      assert.equal(sent.length, 2, "100% 메일도 한 번만");
    } finally {
      globalThis.fetch = realFetch;
      delete process.env.OPS_EMAIL;
      delete process.env.RESEND_API_KEY;
      delete process.env.MAIL_FROM;
    }
  });

  it("하루 상한 기본값은 $10, 환경변수로 바꾼다", async () => {
    const { dailyBudgetUsd } = await import("../src/lib/chat/limits.ts");
    assert.equal(dailyBudgetUsd({} as NodeJS.ProcessEnv), 10);
    assert.equal(dailyBudgetUsd({ FREE_CHAT_DAILY_USD: "5" } as unknown as NodeJS.ProcessEnv), 5);
  });
});

describe("무료 대화 1턴 전환(2026-12-25): 두 번째 질문은 결제 후", () => {
  it("두 번째 질문은 AI를 부르지 않고 가격 없는 '내 풀이 먼저 보기 · 무료'로 결제 직전 화면에 간다", async () => {
    const fs = await import("node:fs");
    const chat = fs.readFileSync("src/components/FreeChat.tsx", "utf8");
    assert.match(chat, /if \(phase === "ask2"\) \{\s*\n\s*\/\/ 두 번째 질문: AI를 부르지 않는다/);
    assert.match(chat, /setQuestion2\(q\);/);
    assert.match(chat, /trackChatStep\("chat_turn2"\)/, "두 번째 질문 입력을 센다(답은 결제 후)");
    assert.match(chat, /const lastAsked = \[\.\.\.msgs\]\.reverse\(\)\.find\(\(m\) => m\.from === "me"\)\?\.text \?\? "";/);
    assert.match(chat, /onClick=\{\(\) => leaveToPrepay\(lastAsked\)\}/, "마지막으로 보낸 질문이 리포트로 간다");
    assert.match(chat, /\{phase === "hold" \? CHAT_PREVIEW_CTA : CHAT_CTA\}/);
    assert.ok(!chat.includes("price.listPrice") && !/won\(/.test(chat), "대화 화면에는 가격을 그리지 않는다");
    assert.match(chat, /trackMetaAddToCartOnce\(productTitle, price\.amount\)/, "전체 풀이 선택을 Meta 장바구니 담기로 센다");
    assert.ok(!chat.includes("turn: 2"), "화면에서 2턴 호출이 없다");
  });

  it("답을 기다리다 건너뛰면 방금 쓴 질문을 리포트로 넘기고, 다시 와도 남게 저장하며, 늦게 온 답은 세지 않는다", async () => {
    const fs = await import("node:fs");
    const chat = fs.readFileSync("src/components/FreeChat.tsx", "utf8");
    const skip = chat.slice(chat.indexOf("const skip = () =>"), chat.indexOf("async function send("));
    assert.match(skip, /if \(first\) return onFinish\(first\.question\);/, "첫 답을 받은 뒤면 지금처럼 첫 질문");
    assert.match(skip, /const asked = phase === "wait1" \? lastAsked : "";/);
    assert.match(skip, /phase: "hold", examples, first: null, question2: asked/);
    assert.match(skip, /onFinish\(asked \|\| before\);/, "묻지 않고 건너뛰면 이 사람이 전에 한 질문");
    assert.match(chat, /if \(!left\.current\) trackChatStep\("chat_turn1"\);/, "떠난 뒤 도착한 답은 chat_turn1로 세지 않는다");
    assert.doesNotMatch(chat, /if \(left\.current\) return;/, "다른 화면에 다녀와도 그사이 끝난 답이 보인다");
  });

  it("답을 주지 못하면(비용 상한·한도·AI 실패) 적은 질문을 받아 두고 같은 버튼으로 넘긴다(2026-12-31, 전에는 질문이 사라졌다)", async () => {
    const fs = await import("node:fs");
    const chat = fs.readFileSync("src/components/FreeChat.tsx", "utf8");
    const send = chat.slice(chat.indexOf("async function send("), chat.indexOf('data-testid="free-chat"'));
    assert.match(send, /const keepQuestion = \(text: string\) => \{\s*patchMsg\(aiId, \{ text, streaming: false \}\);\s*setQuestion2\(q\);\s*setPhase\("hold"\);/);
    assert.match(send, /if \(d\.kind !== "off_topic" && d\.kind !== "crisis"\) return keepQuestion\(d\.text \?\? CHAT_UNAVAILABLE\);/, "서버가 고정 문장으로 끝냈을 때");
    assert.match(send, /if \(!answer\) return keepQuestion\(CHAT_UNAVAILABLE\);/, "한 글자도 오지 않았을 때");
    const [used, kept, call] = ["markChatUsed(browserStore());", "rememberPerson(browserStore(), values, null, q);\n    const aiId", 'fetch("/api/chat"'].map((s) => send.replaceAll("\r\n", "\n").indexOf(s));
    assert.ok(0 < used && used < kept && kept < call, "기다리다 나가도 남게 보내기 전에 사주 목록에 적는다");
  });

  it("Meta AddToCart는 세션당 한 번, 상품명·금액·통화만", async () => {
    const { trackMetaAddToCartOnce } = await import("../src/lib/metaPixel.ts");
    const sent: unknown[][] = [];
    const store = new Map<string, string>();
    const g = globalThis as Record<string, unknown>;
    g.window = { fbq: (...args: unknown[]) => void sent.push(args) };
    g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    try {
      trackMetaAddToCartOnce("혜안아씨", 14900);
      trackMetaAddToCartOnce("혜안아씨", 14900);
      assert.deepEqual(sent, [["track", "AddToCart", { content_name: "혜안아씨", content_category: "saju", value: 14900, currency: "KRW" }]]);
    } finally {
      delete g.window;
      delete g.sessionStorage;
    }
  });
});

describe("어절 타이머(2026-12-31): 글이 들어오는 중에도 멈추지 않는다", () => {
  it("글 조각이 어절 간격보다 자주 와도 타이머를 다시 만들지 않는다(글이 다 올 때까지 빈 말풍선이던 문제)", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync("src/components/WordReveal.tsx", "utf8");
    assert.match(src, /const behind = shown < words\.length;/);
    assert.match(src, /\}, \[behind, msPerWord, instant\]\);/);
    assert.ok(!/\[words, msPerWord/.test(src), "글이 바뀔 때마다 다시 시작하지 않는다");
    assert.match(fs.readFileSync("src/components/FreeChat.tsx", "utf8"), /const MS_PER_WORD = 45;/);
  });
});
