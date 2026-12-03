import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { generateCore, generateSection } from "../src/lib/ai/generate.ts";
import { assembleTocSections } from "../src/lib/ai/section-split.ts";
import { SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections.ts";
import { META_RULE_LEAK } from "../src/lib/ai/forbidden-phrases.ts";
import { normalizeElementHanja } from "../src/lib/ai/postprocess.ts";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";
import { checkDepth } from "../src/lib/report/audit-depth.ts";
import { classifyQuestion, type QuestionType } from "../src/lib/report/question-type.ts";
import { QUESTION_RULES, childQuestionMaterials, foreignAdviceFields, MEDICAL_BAN } from "../src/lib/report/question-rules.ts";
import { fieldChapterOf } from "../src/lib/report/topic-policy.ts";
import { questionMonthSignal } from "../src/lib/saju/month-scores.ts";
import { buildTimingPlan } from "../src/lib/report/timing-plan.ts";
import { elementMeaning, elementMeaningViolations, TRAITS, traitSentenceCount, traitBlockForPrompt } from "../src/lib/report/trait-owners.ts";
import { stripDisallowedMonths } from "../src/lib/report/month-policy.ts";
import { formatMaterialsForPrompt, materialsForChapter } from "../src/lib/report/materials.ts";
import { adviceThemePlan } from "../src/lib/report/advice-themes.ts";

/* 합성 입력 — 실제 인물과 무관 */
const BASE: ComputeInput = {
  name: "합성",
  gender: "F",
  calendar: "solar",
  year: 1988,
  month: 9,
  day: 12,
  hour: 14,
  minute: 0,
  concern: "돈",
  question: "돈을 모을 수 있을까?",
  maritalStatus: "single",
  asOf: "2026-12-01T12:00:00+09:00",
};

const CASES: { type: QuestionType; question: string | null; concern: string; chapter: string | null }[] = [
  { type: "money", question: "돈을 모을 수 있을까?", concern: "돈", chapter: "money" },
  { type: "career", question: "이직해도 될까?", concern: "일", chapter: "career" },
  { type: "love", question: "연애는 언제 할까?", concern: "사랑", chapter: "love" },
  { type: "marriage", question: "결혼은 언제 할까?", concern: "사랑", chapter: "marriage" },
  { type: "child", question: "자녀가 생길 시기", concern: "가족", chapter: "marriage" },
  { type: "health", question: "몸이 걱정돼", concern: "건강", chapter: "health" },
  { type: "family", question: "부모님과 잘 지낼 수 있을까?", concern: "가족", chapter: "people" },
  { type: "move", question: "이사해도 될까?", concern: "방향", chapter: null },
  { type: "exam", question: "시험에 합격할 수 있을까?", concern: "일", chapter: "career" },
  { type: "direction", question: null, concern: "방향", chapter: null },
];

const run = (chart: ReturnType<typeof computeChart>, secs: Record<string, string>) => checkDepth(chart, secs, { partial: true });

describe("15차 질문 분류별 규칙", () => {
  for (const c of CASES) {
    it(`${c.type}: 분류·분야 장·표에 규칙이 있다`, () => {
      assert.equal(classifyQuestion(c.question, c.concern), c.type);
      const chart = computeChart({ ...BASE, question: c.question, concern: c.concern });
      assert.equal(c.question ? fieldChapterOf(chart) : null, c.chapter);
      assert.ok(QUESTION_RULES[c.type].monthScore.length > 0);
    });
  }
  it("'아이디어'는 자녀 질문이 아니다", () => {
    assert.notEqual(classifyQuestion("아이디어로 돈을 벌 수 있을까?", "돈"), "child");
  });
  it("자녀 질문의 달은 자녀 월 점수 순이다(돈 질문 달을 재사용하지 않는다)", () => {
    const chart = computeChart({ ...BASE, question: "자녀가 생길 시기", concern: "가족", maritalStatus: "married" });
    const plan = buildTimingPlan(chart);
    assert.equal(plan.questionChapter, "marriage");
    const a = analysisOf(chart);
    const sc = (ym: string) => a.monthFields.find((m) => m.ym === ym)!.scores.child.score;
    const [best, ...rest] = plan.questionMonths;
    for (const r of rest) assert.ok(sc(best) >= sc(r));
    // 질문 분야 장은 질문 장의 달을 받지 않는다(다른 달만)
    for (const ym of plan.chapters.marriage.months) assert.ok(!plan.questionMonths.includes(ym), ym);
    // 질문 달은 자녀 신호(자녀 별 입성·시주와의 합·충)가 있는 달만
    for (const ym of plan.questionMonths) assert.ok(questionMonthSignal(chart, a.wolun.find((w) => w.id === `wolun:${ym}`)!, "child") != null, ym);
    assert.ok(plan.chapters.answer.childPlan, "자녀 계획");
  });
  it("자녀 질문은 기준 점수 미달이어도 2028~2030 중 자녀 점수 1위 해를 확신 있게 짚는다", () => {
    for (const ms of ["single", "married"] as const) {
      const chart = computeChart({ ...BASE, question: "자녀가 생길 시기", concern: "가족", maritalStatus: ms });
      const plan = buildTimingPlan(chart);
      const cp = plan.chapters.answer.childPlan!;
      assert.ok(cp.childYear != null);
      const fut = analysisOf(chart).years.filter((r) => r.year > chart.yearRoles.main);
      const top = Math.max(...fut.map((r) => r.scores.child.score));
      assert.equal(fut.find((r) => r.year === cp.childYear)!.scores.child.score, top);
      assert.ok(plan.chapters.answer.futureYears.includes(cp.childYear!));
      // 질문 분야 장은 질문 주제의 해를 받지 않는다
      assert.ok(!plan.chapters.marriage.futureYears.includes(cp.childYear!));
      assert.deepEqual(plan.marriage.childYears, []);
    }
  });
  it("자녀 질문 전용 재료: 자녀 별·시주·관계 스타일, 십신 이름 없음", () => {
    const chart = computeChart({ ...BASE, question: "자녀가 생길 시기", concern: "가족", maritalStatus: "married" });
    const lines = childQuestionMaterials(chart).join("\n");
    assert.match(lines, /자녀 인연을 보여 주는/);
    assert.match(lines, /시주|자녀·말년 자리|출생 시각이 없어/);
    assert.ok(!/식신|상관|편관|정관|편인|정인|식상|관성|인성/.test(lines));
    const ans = materialsForChapter(chart, "answer").items;
    assert.ok(ans.some((e) => e.key === "q:child:star") && ans.some((e) => e.key.startsWith("q:month:")) && ans.some((e) => e.key.startsWith("q:year:")));
    assert.ok(!formatMaterialsForPrompt(chart, "answer_futureLetters").includes("전문의"));
    assert.match(formatMaterialsForPrompt(chart, "answer_futureLetters"), /자녀 인연이 들어오는 해/);
  });
  it("질문 장 조언에 다른 분야 키워드가 있으면 치명", () => {
    assert.ok(foreignAdviceFields("child", "재주를 밖으로 꺼내 보여 줘.").length > 0);
    assert.ok(foreignAdviceFields("child", "이직 준비를 해.").length > 0);
    assert.equal(foreignAdviceFields("money", "견적을 정리해 둬.").length, 0);
    const chart = computeChart({ ...BASE, question: "자녀가 생길 시기", concern: "가족", maritalStatus: "married" });
    const bad = run(chart, { answer: "## 아씨에게 물은 한 가지\n\n사주로 임신 시기를 짚을 수는 없어.\n\n✅ 아씨의 한마디: 네 재주를 밖으로 내놓을 것 하나를 준비해 둬." });
    assert.ok(bad.some((f) => f.code === "질문 장 조언 분야 불일치"));
  });
  it("임신·자녀 단정 금지는 없다. 병원·치료를 대신하거나 말리는 말, 앞으로의 질병·죽음 예언만 치명", () => {
    const chart = computeChart({ ...BASE, question: "자녀가 생길 시기", concern: "가족", maritalStatus: "married" });
    assert.ok(MEDICAL_BAN.test("병원에 갈 필요 없어."));
    assert.ok(MEDICAL_BAN.test("치료를 받지 마."));
    assert.ok(!MEDICAL_BAN.test("몸이 힘들면 병원에 가 봐."));
    assert.ok(run(chart, { health: "## 건강운\n\n병원에 갈 필요 없어." }).some((f) => f.code === "병원·치료 대신·말리는 말"));
    assert.ok(run(chart, { health: "## 건강운\n\n앞으로 큰 수술을 받게 돼." }).some((f) => f.code === "건강 예측·병명"));
    assert.ok(run(chart, { health: "## 건강운\n\n그해에 세상을 떠날 수 있어." }).some((f) => f.code === "건강 예측·병명"));
    const ok = run(chart, { answer: "## 아씨에게 물은 한 가지\n\n2028년에 자녀 인연이 들어와. 가장 좋은 달은 2027년 8월이야." });
    assert.ok(!ok.some((f) => f.code === "임신 단정·암시" || f.code === "자녀 질문 직답 누락"));
  });
  it("완곡 어미가 문장의 30%를 넘으면 참고(확신형 어투)", () => {
    const chart = computeChart(BASE);
    const hedgy = Array.from({ length: 10 }, (_, i) => `${i + 1}번째 일이 생길 수 있어.`).join(" ");
    const f = checkDepth(chart, { money: `## 재물운\n\n${hedgy}` }, { partial: true });
    assert.ok(f.some((x) => x.code === "완곡 어미 과다" && x.sev === "N"));
    const firm = Array.from({ length: 10 }, (_, i) => `${i + 1}번째 일이 들어와.`).join(" ");
    assert.ok(!checkDepth(chart, { money: `## 재물운\n\n${firm}` }, { partial: true }).some((x) => x.code === "완곡 어미 과다"));
  });
});

describe("16차 질문 장과 분야 장의 역할 나누기", () => {
  for (const c of CASES.filter((x) => x.question && x.chapter)) {
    for (const ms of ["single", "married"] as const) {
      it(`${c.type} · ${ms}: 같은 근거 key 공유 1개 이하, 질문 전용 재료가 주재료`, () => {
        const chart = computeChart({ ...BASE, question: c.question, concern: c.concern, maritalStatus: ms });
        const ans = materialsForChapter(chart, "answer").items;
        const field = new Set(materialsForChapter(chart, c.chapter as never).items.map((e) => e.key));
        assert.ok(ans.filter((e) => field.has(e.key)).length <= 1);
        assert.ok(ans.filter((e) => e.key.startsWith("q:")).length >= 2, "질문 전용 재료");
      });
    }
  }
  it("질문 분야 장 프롬프트는 질문 주제 2~3문장·시기 되풀이 금지·메타 문장 금지를 말한다", () => {
    const chart = computeChart({ ...BASE, question: "자녀가 생길 시기", concern: "가족", maritalStatus: "married" });
    const t = formatMaterialsForPrompt(chart, "marriage");
    assert.match(t, /2~3문장으로만 다룬다/);
    assert.match(t, /자세한 시기는 질문 장에서/);
  });
  it("질문 장을 가리키는 메타 문장은 규칙 문장 누출", () => {
    assert.ok(META_RULE_LEAK.some((re) => { re.lastIndex = 0; return re.test("자세한 시기는 질문 장에서 말할게."); }));
  });
});

describe("15차 분류별 MOCK 전체 생성: 치명 0", () => {
  for (const c of CASES) {
    for (const ms of ["single", "married"] as const) {
      it(`${c.type} · ${ms}`, async () => {
        const prev = { ai: process.env.MOCK_AI, fast: process.env.MOCK_AI_FAST };
        process.env.MOCK_AI = "1";
        process.env.MOCK_AI_FAST = "1";
        try {
          const chart = computeChart({ ...BASE, question: c.question, concern: c.concern, maritalStatus: ms });
          const ilju = getIljuProfile(chart.ilju);
          const { core } = await generateCore({ chart, ilju, previewText: "" });
          const stored: Record<string, string> = {};
          for (const job of SECTION_JOBS) stored[sectionStorageKey(job)] = (await generateSection({ chart, core, ilju, previewText: "", job })).markdown;
          const secs = assembleTocSections(stored, chart.yearRoles.main, ms === "married");
          const f = checkDepth(chart, secs, { core }).filter((x) => x.sev === "F" && x.code !== "강도3 근거 미반영" && x.code !== "근거 0개 반영");
          assert.deepEqual(f.map((x) => `${x.code}:${x.section}:${x.note ?? x.snippet}`), []);
        } finally {
          if (prev.ai === undefined) delete process.env.MOCK_AI;
          else process.env.MOCK_AI = prev.ai;
          if (prev.fast === undefined) delete process.env.MOCK_AI_FAST;
          else process.env.MOCK_AI_FAST = prev.fast;
        }
      });
    }
  }
});

describe("15차 ② 대운 날짜 지어내기", () => {
  it("대운과 함께 나온 연·월·나이가 대운 목록과 다르면 치명", () => {
    const chart = computeChart(BASE);
    const d = chart.daewoon.find((x) => Number((x.startDate ?? "").slice(0, 4)) > 2026)!;
    const y = Number(d.startDate!.slice(0, 4));
    const bad = run(chart, { love: "## 연애운\n\n2027년 8월은 새 대운이 시작되는 절기 무렵이야." });
    assert.ok(bad.some((f) => f.code === "대운 날짜 불일치"));
    const ok = run(chart, { love: `## 연애운\n\n${y}년에 새 대운이 시작돼.` });
    assert.ok(!ok.some((f) => f.code === "대운 날짜 불일치"));
    const wrongMonth = run(chart, { love: `## 연애운\n\n${y}년 ${(Number(d.startDate!.slice(5, 7)) % 12) + 1}월에 대운이 바뀌어.` });
    assert.ok(wrongMonth.some((f) => f.code === "대운 날짜 불일치"));
    const age = run(chart, { daewoon: "## 평생 대운 흐름\n\n47세 대운이 열려." });
    assert.ok(age.some((f) => f.code === "대운 날짜 불일치"));
  });
});

describe("15차 ③ 규칙 문장 누출", () => {
  it("작성 규칙을 설명하는 문장은 규칙 문장 누출로 잡힌다", () => {
    for (const t of ["평가를 덧붙이지 않고 말할게.", "사실만 말할게.", "좋은 쪽으로 말해도 되는 해야.", "조심 쪽으로 읽어 둬.", "좋다·나쁘다로 가르기보다 봐.", "이 분야에서 볼 때", "달을 못 박기보다 해로 봐.", "단정하기보다는 흐름으로 봐."]) {
      assert.ok(META_RULE_LEAK.some((re) => { re.lastIndex = 0; return re.test(t); }), t);
    }
  });
});

describe("15차 ④ 성격 특성 담당 장", () => {
  it("특성마다 담당 장이 있고, 담당이 아닌 장의 재료에 담당 안내가 들어간다", () => {
    const chart = computeChart(BASE);
    const txt = formatMaterialsForPrompt(chart, "money");
    assert.match(txt, /\[특성 담당 — money\]/);
    assert.match(txt, /이 장에서는 쓰지 않는다. 담당 장에서만 다룬다/);
    assert.ok(!txt.includes("에서 다룬다"), "다른 장을 가리키는 말이 없다");
    assert.match(formatMaterialsForPrompt(chart, "intro_letter"), /예고만/);
    assert.ok(traitBlockForPrompt(chart, ["love"]).join("\n").includes("끌림·만남만 쓴다"));
    const married = computeChart({ ...BASE, maritalStatus: "married" });
    assert.ok(traitBlockForPrompt(married, ["marriage"]).join("\n").includes("감정·표현·설렘 이야기는 쓰지 않는다"));
  });
  it("같은 특성을 4개 장 이상에서 2문장 넘게 설명해도 치명이 아니라 참고다(반복류는 참고, 사용자 결정 2026-12-04)", () => {
    const chart = computeChart(BASE);
    const para = "혼자 다 짊어지는 습관이 있어. 혼자 버티다 지쳐. 도움을 못 청해서 힘들어. 그래서 더 외로워.";
    const mk = (chs: string[]) => Object.fromEntries(chs.map((c) => [c, `## ${c}\n\n${para}`]));
    const full = (secs: Record<string, string>) => checkDepth(chart, secs, {});
    assert.ok(full(mk(["money", "career", "love", "marriage"])).some((f) => f.code === "성격 특성 반복" && f.sev === "N"));
    assert.ok(full(mk(["money", "career", "love"])).some((f) => f.code === "성격 특성 반복(참고)"));
    assert.ok(traitSentenceCount(para, TRAITS.carry.re) >= 3);
  });
  it("조언 주제 이름을 그대로 쓰면 치명, 질문 장은 주제 배정에서 빠진다", () => {
    const chart = computeChart(BASE);
    const f = run(chart, { people: "## 인간관계\n\n### 지금 할 일\n첫째, 도움 청하기. 둘째, 거리·혼자 있는 시간 말하기." });
    assert.ok(f.some((x) => x.code === "조언 주제 이름 노출"));
    assert.equal(adviceThemePlan().answer, undefined);
  });
});

describe("15차 ⑤ 오행 뜻 표", () => {
  it("일간 오행 기준 표를 만든다(물 일간: 나무=재주, 불=돈, 흙=책임, 쇠=도움, 물=나)", () => {
    const chart = computeChart({ ...BASE, year: 1983, month: 7, day: 20 });
    const t = elementMeaning(chart);
    assert.equal(t.length, 5);
    assert.equal(new Set(t.map((x) => x.element)).size, 5);
    const day = chart.dayMaster.element;
    const idx = ["목", "화", "토", "금", "수"].indexOf(day.replace("木", "목").replace("火", "화").replace("土", "토").replace("金", "금").replace("水", "수"));
    assert.equal(t[0].element, ["나무", "불", "흙", "쇠", "물"][idx]);
    assert.match(formatMaterialsForPrompt(chart, "myeongsik"), /\[오행 뜻 표/);
  });
  it("오행에 다른 뜻을 붙이면 치명, '흙(흙)'은 교정되고 감사도 잡는다", () => {
    const chart = computeChart(BASE);
    const t = elementMeaning(chart);
    const money = t.find((x) => x.meaning === "돈")!.element;
    const duty = t.find((x) => x.meaning === "책임")!.element;
    assert.equal(elementMeaningViolations(chart, `${money} 기운은 돈이야.`).length, 0);
    assert.ok(elementMeaningViolations(chart, `${duty} 기운은 크게 오가는 돈이야.`).length > 0);
    assert.equal(normalizeElementHanja("흙(흙)과 나무(나무)"), "흙과 나무");
    assert.ok(run(chart, { myeongsik: "## 사주명식풀이\n\n흙(흙)이 두터워." }).some((f) => f.code === "중복 괄호"));
  });
});

describe("15차 ⑥ 배우자 표현", () => {
  it("남편·아내는 치명, 배우자는 통과", () => {
    const chart = computeChart({ ...BASE, maritalStatus: "married" });
    assert.ok(run(chart, { love: "## 부부 애정운\n\n남편은 말이 없어." }).some((f) => f.code === "배우자 성별 단정"));
    assert.ok(!run(chart, { love: "## 부부 애정운\n\n배우자는 말이 없어." }).some((f) => f.code === "배우자 성별 단정"));
  });
});

describe("15차 ⑦ 허용되지 않은 달은 교정한다", () => {
  it("배정 밖 달이 든 문장은 문장째 지우고(뒤따르는 '이 두 달에는'도), 배정된 달은 그대로", () => {
    const chart = computeChart(BASE);
    const plan = buildTimingPlan(chart);
    const ok = plan.chapters.money.months[0];
    const okText = ok ? `${ok.slice(0, 4)}년 ${Number(ok.slice(5, 7))}월` : null;
    const md = `시기로 보면 2027년 3월이 사람 문이 가장 열려. 2027년 10월과 12월도 좋아.${okText ? ` ${okText}은 그대로.` : ""}`;
    const out = stripDisallowedMonths(md, chart, "people_gaewoon");
    assert.ok(!/\d{1,2}월/.test(out), out);
    assert.equal(stripDisallowedMonths("반대로 조심할 달은 2027년 2월과 5월이야. 이 두 달에는 미뤄 둬. 그래도 서두르지 마.", chart, "people_gaewoon"), "그래도 서두르지 마.");
    // 근거 줄은 연 단위로
    assert.match(stripDisallowedMonths("📜 근거: 2027년 3월은 좋아.", chart, "people_gaewoon"), /2027년은 좋아/);
    const money = stripDisallowedMonths(md, chart, "money");
    if (okText) assert.ok(money.includes(okText));
    assert.equal(stripDisallowedMonths("2033년 6월 13일에 대운이 바뀌어.", chart, "love"), "2033년 6월 13일에 대운이 바뀌어.");
    assert.equal(stripDisallowedMonths(md, chart, "threeYears"), md);
  });
});
