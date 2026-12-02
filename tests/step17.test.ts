import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { yearGanzhi } from "../src/lib/saju/analysis/tables.ts";
import { checkDepth } from "../src/lib/report/audit-depth.ts";
import { buildTimingPlan, ageInYear, daewoonStartLabel } from "../src/lib/report/timing-plan.ts";
import { mergeEvidenceLines } from "../src/lib/report/evidence-lines.ts";
import { formatMaterialsForPrompt, materialsForChapter } from "../src/lib/report/materials.ts";
import { outlineFor } from "../src/lib/ai/section-outlines.ts";
import { buildSectionUserPrompt, SYSTEM_PROMPT } from "../src/lib/ai/prompts.ts";
import { traitBlockForPrompt } from "../src/lib/report/trait-owners.ts";
import { SECTION_JOBS } from "../src/lib/ai/sections.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";
import { META_RULE_LEAK, ENGINE_LEAK } from "../src/lib/ai/forbidden-phrases.ts";
import { stripDisallowedMonths } from "../src/lib/report/month-policy.ts";
import { YEAR_TEN_GOD_THEMES } from "../src/lib/saju/preview.ts";
import type { CoreInsight } from "../src/lib/ai/types.ts";

/* 합성 입력 — 실제 인물과 무관 */
const BASE: ComputeInput = {
  name: "합성",
  gender: "M",
  calendar: "solar",
  year: 1994,
  month: 5,
  day: 25,
  hour: 14,
  minute: 0,
  concern: "일",
  question: "새로운 직장에 가는 게 좋을까?",
  maritalStatus: "single",
  asOf: "2026-12-02T12:00:00+09:00",
};

const MARRIED: ComputeInput = { ...BASE, gender: "F", month: 11, day: 3, concern: "가족", question: "자녀가 생길 시기", maritalStatus: "married" };
const run = (chart: ReturnType<typeof computeChart>, secs: Record<string, string>) => checkDepth(chart, secs, { partial: true });
const codes = (f: { code: string }[]) => f.map((x) => x.code);

describe("17차 ① 나이 기준 통일", () => {
  it("본문 연도별 나이는 연도 차만으로 정해지고, 대운 시작 해도 같다", () => {
    const chart = computeChart(BASE);
    for (const d of chart.daewoon) {
      const y = Number((d.startDate ?? `${d.startYear}`).slice(0, 4));
      assert.equal(ageInYear(chart, y), chart.age + (y - 2026));
    }
    assert.equal(ageInYear(chart, 2029) - ageInYear(chart, 2028), 1);
  });
  it("대운 시작은 나이 없이 연월로 말한다(근거 머리말·전망 문장)", () => {
    const chart = computeChart(BASE);
    const d = chart.daewoon.find((x) => Number((x.startDate ?? "").slice(0, 4)) > 2026)!;
    const y = Number(d.startDate!.slice(0, 4));
    assert.equal(daewoonStartLabel(chart, y), `${y}년 ${Number(d.startDate!.slice(5, 7))}월`);
    const items = materialsForChapter(chart, "daewoon").items.filter((e) => e.key.startsWith("daeun:"));
    for (const e of items) assert.ok(!/\d+세 무렵부터/.test(e.plain), e.plain.slice(0, 40));
    assert.ok(items.some((e) => e.plain.includes(`${y}년 ${Number(d.startDate!.slice(5, 7))}월부터 10년 대운은`)));
  });
  it("감사: 본문의 연도-나이 쌍끼리 나이 차가 연도 차와 다르면 치명", () => {
    const chart = computeChart(BASE);
    const bad = run(chart, { career: "## 직업·성취운\n\n2028년(33살 무렵)은 기회가 열려. 2029년(35살 무렵)은 자리가 커져." });
    assert.ok(codes(bad).includes("연도·나이 쌍 불일치"));
    const ok = run(chart, { career: "## 직업·성취운\n\n2028년(34살 무렵)은 기회가 열려. 2029년(35살 무렵)은 자리가 커져." });
    assert.ok(!codes(ok).includes("연도·나이 쌍 불일치"));
  });
  it("감사: '지금 32세'처럼 현재 나이는 앞 문장의 다른 연도와 대조하지 않는다", () => {
    const chart = computeChart(BASE);
    const f = run(chart, { money: `## 재물운\n\n2033년에는 더 크게 넓어져. 지금 ${chart.age}세는 기초를 놓기에 좋은 나이야.` });
    assert.ok(!codes(f).includes("나이 불일치"));
  });
});

describe("17차 ② 간지는 코드 값만", () => {
  it("연·월 간지가 코드와 다르면 치명", () => {
    const chart = computeChart(BASE);
    const g = yearGanzhi(2027);
    const real = `${g.stem}${g.branch}`;
    const wrongYear = real === "戊申" ? "丁亥" : "戊申";
    assert.ok(codes(run(chart, { answer: `## 아씨에게 물은 한 가지\n\n📜 근거: 2027년(${wrongYear})은 좋아.` })).includes("간지 불일치"));
    assert.ok(!codes(run(chart, { answer: `## 아씨에게 물은 한 가지\n\n📜 근거: 2027년(${real})은 좋아.` })).includes("간지 불일치"));
    const m = chart.monthly.find((x) => x.ym === "2027-08")!;
    const realM = `${m.stem}${m.branch}`;
    const wrongM = realM === "丁亥" ? "戊申" : "丁亥";
    assert.ok(codes(run(chart, { answer: `## 아씨에게 물은 한 가지\n\n📜 근거: 2027년 8월(${wrongM})은 좋아.` })).includes("간지 불일치"));
    assert.ok(!codes(run(chart, { answer: `## 아씨에게 물은 한 가지\n\n📜 근거: 2027년 8월(${realM})은 좋아.` })).includes("간지 불일치"));
  });
  it("프롬프트에 재료에 없는 간지를 쓰지 말라는 규칙이 있다", () => {
    assert.match(SYSTEM_PROMPT, /재료에 없는 간지를 새로 만들어/);
    assert.match(SYSTEM_PROMPT, /가장 좋은 달\/가장 환한 달/);
    assert.match(SYSTEM_PROMPT, /"내 편"은 나와 같은 기운\(비겁\) 하나만/);
    assert.match(SYSTEM_PROMPT, /받쳐 주는 기운/);
  });
});

describe("17차 ③ 달의 좋고 나쁨 일치", () => {
  it("좋은 쪽 달을 나쁘게, 조심할 달을 좋게 쓰면 치명", () => {
    const chart = computeChart(MARRIED);
    const plan = buildTimingPlan(chart);
    const a = analysisOf(chart);
    const ym = plan.chapters.love.months[0];
    assert.ok(ym);
    const tag = a.monthTags.find((t) => t.ym === ym)!.tag;
    assert.notEqual(tag, "주의");
    const t = `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;
    assert.ok(codes(run(chart, { love: `## 부부 애정운\n\n${t}에는 배우자와 거리가 생기고 서로 엇갈려.` })).includes("달 평가 불일치"));
    assert.ok(!codes(run(chart, { love: `## 부부 애정운\n\n${t}에는 배우자와 한층 가까워져.` })).includes("달 평가 불일치"));
  });
  it("달·해를 넘길 때 좋은 시기/조심할 시기를 같이 준다", () => {
    const chart = computeChart(MARRIED);
    const t = formatMaterialsForPrompt(chart, "love");
    assert.match(t, /\d월\((?:좋은|조심할|쉬어 가는) 시기\)/);
  });
  it("기혼 부부 애정운의 '서로 멀어지는 해와 달' 소제목은 조심 시기를 배정받았을 때만 둔다", () => {
    const chart = computeChart(MARRIED);
    const heads = outlineFor("love", true, chart).items.map((x) => x.heading);
    const plan = buildTimingPlan(chart);
    const caution = Object.values(plan.chapters.love.futureNotes ?? {}).includes("caution");
    assert.equal(heads.includes("서로 멀어지는 해와 달"), caution);
    assert.equal(heads.includes("가까워지는 때"), !caution);
    // 차트를 안 주면 기본 개요 그대로
    assert.ok(outlineFor("love", true).items.some((x) => x.heading === "서로 멀어지는 해와 달"));
  });
});

describe("17차 P1 질문 분야 장 시기", () => {
  it("직업이 질문이면 직업·성취운의 '움직이는 시기' 소제목은 '나에게 맞는 일터와 역할'로 바뀐다", () => {
    const chart = computeChart(BASE);
    const heads = outlineFor("career", false, chart).items.map((x) => x.heading);
    assert.ok(heads.includes("나에게 맞는 일터와 역할"));
    assert.ok(!heads.includes("움직이는 시기"));
    const other = computeChart({ ...BASE, question: "돈을 모을 수 있을까?", concern: "돈" });
    assert.ok(outlineFor("career", false, other).items.some((x) => x.heading === "움직이는 시기"));
    assert.ok(outlineFor("money", false, other).items.some((x) => x.heading === "돈이 모이는 구조와 관리"));
  });
  it("질문 장이 아닌 장에는 질문 시기 결론 문자열(조심할 달 포함)이 가지 않는다", () => {
    const chart = computeChart(BASE);
    const core = {
      oneLine: "x",
      keywords: ["a", "b", "c"],
      strength: "weak",
      usefulElement: "금",
      yearThemes: [],
      months: [],
      peakMoneyYm: null,
      cautionYms: ["2027-02", "2027-05"],
      questionTiming: "최적 2027년 8월, 차선 2027년 9월, 조심할 달 2027년 2월·2027년 5월은 결정 보류",
    } as unknown as CoreInsight;
    const ilju = getIljuProfile(chart.ilju);
    const career = buildSectionUserPrompt({ chart, core, ilju, previewText: "", job: SECTION_JOBS.find((j) => j.jobId === "career")! });
    assert.ok(!career.includes("조심할 달 2027년 2월"));
    assert.ok(!career.includes("질문 시기 결론("));
    const ans = buildSectionUserPrompt({ chart, core, ilju, previewText: "", job: SECTION_JOBS.find((j) => j.jobId === "answer_futureLetters")! });
    assert.ok(!ans.includes("조심할 달 2027년 2월"));
    assert.match(ans, /질문 시기 결론\(질문 분류에 맞춰 코드가 정함\)/);
  });
  it("배정 밖 달이 든 문장은 문장째 지운다(깨진 문장이 남지 않는다)", () => {
    const chart = computeChart(BASE);
    const out = stripDisallowedMonths("반대로 조심할 달은 2027년 2월과 5월이야. 이 두 달에는 미뤄 둬. 그래도 서두르지 마.", chart, "career");
    assert.equal(out, "그래도 서두르지 마.");
  });
});

describe("17차 ④ 작성 지시 누출", () => {
  it("다른 장·분량을 말하는 문장은 규칙 문장 누출", () => {
    for (const t of ["다른 장에서 더 깊이 다루니 여기서는 짧게만 말할게.", "여기서는 짧게만 볼게.", "이 장에서는 흐름을 봐."]) {
      assert.ok(META_RULE_LEAK.some((re) => { re.lastIndex = 0; return re.test(t); }), t);
    }
  });
  it("성격 특성 안내는 다른 장을 가리키지 않는다", () => {
    const chart = computeChart(BASE);
    const t = traitBlockForPrompt(chart, ["money", "love", "marriage"]).join("\n");
    assert.ok(/특성 '.+': 이 장에서는 쓰지 않는다. 담당 장에서만 다룬다/.test(t));
    assert.ok(!/에서 다룬다|이 맡는다|이 맡아/.test(t));
  });
  it("엔진 표현 검사는 '재료로 삼아'를 잡지 않는다", () => {
    const hit = (t: string) => ENGINE_LEAK.some((re) => { re.lastIndex = 0; return re.test(t); });
    assert.equal(hit("그 사람의 반응까지 재료로 삼으라는 거야."), false);
    assert.equal(hit("근거 재료에 적힌 대로 쓴다."), true);
  });
});

describe("17차 P3 정리", () => {
  it("사주명식풀이의 📜 근거 줄은 장 끝 1번만(합치기·감사)", () => {
    const md = ["## 사주명식풀이", "", "### 중심 글자", "본문 하나.", "📜 근거: 甲은 큰 나무야.", "", "### 균형", "본문 둘.", "📜 근거: 土가 두터워.", "", "✅ 아씨의 한마디: 쉬어."].join("\n");
    const out = mergeEvidenceLines(md);
    assert.equal(out.split("\n").filter((l) => l.startsWith("📜")).length, 1);
    assert.ok(out.indexOf("📜") < out.indexOf("✅"));
    const chart = computeChart(BASE);
    assert.ok(codes(checkDepth(chart, { myeongsik: md }, {})).includes("명식 근거 줄 중복"));
    assert.ok(!codes(checkDepth(chart, { myeongsik: out }, {})).includes("명식 근거 줄 중복"));
  });
  it("'가장 좋은/환한 달'은 질문 1순위 달이나 별점 최고 달에만", () => {
    const chart = computeChart(BASE);
    const a = analysisOf(chart);
    const plan = buildTimingPlan(chart);
    const main = chart.yearRoles.main;
    const tags = a.monthTags.filter((t) => t.ym.startsWith(`${main}-`));
    const max = Math.max(...tags.map((t) => t.star));
    const okSet = new Set([...tags.filter((t) => t.star === max).map((t) => t.ym), plan.questionMonths[0]]);
    const bad = tags.find((t) => !okSet.has(t.ym))!;
    const good = [...okSet][0];
    const fmt = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;
    assert.ok(codes(run(chart, { threeYears: `## 복기·신년운\n\n${fmt(bad.ym)}이 가장 환한 달이야.` })).includes("가장 좋은 달 오용"));
    assert.ok(!codes(run(chart, { threeYears: `## 복기·신년운\n\n${fmt(good)}이 가장 환한 달이야.` })).includes("가장 좋은 달 오용"));
  });
  it("배우자 성별 단정 감사는 '알아내·받아내'의 '아내'를 잡지 않는다", () => {
    const chart = computeChart(BASE);
    assert.ok(!codes(run(chart, { career: "## 직업·성취운\n\n문제를 잡아내고 쏟아내는 방식이야." })).includes("배우자 성별 단정"));
    assert.ok(codes(run(chart, { career: "## 직업·성취운\n\n아내와 상의해." })).includes("배우자 성별 단정"));
  });
  it("연도 서술은 '~하는 해가 돼'로 통일한다(미리보기 문구 포함)", () => {
    for (const t of Object.values(YEAR_TEN_GOD_THEMES)) assert.ok(!/해야[.\s]/.test(t) || /해야 (?:한|해)/.test(t), t);
  });
  it("강약 근거 문장은 나를 돕는 힘을 '받쳐 주는 기운'이라 하고 '내 편'이라 부르지 않는다", () => {
    const chart = computeChart(BASE);
    const e = analysisOf(chart).evidenceIndex["strength"];
    assert.match(e.plain, /받쳐 주는 기운\(나를 돕는 도움·배움 기운\)/);
    assert.ok(!/내 편\(나와 같은 기운과/.test(e.plain), e.plain);
  });
});
