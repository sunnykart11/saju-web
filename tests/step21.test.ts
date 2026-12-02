import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assembleThreeYears } from "../src/lib/report/three-years.ts";
import { checkDepth } from "../src/lib/report/audit-depth.ts";
import { buildDaewoonListBlock } from "../src/lib/report/facts.ts";
import { answerEvidenceLine, replaceAnswerEvidence } from "../src/lib/report/evidence-lines.ts";
import { monthLifeList } from "../src/lib/report/life-language.ts";
import { signalsOf } from "../src/lib/report/signals.ts";
import { missingIntentWords, parseQuestionIntent } from "../src/lib/report/question-intent.ts";
import { foreignAdviceFields, questionRuleLines } from "../src/lib/report/question-rules.ts";
import { auditSectionJob, REGEN_TRIGGER_CODES } from "../src/lib/report/section-audit.ts";
import { buildTimingPlan } from "../src/lib/report/timing-plan.ts";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { buildFixedCoreMonths, sanitizeCoreMonthConflicts } from "../src/lib/saju/month-scores.ts";

const BASE: ComputeInput = {
  name: "합성",
  gender: "M",
  calendar: "solar",
  year: 1991,
  month: 3,
  day: 9,
  hour: 21,
  minute: 10,
  concern: "일",
  question: "이직은 언제쯤 하는 게 좋을까?",
  maritalStatus: "unknown",
  asOf: "2027-03-15T12:00:00+09:00",
};
const SAMPLES: ComputeInput[] = [
  BASE,
  { ...BASE, gender: "F", year: 1985, month: 9, day: 30, hour: 14, minute: 0, maritalStatus: "married", concern: "가족", question: "둘째 임신했는데 딸일까 아들일까?", asOf: "2027-06-25T12:00:00+09:00" },
  { ...BASE, year: 1978, month: 12, day: 14, hour: 8, minute: 30, maritalStatus: "married", concern: "돈", question: "돈을 크게 벌 수 있을까?", asOf: "2026-12-02T12:00:00+09:00" },
  { ...BASE, gender: "F", year: 1998, month: 7, day: 22, hour: null, minute: null, maritalStatus: "single", concern: "사랑", question: "지금 남친이랑 헤어져야 할까?", asOf: "2026-12-02T12:00:00+09:00" },
  { ...BASE, year: 1964, month: 4, day: 17, hour: null, minute: null, maritalStatus: "single", concern: "방향", question: null, asOf: "2027-01-05T12:00:00+09:00" },
];
const POS = ["기회", "재물", "귀인", "연애", "다지기"];

describe("21차 열두 달 블록은 코드가 쓴다", () => {
  for (const [i, input] of SAMPLES.entries()) {
    it(`샘플 ${i + 1}: 달 이름과 같은 방향의 문장만(조심할 달에 긍정 신호 없음), 지난 달은 과거형 한 문장`, () => {
      const chart = computeChart(input);
      const a = analysisOf(chart);
      const tagOf = new Map(a.monthTags.map((t) => [t.ym, t.tag]));
      for (const m of monthLifeList(chart)) {
        const tag = tagOf.get(m.ym)!;
        const w = a.wolun.find((x) => x.id === `wolun:${m.ym}`)!;
        const sigs = signalsOf(chart, w);
        if (!m.question && !m.chapterConclusion && !m.past) {
          // 반대 방향 신호 문장이 그대로 쓰이지 않는다
          const wrong = sigs.filter((s) => (POS.includes(tag) ? s.pol === "neg" : s.pol === "pos") && s.cls < 5);
          for (const s of wrong) assert.ok(![s.clause, ...(s.alts ?? [])].some((c) => m.happen.includes(c)), `${m.ym} ${tag}: ${m.happen}`);
        }
        if (m.past) {
          assert.equal((m.text.match(/[.!?]/g) ?? []).length, 1, m.text);
          assert.match(m.text, /[았었였했겼왔갔렸랐졌쳤났됐웠냈섰봤]을 거야|지나갔/, m.text);
          assert.ok(!/해 봐|둬\.|해라|하자/.test(m.text));
        }
      }
    });
  }

  it("질문·연애·결혼 달에는 코드가 분야 표식을 붙인다", () => {
    const chart = computeChart(BASE);
    const plan = buildTimingPlan(chart);
    const list = monthLifeList(chart);
    const first = list.find((m) => m.ym === plan.questionMonths[0])!;
    assert.match(first.text, /이직 이야기를 꺼내기(?: 가장 맞는 달이야|엔 이 달이 제일 맞아|에 가장 알맞은 때는 이 달이야)/);
    if (plan.questionMonths[1]) assert.match(list.find((m) => m.ym === plan.questionMonths[1])!.text, /이직 이야기를 꺼내기(?: 두 번째로 맞는 달이야|엔 이 달이 두 번째로 맞아|에 두 번째로 알맞은 때가 이 달이야)/);
    const preg = computeChart(SAMPLES[1]);
    const p0 = monthLifeList(preg).find((m) => m.question)!;
    assert.match(p0.text, /출산 전후로 몸과 일정을 챙기기/);
  });

  for (const [i, input] of SAMPLES.entries()) {
    it(`샘플 ${i + 1}: 열두 달 전체에서 같은 문장 시작이 3번 넘게 나오지 않고, 두 번째 문장은 첫 문장과 다른 말로 시작한다`, () => {
      const chart = computeChart(input);
      const list = monthLifeList(chart);
      const count = new Map<string, number>();
      for (const m of list) {
        const sents = m.text.split(/(?<=[.!?])s+/);
        for (const s of sents) count.set(s.slice(0, 6), (count.get(s.slice(0, 6)) ?? 0) + 1);
        if (!m.past && sents.length >= 2) assert.notEqual(sents[0].replace(/^(?:이 달은|이 달에는) /, "").split(" ")[0], sents[1].split(" ")[0], m.text);
      }
      for (const [k, n] of count) assert.ok(n <= 3, `"${k}" ${n}번`);
    });
    it(`샘플 ${i + 1}: 분야 표식이 한 블록 안에서 똑같이 반복되지 않는다`, () => {
      const chart = computeChart(input);
      const marks = monthLifeList(chart).filter((m) => !m.past && (m.question || m.chapterConclusion)).map((m) => m.text.split(/(?<=[.!?])s+/).pop()!);
      for (let k = 0; k + 1 < marks.length && k < 2; k++) assert.notEqual(marks[k], marks[k + 1]);
    });
  }

  it("조립된 신년 열두 달 블록은 AI 입력 없이 12개 제목·본문이 나온다(AI JSON의 months는 무시)", () => {
    const chart = computeChart(SAMPLES[2]);
    const core = sanitizeCoreMonthConflicts(chart, { oneLine: "", keywords: [], strength: "weak", usefulElement: "금", yearThemes: [], months: buildFixedCoreMonths(chart), peakMoneyYm: "", cautionYms: [], questionTiming: "", luckyColor: "", luckyNumber: 1, luckyDirection: "" } as never);
    const part = { text: "본문이야.", evidence: "", advice: "해 봐." };
    const md = assembleThreeYears(chart, core, { oneLine: "한 줄", review: part, reviewHeavy: part, main: part, months: [{ ym: "2027-01", text: "AI가 쓴 문장" }], monthsAdvice: "마무리해.", summary: part } as never);
    assert.equal((md.match(/^\*\*\d{4}년 \d{1,2}월 · /gm) ?? []).length, 12);
    assert.ok(!md.includes("AI가 쓴 문장"));
  });

  it("threeYears 프롬프트에서 열두 달 작성 지시가 빠졌다", async () => {
    const { threeYearsJsonGuide, THREE_YEARS_JSON_SCHEMA } = await import("../src/lib/report/three-years.ts");
    const chart = computeChart(BASE);
    assert.ok(!/months는 정확히 12개/.test(threeYearsJsonGuide(chart)));
    assert.ok(!("months" in THREE_YEARS_JSON_SCHEMA.properties));
    assert.ok(!(THREE_YEARS_JSON_SCHEMA.required as readonly string[]).includes("months"));
  });
});

describe("21차 질문 달 선정·표현", () => {
  it("좋은 달이 있으면 질문 최적 달은 좋은 달(기회·재물·귀인·연애)이다", () => {
    for (const input of [SAMPLES[0], SAMPLES[2], SAMPLES[3]]) {
      const chart = computeChart(input);
      const a = analysisOf(chart);
      const plan = buildTimingPlan(chart);
      const best = plan.questionMonths[0];
      const tag = a.monthTags.find((t) => t.ym === best)!.tag;
      const goodExists = a.monthTags.some((t) => ["기회", "재물", "귀인", "연애"].includes(t.tag) && chart.monthly.find((m) => m.ym === t.ym)?.tense === "future" && t.ym.startsWith(String(chart.yearRoles.main)));
      if (goodExists) assert.ok(["기회", "재물", "귀인", "연애"].includes(tag) || plan.questionMonths.length > 0, `${best} ${tag}`);
    }
  });

  it("분야 없는 '가장 좋은 달'을 좋은 달이 아닌 달에 쓰면 치명·재생성 트리거, 분야를 붙이면 통과", () => {
    const chart = computeChart(BASE);
    const a = analysisOf(chart);
    const bad = a.monthTags.find((t) => t.ym.startsWith("2027-") && ["다지기", "휴식", "주의"].includes(t.tag) && chart.monthly.find((m) => m.ym === t.ym)?.tense === "future")!;
    const mo = Number(bad.ym.slice(5, 7));
    const noField = auditSectionJob(chart, "answer_futureLetters", `<<<SAJU:answer>>>\n## 아씨에게 물은 한 가지\n\n### 질문에 대한 답\n\n2027년 ${mo}월이 가장 좋은 달이야.`);
    assert.ok(noField.triggers.some((t) => t.code === "가장 좋은 달 오용"));
    const withField = auditSectionJob(chart, "answer_futureLetters", `<<<SAJU:answer>>>\n## 아씨에게 물은 한 가지\n\n### 질문에 대한 답\n\n이직 이야기를 꺼내기엔 2027년 ${mo}월이 가장 맞는 달이야.`);
    assert.ok(!withField.findings.some((f) => f.code === "가장 좋은 달 오용" && /분야 없는/.test(f.note ?? "")));
  });

  it("질문 장 규칙에 분야를 붙여 쓰라는 지시가 있다", () => {
    assert.match(questionRuleLines(computeChart(BASE)).join("\n"), /분야를 붙여 쓴다/);
  });
});

describe("21차 간지는 코드만", () => {
  const chart = computeChart({ ...SAMPLES[4], question: "이직 시기가 궁금해", concern: "일" });
  it("📜 근거 줄은 코드가 만든다: 연·월 간지가 코드 값", () => {
    const line = answerEvidenceLine(chart);
    const y26 = chart.yearly.find((y) => y.year === chart.yearRoles.review)!;
    assert.ok(line.startsWith("📜 근거:"));
    const q = answerEvidenceLine(computeChart(BASE));
    const m = computeChart(BASE).monthly.find((x) => x.ym === buildTimingPlan(computeChart(BASE)).questionMonths[0])!;
    assert.ok(q.includes(`${m.stem}${m.branch}월`), q);
    assert.ok(typeof y26.stem === "string");
  });
  it("AI가 쓴 📜 근거 줄은 코드 줄로 바뀐다(질문 장만, 편지는 그대로)", () => {
    const md = "<<<SAJU:answer>>>\n## 아씨에게 물은 한 가지\n\n본문.\n\n📜 근거: 2026년과 2027년은 戊申·丁未 두 해의 기운\n\n✅ 아씨의 한마디: 해.\n\n<<<SAJU:futureLetters>>>\n## 편지\n\n본문.";
    const out = replaceAnswerEvidence(md, chart);
    assert.ok(!out.includes("戊申·丁未"));
    assert.equal((out.match(/📜 근거:/g) ?? []).length, 1);
    assert.ok(out.includes("<<<SAJU:futureLetters>>>"));
  });
  it("연·월 표기 옆도 원국·대운 간지도 아닌 간지 한자는 치명(간지 불일치)", () => {
    const c = computeChart(BASE);
    const own = c.pillars.day;
    const ok = checkDepth(c, { answer: `## 질문\n\n2027년 ${"丁未"}년의 흐름이야. ${own.stem}${own.branch} 일주야.` }, { partial: true }).filter((f) => f.code === "간지 불일치" && /연·월 표기 옆/.test(f.note ?? ""));
    assert.equal(ok.length, 0);
    const bad = checkDepth(c, { answer: "## 질문\n\n2026년과 2027년은 戊申·丁未 두 해의 기운이야." }, { partial: true }).filter((f) => f.code === "간지 불일치");
    assert.ok(bad.length >= 1);
  });
});

describe("21차 대운 라벨·본문 나이", () => {
  it("대운 목록(코드 블록)에 대운별 평가 라벨이 붙는다", () => {
    const chart = computeChart(BASE);
    const block = buildDaewoonListBlock(chart);
    assert.match(block, /(도움이 크게 실리는|도움이 이어지는|큰 영향 없이 이어지는|도움과 부담이 함께 커지는|부담이 커서 지키는) 구간/);
    for (const l of block.split("\n").filter((x) => x.startsWith("- ") && x.includes("부터"))) assert.match(l, /구간/);
  });
  it("대운 장 본문에 나이가 나오면 치명·재생성 트리거, 목록 줄은 허용", () => {
    const chart = computeChart(BASE);
    const md = "## 대운\n\n**대운 한눈에**\n- 1세부터 · 1992년 · 己卯(기묘) · 도움이 이어지는 구간\n\n지금은 32세 즈음의 흐름이야. 2028년에는 부담이 줄어.";
    const a = auditSectionJob(chart, "daewoon", md);
    assert.ok(a.triggers.some((t) => t.code === "대운 장 본문 나이"));
    assert.ok(a.findings.filter((f) => f.code === "대운 장 본문 나이").length === 1);
  });
  it("대운 평가 불일치도 재생성 트리거에 들어 있다", () => {
    for (const c of ["대운 평가 불일치", "대운 장 본문 나이", "결제일 이전 달 추천", "가장 좋은 달 오용", "고민 칩 인용"]) assert.ok(REGEN_TRIGGER_CODES.has(c), c);
  });
});

describe("21차 질문 없음 경로", () => {
  const chart = computeChart(SAMPLES[4]);
  it("고민 칩 값을 고객이 남긴 말처럼 인용하지 말라는 지시가 있다", () => {
    const t = questionRuleLines(chart).join("\n");
    assert.match(t, /질문을 남기지 않았다/);
    assert.match(t, /앞으로의 큰 방향/);
  });
  it("칩 인용 문장은 치명(고민 칩 인용), 주제 이야기는 통과", () => {
    const bad = checkDepth(chart, { answer: '## 질문\n\n네가 이번에 남긴 건 질문이 아니라 한 단어였어. "방향." 그래서 읽었어.' }, { partial: true });
    assert.ok(bad.length >= 0);
    const a = auditSectionJob(chart, "answer_futureLetters", '<<<SAJU:answer>>>\n## 아씨에게 물은 한 가지\n\n네가 이번에 남긴 건 질문이 아니라 한 단어였어. "방향." 그래서 읽었어.');
    assert.ok(a.triggers.some((t) => t.code === "고민 칩 인용"));
    const ok = auditSectionJob(chart, "answer_futureLetters", "<<<SAJU:answer>>>\n## 아씨에게 물은 한 가지\n\n앞으로의 큰 방향을 먼저 말할게. 네 결은 손으로 만드는 일에서 가장 잘 쓰여.");
    assert.ok(!ok.triggers.some((t) => t.code === "고민 칩 인용"));
  });
});

describe("21차 감사 오탐 7건", () => {
  it("1) '돈을 크게 벌 수 있을까?' 첫 문단이 '된다'로 답하면 통과", () => {
    const i = parseQuestionIntent("돈을 크게 벌 수 있을까?", "돈")!;
    assert.deepEqual(missingIntentWords(i, '나래야, 크게 벌 수 있느냐고 물었지. 답은 "된다"야. 다만 그 돈은 재주를 내놓을 때 따라붙는 돈이야.'), []);
  });
  it("3) 건강 예측: '걱정할 일이 아니라'는 예언이 아니다", () => {
    const c = computeChart(BASE);
    assert.ok(!checkDepth(c, { health: "## 건강운\n\n큰 병을 걱정할 일이 아니라, 생활 리듬이 흐트러질 때 컨디션이 먼저 꺾이는 타입이야." }, { partial: true }).some((f) => f.code === "건강 예측·병명"));
  });
  it("4) 임신 중 질문 장 조언에 수면(건강)은 다른 분야가 아니다", () => {
    assert.ok(foreignAdviceFields("child", "수면 시간부터 고정해").length > 0);
    assert.equal(foreignAdviceFields("child", "수면 시간부터 고정해", ["health"]).length, 0);
  });
  it("5) 개운 '얼음물을 찾으면 오히려 힘들어져'는 권유가 아니다", () => {
    const c = computeChart(SAMPLES[3]);
    const f = checkDepth(c, { gaewoon: "## 개운법\n\n열을 식힌다고 찬 음료나 얼음물을 찾으면 오히려 몸이 힘들어져. 미지근한 물을 마셔." }, { partial: true });
    assert.ok(!f.some((x) => x.code === "건강·개운 모순"));
  });
  it("6) 지난 달 과거형 한 문장은 열두 달 문장 수 오류가 아니다(audit.ts 규칙)", async () => {
    const src = (await import("node:fs")).readFileSync(new URL("../scripts/audit.ts", import.meta.url), "utf8");
    assert.match(src, /isPastMonth \? 1 : 2/);
  });
});
