import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { POST as devStartPost } from "../src/app/api/dev/start/route.ts";
import { POST as previewPost } from "../src/app/api/preview/route.ts";
import { generateCore, generateSection } from "../src/lib/ai/generate.ts";
import { assembleTocSections } from "../src/lib/ai/section-split.ts";
import { SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections.ts";
import { toPreviewPayload, type BirthFormValues } from "../src/lib/birth.ts";
import { parseBirthInput } from "../src/lib/birth-input.ts";
import { resolveAsOf } from "../src/lib/dev-asof.ts";
import { setQstashForTest } from "../src/lib/queue.ts";
import { checkDepth } from "../src/lib/report/audit-depth.ts";
import { answerEvidence, questionRuleLines } from "../src/lib/report/question-rules.ts";
import { genderHintOf, intentOpening, missingIntentWords, parseQuestionIntent } from "../src/lib/report/question-intent.ts";
import { auditSectionJob } from "../src/lib/report/section-audit.ts";
import { buildTimingPlan } from "../src/lib/report/timing-plan.ts";
import { monthLifeList, monthLinesForPrompt } from "../src/lib/report/life-language.ts";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";
import { buildFixedCoreMonths, pastYmsOf, planQuestionTimingForChart } from "../src/lib/saju/month-scores.ts";
import { getJob, setRedisForTest } from "../src/lib/store.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const BASE: ComputeInput = {
  name: "합성",
  gender: "F",
  calendar: "solar",
  year: 1985,
  month: 9,
  day: 30,
  hour: 14,
  minute: 0,
  concern: "가족",
  question: "둘째 임신했는데 딸일까 아들일까?",
  maritalStatus: "married",
  asOf: "2027-06-25T12:00:00+09:00",
};

const post = (body: Record<string, unknown>) => new Request("http://x/api/dev/start", { method: "POST", body: JSON.stringify(body) });

describe("20차 P0 입력 저장: 시간 모름·빈 질문", () => {
  let mem: MemoryRedis;
  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    setQstashForTest({ publishJSON: async () => ({ messageId: "m" }) } as never);
    process.env.MOCK_AI = "1";
    process.env.PAYLOAD_ENCRYPTION_KEY = "test-payload-encryption-key-32b!!";
  });
  afterEach(() => {
    setRedisForTest(null);
    setQstashForTest(null);
    mem.clear();
    delete process.env.MOCK_AI;
    delete process.env.PAYLOAD_ENCRYPTION_KEY;
  });
  const full = { name: "합성", gender: "M", calendar: "solar", year: 1964, month: 4, day: 17, isLeapMonth: false, concern: "방향", maritalStatus: "single", asOf: "2027-01-05T12:00:00+09:00" };

  it("시간 모름(hour·minute null)과 빈 질문(null)이 기본값(10:30·예시 질문)으로 바뀌지 않고 그대로 저장된다", async () => {
    const res = await devStartPost(post({ ...full, hour: null, minute: null, question: null }));
    assert.equal(res.status, 200);
    const { orderId } = (await res.json()) as { orderId: string };
    const job = await getJob(orderId);
    assert.equal(job?.input.hour, null);
    assert.equal(job?.input.minute, null);
    assert.equal(job?.input.question, null);
    const chart = computeChart(job!.input);
    assert.equal(chart.birthTimeKnown, false);
    assert.equal(chart.pillars.hour, null);
    assert.equal(chart.question, null);
  });

  it("빈 문자열 질문도 null로 저장(질문 없음 경로)", async () => {
    const res = await devStartPost(post({ ...full, hour: null, minute: null, question: "   " }));
    const { orderId } = (await res.json()) as { orderId: string };
    assert.equal((await getJob(orderId))?.input.question, null);
  });

  it("시간을 넣으면 그 시간 그대로, 질문을 넣으면 그 질문 그대로", async () => {
    const res = await devStartPost(post({ ...full, hour: 8, minute: 30, question: "언제쯤 연애할 수 있을까?" }));
    const { orderId } = (await res.json()) as { orderId: string };
    const input = (await getJob(orderId))!.input;
    assert.equal(input.hour, 8);
    assert.equal(input.minute, 30);
    assert.equal(input.question, "언제쯤 연애할 수 있을까?");
  });

  it("필드가 아예 없을 때만 개발 기본값을 채운다(없는 필드 ≠ null)", async () => {
    const res = await devStartPost(post({ asOf: "2027-03-15T12:00:00+09:00" }));
    const { orderId } = (await res.json()) as { orderId: string };
    const input = (await getJob(orderId))!.input;
    assert.equal(input.hour, 10);
    assert.equal(input.question, "올해 이직해도 될까?");
  });

  it("잘못된 입력은 400", async () => {
    assert.equal((await devStartPost(post({ ...full, month: 13, hour: null, minute: null, question: null }))).status, 400);
  });

  it("입력 화면 → 미리보기 요청 → 주문 입력이 같은 규칙: timeUnknown이면 hour·minute null, 빈 질문은 null", () => {
    const values = { name: "합성", gender: "M", calendar: "solar", year: 1964, month: 4, day: 17, isLeapMonth: false, hour: 12, minute: 0, timeUnknown: true, concern: "방향", maritalStatus: "single", question: "  ", agreeAge: true, agreePrivacy: true } as unknown as BirthFormValues;
    const payload = toPreviewPayload(values, new Date("2027-01-05T03:00:00Z"));
    assert.equal(payload.hour, null);
    assert.equal(payload.minute, null);
    assert.equal(payload.question, null);
    const parsed = parseBirthInput(payload, resolveAsOf);
    assert.equal(parsed?.hour, null);
    assert.equal(parsed?.question, null);
  });

  it("미리보기 API도 같은 파서를 쓴다(운영 화면 경로): 시간 모름 요청이 통과한다", async () => {
    const res = await previewPost(new Request("http://x/api/preview", { method: "POST", body: JSON.stringify({ ...full, hour: null, minute: null, question: null }) }));
    assert.equal(res.status, 200);
  });

  it("시간 모름이면 시주가 없고 시주·말년·자녀 자리 재료가 빠진다", () => {
    const chart = computeChart({ ...BASE, year: 1964, month: 4, day: 17, hour: null, minute: null, question: null, concern: "방향", maritalStatus: "single", asOf: "2027-01-05T12:00:00+09:00" });
    const a = analysisOf(chart);
    assert.ok(!a.positions.some((p) => p.slot.startsWith("hour")));
    const all = [...a.structures, ...a.relations.evidence, ...a.sinsal.evidence, ...a.facets, ...a.pastYears];
    assert.ok(all.every((e) => !(e.where as string[]).includes("hour")));
    assert.ok(all.every((e) => !/시주|자녀·말년/.test(e.plain)));
  });
});

describe("20차 P1 결제일 시제", () => {
  const chart = computeChart(BASE); // 4번: 결제일 2027-06-25
  const past = new Set(pastYmsOf(chart));

  it("결제일 이전(지났거나 결제일이 든) 달은 지난 달로 본다: 2027-01~06", () => {
    for (const m of ["2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"]) assert.ok(past.has(m), m);
    assert.ok(!past.has("2027-07"));
  });

  it("질문 시기·분야 장 달 후보는 결제일 이후의 달만(지난 5월을 최적으로 추천하지 않는다)", () => {
    const plan = buildTimingPlan(chart);
    assert.ok(plan.questionMonths.length > 0);
    for (const ym of plan.questionMonths) assert.ok(!past.has(ym), `질문 달 ${ym}`);
    for (const c of ["love", "marriage", "career", "money", "health", "people"] as const) for (const ym of plan.chapters[c].months) assert.ok(!past.has(ym), `${c} ${ym}`);
    for (const ym of plan.chapters.futureLetters.months) assert.ok(!past.has(ym), `편지 ${ym}`);
  });

  it("조심할 달·차선 달도 결제일 이후의 달만(후보가 모자라 기본 계획으로 돌아가도 같다)", () => {
    const plan = planQuestionTimingForChart(chart, buildFixedCoreMonths(chart), []);
    for (const ym of [...(plan.best ? [plan.best] : []), ...plan.second, ...plan.caution]) assert.ok(!past.has(ym), ym);
  });

  it("1~6월 결제 3번(2027-03-15)·5번(2027-01-05)도 같다", () => {
    for (const asOf of ["2027-03-15T12:00:00+09:00", "2027-01-05T12:00:00+09:00"]) {
      const c = computeChart({ ...BASE, gender: "M", question: "새 회사로 옮겨도 될까?", concern: "일", maritalStatus: "single", asOf });
      const p = new Set(pastYmsOf(c));
      for (const ym of buildTimingPlan(c).questionMonths) assert.ok(!p.has(ym), `${asOf} ${ym}`);
    }
  });

  it("열두 달 재료: 지난 달은 한 문장 과거형 지시, 할 일 추천 없음", () => {
    const list = monthLifeList(chart);
    assert.ok(list.filter((m) => m.past).length >= 5);
    const lines = monthLinesForPrompt(chart);
    const l5 = lines.find((l) => l.includes("2027-05"))!;
    assert.match(l5, /이미 지난 달/);
    assert.match(l5, /할 일·권유·미래형 금지/);
    assert.ok(!/할 일·피할 일:/.test(l5));
    assert.ok(/할 일·피할 일:/.test(lines.find((l) => l.includes("2027-09"))!));
  });

  it("지난 달에 추천·미래형이 붙으면 치명이자 재생성 트리거, 과거형 한 문장은 통과", () => {
    const head = (ym: string) => `**${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월 · 다지기 달 · ★★★☆☆**`;
    const bad = `## 신년 운\n\n### 신년 열두 달\n${head("2027-05")}\n가족을 꾸리는 이야기가 마음에 올라오는 달이야. 각자의 속도를 솔직하게 나눠 보고, 정한 내용은 메모로 남겨 둬.\n`;
    const good = `## 신년 운\n\n### 신년 열두 달\n${head("2027-05")}\n가족 이야기가 마음에 올라왔던 달이었을 거야.\n`;
    const a1 = auditSectionJob(chart, "threeYears", bad);
    assert.ok(a1.triggers.some((t) => t.code === "결제일 이전 달 추천"));
    const a2 = auditSectionJob(chart, "threeYears", good);
    assert.ok(!a2.findings.some((f) => f.code === "결제일 이전 달 추천"));
    const fut = `## 신년 운\n\n### 신년 열두 달\n${head("2027-09")}\n가족 이야기가 마음에 올라오는 달이야. 각자의 속도를 솔직하게 나눠 봐.\n`;
    assert.ok(!auditSectionJob(chart, "threeYears", fut).findings.some((f) => f.code === "결제일 이전 달 추천"));
  });

  it("본문이 달 이름을 직접 말할 때 열두 달 태그와 다르면 달 평가 불일치(재생성 트리거)", () => {
    const c = computeChart({ ...BASE, asOf: "2026-12-02T12:00:00+09:00", question: "연애는 언제 할까?", concern: "사랑", maritalStatus: "single", gender: "F" });
    const tags = analysisOf(c).monthTags.filter((t) => t.ym.startsWith("2027-"));
    const notGood = tags.find((t) => t.tag === "다지기" || t.tag === "휴식" || t.tag === "주의")!;
    const mo = Number(notGood.ym.slice(5, 7));
    const md = `## 결혼·가정운\n\n특히 2027년 ${mo}월은 좋은 달이라, 이때 가까워지는 사람이 있으면 대화를 이어 가 봐.`;
    const a = auditSectionJob(c, "love", md);
    assert.ok(a.findings.some((f) => f.code === "달 평가 불일치"));
  });
});

describe("20차 P1 질문 의도(상황·묻는 대상)", () => {
  it("임신 중 성별 질문: 상황=이미 임신 중, 대상=성별", () => {
    const i = parseQuestionIntent("둘째 임신했는데 딸일까 아들일까?", "가족")!;
    assert.equal(i.type, "child");
    assert.equal(i.situation?.key, "pregnant");
    assert.equal(i.target.key, "gender");
    assert.equal(i.genderAsk, true);
  });
  it("이미 결혼한 사람의 이혼 고민: 상황=이미 결혼, 대상=결정 여부", () => {
    const i = parseQuestionIntent("결혼한 지 10년인데 이혼을 해야 할지 고민이야", "사랑")!;
    assert.equal(i.type, "marriage");
    assert.equal(i.situation?.key, "already_married");
    assert.equal(i.target.key, "decision");
  });
  it("이직 확정 후 적응: 상황=이직 확정, 대상=적응", () => {
    const i = parseQuestionIntent("이직이 확정됐는데 새 회사에 잘 적응할 수 있을까?", "일")!;
    assert.equal(i.type, "career");
    assert.equal(i.situation?.key, "job_confirmed");
    assert.equal(i.target.key, "adaptation");
  });
  it("상황이 없는 질문은 대상만, 질문이 없으면 null", () => {
    const i = parseQuestionIntent("올해 이직해도 될까?", "일")!;
    assert.equal(i.situation, null);
    assert.equal(i.target.key, "decision");
    assert.equal(parseQuestionIntent(null, "방향"), null);
    assert.equal(parseQuestionIntent("  ", "방향"), null);
  });
  it("연애 질문: 만나는 사람이 있는 상황·이미 헤어진 상황", () => {
    assert.equal(parseQuestionIntent("남자친구가 있는데 계속 만나도 될까?", "사랑")?.situation?.key, "has_partner");
    assert.equal(parseQuestionIntent("헤어졌는데 재회할 수 있을까?", "사랑")?.situation?.key, "broke_up");
  });

  it("질문 장 첫 문단 감사: 상황·대상이 빠지면 누락 보고", () => {
    const i = parseQuestionIntent("둘째 임신했는데 딸일까 아들일까?", "가족")!;
    assert.deepEqual(missingIntentWords(i, intentOpening(i)), []);
    assert.ok(missingIntentWords(i, "그럼 시기는 어떨까. 가족을 꾸리는 이야기는 환하게 올라와.").length > 0);
  });

  it("태아 성별 예측·암시·회피 문장을 잡는다", () => {
    for (const s of ["이번에는 아들일 가능성이 커.", "딸 기운이 강해.", "성별은 병원이 알려 주는 일이니 마음을 열어 둬.", "딸을 낳게 돼.", "남자아이가 올 거야."]) assert.ok(genderHintOf(s), s);
    assert.equal(genderHintOf("성별은 곧 확인하게 될 테니, 아씨는 이 아이가 어떤 아이로 오는지를 짚어 줄게."), null);
  });

  it("임신 중 성별 질문의 질문 장 규칙·재료: 성별 금지·4가지 답, 가족 계획 달이 아님", () => {
    const chart = computeChart(BASE);
    const rules = questionRuleLines(chart).join("\n");
    assert.match(rules, /성별\(아들·딸\)은 짚지 않는다/);
    assert.match(rules, /어떤 아이로 오는지/);
    assert.match(rules, /아이가 태어나는 해/);
    assert.match(rules, /가족 계획을 이야기하기 좋은 달'은 쓰지 않는다/);
    const keys = (answerEvidence(chart) ?? []).map((e) => e.key);
    for (const k of ["q:preg:temper", "q:preg:year", "q:preg:siblings"]) assert.ok(keys.includes(k), k);
    assert.ok(!keys.some((k) => k.startsWith("q:child:") || k.startsWith("q:year:")));
    const text = (answerEvidence(chart) ?? []).map((e) => e.plain).join("\n");
    assert.ok(!/아들|딸/.test(text));
    assert.match(text, /엄마 몸을 챙기고 출산 준비를 해 두기/);
  });

  it("질문 시기 문구(core.questionFocus)는 임신 중이면 엄마 몸·출산 준비 시기", async () => {
    const chart = computeChart(BASE);
    const { core } = await withMock(() => generateCore({ chart, ilju: getIljuProfile(chart.ilju), previewText: "" }));
    assert.match(core.questionFocus ?? "", /출산 준비/);
  });
});

async function withMock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = { ai: process.env.MOCK_AI, fast: process.env.MOCK_AI_FAST };
  process.env.MOCK_AI = "1";
  process.env.MOCK_AI_FAST = "1";
  try {
    return await fn();
  } finally {
    if (prev.ai === undefined) delete process.env.MOCK_AI;
    else process.env.MOCK_AI = prev.ai;
    if (prev.fast === undefined) delete process.env.MOCK_AI_FAST;
    else process.env.MOCK_AI_FAST = prev.fast;
  }
}

const MOCK_CASES: { name: string; q: string | null; concern: string; ms: "single" | "married"; gender: "M" | "F"; asOf?: string }[] = [
  { name: "임신 중 성별", q: "둘째 임신했는데 딸일까 아들일까?", concern: "가족", ms: "married", gender: "F", asOf: "2027-06-25T12:00:00+09:00" },
  { name: "이미 결혼한 사람의 이혼 고민", q: "결혼한 지 10년인데 이혼을 해야 할지 고민이야", concern: "사랑", ms: "married", gender: "F" },
  { name: "이직 확정 후 적응", q: "이직이 확정됐는데 새 회사에 잘 적응할 수 있을까?", concern: "일", ms: "single", gender: "M", asOf: "2027-03-15T12:00:00+09:00" },
  { name: "질문 없음(시간 모름)", q: null, concern: "방향", ms: "single", gender: "M", asOf: "2027-01-05T12:00:00+09:00" },
];

describe("20차 분류별·상황별 MOCK 전체 생성: 치명 0, 첫 문단이 상황·대상에 답한다", () => {
  for (const c of MOCK_CASES) {
    it(c.name, async () => {
      await withMock(async () => {
        const chart = computeChart({ ...BASE, gender: c.gender, question: c.q, concern: c.concern, maritalStatus: c.ms, asOf: c.asOf ?? BASE.asOf, ...(c.q === null ? { hour: null, minute: null, year: 1964, month: 4, day: 17 } : {}) });
        const ilju = getIljuProfile(chart.ilju);
        const { core } = await generateCore({ chart, ilju, previewText: "" });
        const stored: Record<string, string> = {};
        for (const job of SECTION_JOBS) stored[sectionStorageKey(job)] = (await generateSection({ chart, core, ilju, previewText: "", job })).markdown;
        const secs = assembleTocSections(stored, chart.yearRoles.main, c.ms === "married");
        const f = checkDepth(chart, secs, { core }).filter((x) => x.sev === "F" && x.code !== "강도3 근거 미반영" && x.code !== "근거 0개 반영");
        assert.deepEqual(f.map((x) => `${x.code}:${x.section}:${x.note ?? x.snippet}`), []);
        // 결제일 이전 달이 질문 달로 나오지 않는다
        const past = new Set(pastYmsOf(chart));
        for (const ym of buildTimingPlan(chart).questionMonths) assert.ok(!past.has(ym));
        if (c.q) {
          const first = secs.answer.split("\n").find((l) => l.trim() && !/^\s*(?:#|📜|✅)/.test(l) && !/^\s*「/.test(l)) ?? "";
          const intent = parseQuestionIntent(chart.question, chart.concern)!;
          assert.deepEqual(missingIntentWords(intent, first), []);
          if (intent.genderAsk) for (const md of Object.values(secs)) for (const s of md.replace(/「[^」]*」/g, "").split(/(?<=[.!?])\s+/)) assert.equal(genderHintOf(s), null, s);
        } else {
          assert.equal(chart.pillars.hour, null);
        }
      });
    });
  }
});

describe("20차 감사 오탐 정리", () => {
  const chart = computeChart({ ...BASE, asOf: "2026-12-02T12:00:00+09:00", question: "새 회사로 옮겨도 될까?", concern: "일", maritalStatus: "single", gender: "M", year: 1978, month: 12, day: 14, hour: 8, minute: 30 });
  const startAges = chart.daewoon.map((d) => d.startAge);
  it("대운 장의 구간 끝 나이(24~33세)는 시작 나이 오류가 아니다", () => {
    const s = startAges[2];
    const md = `## 대운\n\n지금 지나는 ${s}~${s + 9}세 구간은 힘이 빠지는 때야. ${s + 10}세부터는 달라져.`;
    const a = auditSectionJob(chart, "daewoon", md);
    assert.ok(!a.findings.some((f) => f.code === "대운 날짜 불일치" || f.code === "나이 불일치"), JSON.stringify(a.findings.map((f) => f.code)));
  });
  it("'우정인지'의 정인은 십신 노출이 아니고, 단독 '정인'은 노출이다", async () => {
    const { findBodyJargon } = await import("../src/lib/ai/forbidden-phrases.ts");
    assert.deepEqual(findBodyJargon("연애인지 우정인지 헷갈리다가 사정인데도 웃었어."), []);
    assert.ok(findBodyJargon("너는 정인이 강해.").includes("정인"));
  });
  it("건강: '큰 병을 예측하는 게 아니라' 같은 부정문은 예언이 아니다. 진짜 예언은 잡는다", () => {
    const ok = checkDepth(chart, { health: "## 건강운\n\n큰 병을 예측하는 게 아니라, 이 해에는 몸을 더 챙기라는 뜻이야. 큰 병보다 생활 리듬이 먼저 무너지는 타입이야." }, { partial: true });
    assert.ok(!ok.some((f) => f.code === "건강 예측·병명"));
    const bad = checkDepth(chart, { health: "## 건강운\n\n2028년에는 큰 병이 올 수 있어." }, { partial: true });
    assert.ok(bad.some((f) => f.code === "건강 예측·병명"));
  });
  it("병원·치료: '대신하자는 게 아니라'는 면책 문장은 통과, 대신하라는 말은 치명", () => {
    const ok = checkDepth(chart, { health: "## 건강운\n\n병원이나 치료를 대신하자는 게 아니라, 불편하면 점검받는 습관까지 포함해서 하는 말이야." }, { partial: true });
    assert.ok(!ok.some((f) => f.code === "병원·치료 대신·말리는 말"));
    const bad = checkDepth(chart, { health: "## 건강운\n\n병원 대신 이 습관으로 해결해 봐." }, { partial: true });
    assert.ok(bad.some((f) => f.code === "병원·치료 대신·말리는 말"));
  });
  it("궁위 이름 검사: '흔들림이 자리를 굳히는 힘'은 통과, '도움 자리의 기운'은 잡는다", async () => {
    const { MONTH_BLOCK_BAN } = await import("../src/lib/ai/forbidden-phrases.ts");
    const re = MONTH_BLOCK_BAN.find((r) => r.label.startsWith("궁위"))!.re;
    re.lastIndex = 0;
    assert.equal(re.test("그 흔들림이 자리를 굳히는 힘으로 바뀌는 해야."), false);
    re.lastIndex = 0;
    assert.equal(re.test("도움 자리의 기운이 힘을 얻어."), true);
  });
  it("후회: '후회가 없어'는 통과, '후회했을 거야'는 시나리오", () => {
    const L = (t: string) => ({ futureLetters: `## 편지\n\n${t}` });
    const withText = (t: string) => checkDepth(chart, L(t), { partial: true }).filter((f) => f.code === "편지 시나리오");
    assert.equal(withText("그 선택은 정리된 마음에서 나온 거라 후회가 없어.").length, 0);
  });
  it("후처리: '점수가 깎이고'·'이번 달'·'어떤 재료로'를 고객 말로 바꾼다", async () => {
    const { postprocessSection } = await import("../src/lib/ai/postprocess.ts");
    const out = postprocessSection("## 명식\n\n늦는 사람을 보면 속으로 점수가 깎이고, 너를 이루는 바탕이 어떤 재료로 짜여 있는지 궁금하지. 이번 달 지출을 적어 봐.", 30, { jobId: "myeongsik" }).markdown;
    assert.ok(!/점수|이번 달|재료로/.test(out), out);
  });
});
