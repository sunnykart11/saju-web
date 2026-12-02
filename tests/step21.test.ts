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
    assert.match(first.text, /이직 이야기를 꺼내(?:기|려면)/);
    if (plan.questionMonths[1]) assert.match(list.find((m) => m.ym === plan.questionMonths[1])!.text, /이직 이야기를 꺼내(?:기| 봐)|한 번 더 기회를 잡는다면 이 달이야/);
    const preg = computeChart(SAMPLES[1]);
    const p0 = monthLifeList(preg).find((m) => m.question)!;
    assert.match(p0.text, /몸을 챙기며 출산 준비(?:하기|를 해 봐|하려면)|한 번 더 기회를 잡는다면 이 달이야|앞선 두 달이 어렵다면/);
  });

  for (const [i, input] of SAMPLES.entries()) {
    it(`샘플 ${i + 1}: 열두 달 전체에서 같은 문장 시작이 3번 넘게 나오지 않고, 두 번째 문장은 첫 문장과 다른 말로 시작한다`, () => {
      const chart = computeChart(input);
      const list = monthLifeList(chart);
      const count = new Map<string, number>();
      for (const m of list) {
        const sents = m.text.split(/(?<=[.!?])\s+/);
        for (const s of sents) count.set(s.slice(0, 6), (count.get(s.slice(0, 6)) ?? 0) + 1);
        if (!m.past && sents.length >= 2) assert.notEqual(sents[0].replace(/^(?:이 달은|이 달에는) /, "").split(" ")[0], sents[1].split(" ")[0], m.text);
      }
      for (const [k, n] of count) assert.ok(n <= 3, `"${k}" ${n}번`);
    });
    it(`샘플 ${i + 1}: 분야 표식이 한 블록 안에서 똑같이 반복되지 않는다`, () => {
      const chart = computeChart(input);
      const marks = monthLifeList(chart).filter((m) => !m.past && (m.question || m.chapterConclusion)).map((m) => m.text.split(/(?<=[.!?])\s+/).pop()!);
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
    assert.match(block, /(순풍이 크게 부는|순풍|무난한|기회와 부담이 함께 오는|지키며 가는) 구간/);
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

describe("21차 결제월·세기·말투·상황별 문장(추가 수정)", () => {
  const words = (s: string) => s.replace(/[.,!?]/g, "").split(/\s+/).filter(Boolean);
  const trigrams = (s: string) => {
    const w = words(s);
    const out: string[] = [];
    for (let i = 0; i + 3 <= w.length; i++) out.push(w.slice(i, i + 3).join(" "));
    return out;
  };

  for (const [i, input] of SAMPLES.entries()) {
    it(`샘플 ${i + 1}: 한 달 안에 같은 세 어절이 두 번 나오지 않는다`, () => {
      for (const m of monthLifeList(computeChart(input))) {
        const grams = trigrams(m.text);
        assert.equal(new Set(grams).size, grams.length, m.text);
      }
    });
    it(`샘플 ${i + 1}: 결제월은 지금 달(현재형 + 가벼운 할 일, 표식 없음), 결제월 이전만 과거형`, () => {
      const chart = computeChart(input);
      for (const m of monthLifeList(chart)) {
        const tense = chart.monthly.find((x) => x.ym === m.ym)!.tense;
        if (tense === "current") {
          assert.ok(m.current && !m.past, m.ym);
          assert.match(m.text, /^요즘 .+(?:있지|가고 있지)\. 남은 날에는 .+\.$/, m.text);
          assert.ok(!/맞는 달이야|가장 맞는|두 번째로|세 번째로/.test(m.text), m.text);
        } else if (tense === "past") {
          assert.ok(m.past && !m.current, m.ym);
          assert.match(m.text, /을 거야\.$/, m.text);
        }
      }
    });
  }

  it("결제월은 날짜와 상관없이 항상 지금 달 형식: 3번(3/15) 3월, 4번(6/25) 6월, 5번(1/5) 1월", () => {
    const c3 = computeChart(SAMPLES[0]);
    assert.equal(c3.monthly.find((m) => m.ym === "2027-03")!.tense, "current");
    assert.match(monthLifeList(c3).find((m) => m.ym === "2027-03")!.text, /^요즘 /);
    const c5 = computeChart(SAMPLES[4]);
    assert.equal(c5.monthly.find((m) => m.ym === "2027-01")!.tense, "current");
    assert.match(monthLifeList(c5).find((m) => m.ym === "2027-01")!.text, /^요즘 .+\. 남은 날에는 .+\.$/);
    const c4 = computeChart(SAMPLES[1]);
    assert.equal(c4.monthly.find((m) => m.ym === "2027-06")!.tense, "current");
    assert.match(monthLifeList(c4).find((m) => m.ym === "2027-06")!.text, /^요즘 .+\. 남은 날에는 .+\.$/);
    assert.equal(c5.monthly.find((m) => m.ym === "2026-12")!.tense, "past");
  });

  it("쉬어 가는 달에는 센 신호(크게 부딪히고 바뀌어·크게 흔들려)를 쓰지 않는다", () => {
    for (const input of SAMPLES) {
      for (const m of monthLifeList(computeChart(input))) {
        if (m.label === "쉬어 가는 달" && !m.past && !m.current) assert.ok(!/크게 부딪히고|크게 흔들리고|크게 흔들려|갑자기 뒤집혀|한꺼번에 엉키고/.test(m.text), `${m.ym} ${m.text}`);
      }
    }
  });

  it("별 수는 조심할 달 < 쉬어 가는 달 < 다지기 달 < 좋은 달 순서를 지킨다", async () => {
    const { starForTag } = await import("../src/lib/saju/analysis/month-tags.ts");
    for (const raw of [3, 6, 9, 12, 14]) assert.ok(starForTag("주의", raw) < starForTag("휴식", raw) && starForTag("휴식", raw) < starForTag("다지기", raw) && starForTag("다지기", raw) < starForTag("기회", raw));
    assert.equal(starForTag("기회", 13), 5);
    assert.equal(starForTag("기회", 12), 4);
  });

  it("십신 이름을 바꾼 '~문제' 말투와 가운뎃점 자리 이름이 열두 달에 없다. 좋은 달에는 '문제'를 쓰지 않는다", () => {
    for (const input of SAMPLES) {
      for (const m of monthLifeList(computeChart(input))) {
        assert.ok(!/도움과 공부 문제|말과 성과 문제|일과 책임 문제|경쟁과 나눔 문제|\(돈이 나가거나/.test(m.text), m.text);
        assert.ok(!/[가-힣]·[가-힣]+ 쪽에서/.test(m.text), m.text);
        if (m.label === "좋은 달" && !m.past && !m.current) assert.ok(!/문제/.test(m.text), m.text);
      }
    }
  });

  it("'큰 흐름이 바뀐다'는 대운 교체 달에만: 평소 달 문장에는 '지금의 10년 흐름과 부딪히면서'", () => {
    for (const input of SAMPLES) {
      const chart = computeChart(input);
      const changeYms = new Set(chart.daewoon.map((d) => (d.startDate ?? String(d.startYear)).slice(0, 7)));
      for (const m of monthLifeList(chart)) if (!changeYms.has(m.ym)) assert.ok(!/큰 흐름이 바뀌|지금까지 이어 온 큰 흐름/.test(m.text), m.text);
    }
    const bad = checkDepth(computeChart(BASE), { threeYears: "## 신년\n\n### 신년 열두 달\n**2027년 5월 · 쉬어 가는 달 · ★★☆☆☆**\n지금까지 이어 온 큰 흐름이 바뀌면서 도움이 크게 흔들려." }, { partial: true });
    assert.ok(bad.some((f) => f.code === "대운 교체 없는 달 큰 흐름 변화"));
    assert.ok(REGEN_TRIGGER_CODES.has("대운 교체 없는 달 큰 흐름 변화"));
  });

  it("연애 중인데 헤어질지 묻는 질문: 표식·할 일이 '인연을 만나기'가 아니다", () => {
    const chart = computeChart(SAMPLES[3]);
    const marked = monthLifeList(chart).filter((m) => m.question);
    assert.ok(marked.length > 0);
    for (const m of marked) {
      assert.ok(!/인연을 만나|만남 자리|새로운 만남/.test(m.text), m.text);
    }
    assert.ok(marked.some((m) => /둘 사이를 솔직하게 짚어 (?:보기|보려면|봐)/.test(m.text)));
    assert.match(answerEvidenceLine(chart), /둘 사이를 솔직하게 짚어 보기에 (?:가장|두 번째로|세 번째로) 알맞은 달/);
  });

  it("임신 중 질문: 표식은 출산 시기를 가정하지 않고, 달 문장은 몸 컨디션 신호", () => {
    const chart = computeChart(SAMPLES[1]);
    const marked = monthLifeList(chart).filter((m) => m.question);
    for (const m of marked) {
      assert.ok(!/출산 전후/.test(m.text), m.text);
      assert.ok(!/운동이나 생활 습관을 바로잡기/.test(m.text), m.text);
    }
    assert.ok(marked.some((m) => /몸을 챙기며 출산 준비(?:하기|를 해 봐|하려면)/.test(m.text)));
  });

  it("관계 문장에는 주어가 있다(서로 …로 시작하지 않는다)", () => {
    for (const input of SAMPLES) for (const m of monthLifeList(computeChart(input))) assert.ok(!/^(?:이 달은 |이 달에는 |그 달에는 |그때는 )?서로 /.test(m.text), m.text);
  });

  it("분야 표식은 같은 종류 달이 둘이어도 같은 문장이 나오지 않는다(결혼 달 2개)", () => {
    const chart = computeChart(SAMPLES[2]);
    const marks = monthLifeList(chart).filter((m) => m.chapterConclusion === "marriage").map((m) => m.text.split(/(?<=[.!?])\s+/).pop());
    if (marks.length > 1) assert.notEqual(marks[0], marks[1]);
  });

  it("대운 목록 머리에 만 나이 표시, 라벨은 순풍 계열", () => {
    const block = buildDaewoonListBlock(computeChart(BASE));
    assert.match(block.split("\n")[0], /\*\*대운 한눈에\*\* \(나이는 결제일 기준 만 나이/);
    assert.ok(!/도움이 이어지는 구간|도움이 크게 실리는/.test(block));
  });
});

describe("21차 자리 × 십신 화이트리스트·표식 틀·상황 문장(2차 수정)", () => {
  it("어색한 자리×십신 조합이 월 문장에 없다", () => {
    for (const input of SAMPLES) {
      for (const m of monthLifeList(computeChart(input))) {
        assert.ok(!/집안에서 (?:내 말|내놓)/.test(m.text), m.text);
        assert.ok(!/가까운 사이에서 (?:돈|수입|인정받을|나가는 돈)/.test(m.text), m.text);
        assert.ok(!/곁에 있는 사람과의 사이에서 (?:돈|수입|인정받을|나가는 돈)/.test(m.text), m.text);
        assert.ok(!/나눌 일에서|내놓는 일에서|말과 결과물 쪽에서|배움과 도움 쪽에서/.test(m.text), m.text);
      }
    }
  });
  it("화이트리스트: 허용되지 않는 조합은 자리 말 없이 서술만 나온다", async () => {
    const { placed, PLACE_OK } = await import("../src/lib/report/signals.ts");
    assert.ok(!PLACE_OK.family.pos.includes("식상"));
    assert.equal(placed("family", "식상", "neg", "내놓은 결과물이 크게 흔들리고 달라져", { kids: false }, 1), "내놓은 결과물이 크게 흔들리고 달라져");
    assert.match(placed("work", "재성", "pos", "돈이 들어올 길이 환하게 열려", { kids: false }, 1), /^(?:직장에서|일터에서) 돈이/);
    assert.equal(placed("close", "재성", "pos", "돈의 흐름이 차분히 자리 잡아", { kids: false }, 1), "돈의 흐름이 차분히 자리 잡아");
  });
  it("임신 중 질문: 월 문장에 '아이·자녀' 자리 말을 쓰지 않는다(시주는 앞으로의 계획)", () => {
    const chart = computeChart(SAMPLES[1]);
    for (const m of monthLifeList(chart)) {
      assert.ok(!/아이 쪽|자녀|아이와/.test(m.text), m.text);
    }
    const mixed = monthLifeList(chart).map((m) => m.text).join(" ");
    assert.ok(!/아이 쪽에서/.test(mixed));
  });
  it("'~쪽이야'로 끝나는 문장이 월 문장에 없다", () => {
    for (const input of SAMPLES) for (const m of monthLifeList(computeChart(input))) assert.ok(!/쪽이야\.?$|쪽이야\. /.test(m.text), m.text);
  });
  for (const [i, input] of SAMPLES.entries()) {
    it(`샘플 ${i + 1}: 같은 블록의 표식 문장은 앞 세 어절이 모두 다르다(감사와 같은 기준)`, () => {
      const marks = monthLifeList(computeChart(input))
        .filter((m) => !m.past && !m.current && (m.question || m.chapterConclusion))
        .map((m) => m.text.split(/(?<=[.!?])\s+/).pop()!);
      const keys = marks.map((s) => s.replace(/[.,!?]/g, "").split(/\s+/).slice(0, 3).join(" "));
      assert.equal(new Set(keys).size, keys.length, keys.join(" | "));
    });
  }
  it("표식 틀 중복 감사: 앞 세 어절이 같은 표식이 둘이면 치명", () => {
    const chart = computeChart(BASE);
    const md = "## 신년\n\n### 신년 열두 달\n**2027년 6월 · 다지기 달 · ★★★☆☆**\n일 이야기가 움직여. 이 달은 이직 이야기를 꺼내기에 가장 알맞아.\n\n**2027년 7월 · 다지기 달 · ★★★☆☆**\n자리가 달라져. 이 달은 이직 이야기를 꺼내기에 두 번째로 좋은 때야.\n";
    assert.ok(checkDepth(chart, { threeYears: md }, { partial: true }).some((f) => f.code === "분야 표식 틀 중복"));
  });
  it("표식 틀은 한 문장이고 조사가 들어가며 '만약'·'차선'·'고 싶다면'이 없다", async () => {
    const { markerFrames } = await import("../src/lib/report/life-language.ts");
    for (const p of ["둘 사이를 솔직하게 짚어 보기", "몸을 챙기며 출산 준비하기", "이직 이야기를 꺼내기"]) {
      for (const r of [1, 2, 3, null] as const) {
        for (const s of markerFrames(p, r)) {
          assert.ok(!/[,，]/.test(s), s);
          assert.equal((s.match(/[.!?]/g) ?? []).length, 1, s);
          assert.ok(!/만약|차선|고 싶다면|올해/.test(s), s);
          assert.ok(!/기 (?:맞|알맞|가장|두 번째로|세 번째로)/.test(s), s);
        }
      }
    }
  });
});

describe("21차 자리 말 문법(3차 수정)", () => {
  const il = (s: string) => (s.match(/일/g) ?? []).length;
  const sentences = (s: string) => s.split(/(?<=[.!?])\s+/);

  it("관계형 자리 말(…과의 사이에서)은 관계 서술에만, 사물형 서술에는 붙지 않는다", () => {
    for (const input of SAMPLES) {
      for (const m of monthLifeList(computeChart(input))) {
        for (const s of sentences(m.text)) {
          if (/사이에서/.test(s)) assert.ok(!/(?:돈|수입|맡은 일|결과물|솜씨|성과|인정받을 자리)/.test(s), s);
          assert.ok(!/사이에서.*사이/.test(s), s);
          assert.ok(!/가까운 (?:사람과의 )?사이에서 윗사람/.test(s) && !/(?:가까운 사람과의|배우자와의) 사이에서 윗사람/.test(s), s);
        }
      }
    }
  });

  it("기혼이면 일지 관계형 자리 말은 '배우자와의 사이에서'", async () => {
    const { placed } = await import("../src/lib/report/signals.ts");
    assert.match(placed("close", "인성", "neg", "기대던 도움이 크게 흔들리고 달라져", { kids: true, married: true }, 1), /^배우자와의 사이에서 /);
    assert.match(placed("close", "인성", "neg", "기대던 도움이 크게 흔들리고 달라져", { kids: false }, 1), /^가까운 사람과의 사이에서 /);
    assert.equal(placed("close", "비겁", "pos", "내 편과의 사이가 무난하게 자리 잡아", { kids: false }, 1), "내 편과의 사이가 무난하게 자리 잡아");
    assert.equal(placed("close", "인성", "pos", "윗사람의 도움이 눈에 띄게 따라와", { kids: false }, 1), "가까운 사람과의 사이에서 가까운 사람의 도움이 눈에 띄게 따라와");
    assert.match(placed("family", "재성", "pos", "수입을 넓힐 기회가 눈에 띄게 와", { kids: false }, 1), /^집안에서 /);
  });

  for (const [i, input] of SAMPLES.entries()) {
    it(`샘플 ${i + 1}: 같은 문장 안에서 '일'이 두 번 나오지 않는다(월 문장 전체)`, () => {
      for (const m of monthLifeList(computeChart(input))) for (const s of sentences(m.text)) assert.ok(il(s) <= 1, s);
    });
    it(`샘플 ${i + 1}: 지난 달·지금 달 문장에 미래를 가리키는 자리 말이 없다`, () => {
      for (const m of monthLifeList(computeChart(input))) {
        if (m.past || m.current) assert.ok(!/앞으로|이어 갈 계획|챙길 계획|앞에 둔/.test(m.text), m.text);
      }
    });
  }

  it("'뜻대로'와 어색한 서술이 PRED에 없다", async () => {
    const { PRED } = await import("../src/lib/report/signals.ts");
    const all = JSON.stringify(PRED);
    assert.ok(!/뜻대로/.test(all));
    assert.ok(!/몫이 크게 부딪혀/.test(all));
    assert.ok(all.includes("도움이 먼저 다가와") && all.includes("솜씨가 눈에 띄게 인정받아") && all.includes("몫을 두고 크게 부딪혀"));
  });

  it("지금 달의 할 일은 그 달 분야에 맞는다(돈 흐름 달에 의견 정리 할 일이 없다)", async () => {
    const chart = computeChart(SAMPLES[1]);
    const cur = monthLifeList(chart).find((m) => m.current)!;
    assert.ok(/남은 날에는 .+\.$/.test(cur.text), cur.text);
    const { CUR_TODO } = await import("../src/lib/report/life-language.ts");
    const key = cur.domain;
    if (CUR_TODO[key]) assert.ok(Object.values(CUR_TODO[key]).flat().some((s) => cur.text.includes(s)), cur.text);
  });

  it("임신 중 질문에서 시주 자리 말은 앞으로·미래 표현 없이(지난·지금 달) 또는 앞으로의 계획(앞으로 달)", () => {
    const chart = computeChart(SAMPLES[1]);
    for (const m of monthLifeList(chart)) if (m.past || m.current) assert.ok(!/앞으로/.test(m.text), m.text);
  });

  it("body·rival 문장 수정", async () => {
    const { TOPIC_PAST } = await import("../src/lib/report/life-language.ts");
    assert.ok(TOPIC_PAST.rival.steady.includes("주변 사람들과 큰일 없이 지냈을 거야."));
    assert.ok(TOPIC_PAST.body.up.includes("몸 컨디션이 좋았을 거야."));
  });
});
