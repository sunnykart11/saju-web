/* 마무리 3가지: 오행 약함·몸 설명 방향, 두 해 별점 기준, '말 꺼내기' 조언 계열 최대 3개 장 */
process.env.MOCK_AI = "1";
process.env.MOCK_AI_FAST = "1";

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { adviceThemePlan, SPEAK_FAMILY, SPEAK_FAMILY_MAX_CHAPTERS, THEME_MAX_CHAPTERS } from "../src/lib/report/advice-themes.ts";
import { bodyTemperature, weakGuide } from "../src/lib/report/materials.ts";
import { yearStarsOf, yearDirectionsOf } from "../src/lib/report/year-tone.ts";
import { elementBody } from "../src/lib/saju/analysis/structures.ts";

const BASE: ComputeInput = {
  name: "합성", gender: "F", calendar: "solar", year: 1990, month: 6, day: 15, hour: 10, minute: 0,
  concern: "돈", question: "돈을 모을 수 있을까?", maritalStatus: "single", asOf: "2026-12-02T12:00:00+09:00",
};

describe("조언 주제 배정", () => {
  it("말 꺼내기 계열은 계열 전체로 최대 3개 장, 주제마다 최대 2개 장, 장마다 2개 주제", () => {
    const plan = adviceThemePlan();
    const fam = Object.entries(plan).filter(([, ts]) => (ts ?? []).some((t) => SPEAK_FAMILY.includes(t))).map(([c]) => c);
    assert.ok(fam.length <= SPEAK_FAMILY_MAX_CHAPTERS, `말 꺼내기 계열 ${fam.length}개 장: ${fam.join(",")}`);
    const per: Record<string, number> = {};
    for (const [, ts] of Object.entries(plan)) {
      assert.equal((ts ?? []).length, 2);
      for (const t of ts ?? []) per[t] = (per[t] ?? 0) + 1;
    }
    for (const [t, n] of Object.entries(per)) assert.ok(n <= THEME_MAX_CHAPTERS, `${t}: ${n}개 장`);
  });
});

describe("몸의 온도와 약한 기운의 몸 설명", () => {
  it("물이 약한 여름생은 '차가워진다'가 아니라 '열이 쌓인다', 겨울생 화는 차다", () => {
    assert.ok(elementBody("수", "午").includes("열이 쌓이"));
    assert.ok(!elementBody("수", "午").includes("차가워"));
    assert.ok(elementBody("수", "子").includes("차가워"));
    assert.ok(elementBody("화", "子").includes("차고"));
    const summer = computeChart({ ...BASE });
    const t = bodyTemperature(summer);
    assert.equal(t, "hot");
    assert.ok(weakGuide("수", summer).includes("열이 쌓이"));
  });
});

describe("두 해 별점 기준", () => {
  it("연도 요약의 전체 톤이 칸을 정한다(기회 4~5·평온 3~4·혼재 2~3·조심 1~2)", () => {
    const range: Record<string, [number, number]> = { 기회: [4, 5], 평온: [3, 4], 혼재: [2, 3], 조심: [1, 2] };
    for (const y of [1972, 1985, 1990, 1998, 2003]) {
      const chart = computeChart({ ...BASE, year: y });
      for (const yr of [chart.yearRoles.review, chart.yearRoles.main, chart.yearRoles.main + 1, chart.yearRoles.main + 2]) {
        const d = yearDirectionsOf(chart, yr);
        if (!d) continue;
        const star = yearStarsOf(chart, yr);
        const [lo, hi] = range[d.tone];
        assert.ok(star >= lo && star <= hi, `${y}생 ${yr}년 ${d.tone} ★${star}`);
      }
    }
  });
});

describe("재료·돈 기운 낱말 교정", () => {
  it("'재료'는 밑거름으로(물건 재료는 그대로), 복기·신년의 '돈 기운'은 돈 감각으로", async () => {
    const { replaceMaterialWord, plainMoneyWordForThreeYears } = await import("../src/lib/ai/code-fixes.ts");
    assert.equal(replaceMaterialWord("그때 쌓인 피로가 너를 움직이게 하는 재료가 돼. 2027년은 그 재료를 들고 방향을 정해."), "그때 쌓인 피로가 너를 움직이게 하는 밑거름이 돼. 2027년은 그 밑거름을 들고 방향을 정해.");
    assert.equal(replaceMaterialWord("설비를 들이고 재료를 사 두는 순간이야."), "설비를 들이고 재료를 사 두는 순간이야.");
    assert.equal(plainMoneyWordForThreeYears("바탕의 돈 기운은 평균 정도라"), "바탕의 돈 감각은 평균 정도라");
  });
});

describe("배정 연도 평가문 보정", () => {
  it("평가문이 글자 그대로 없으면 그 해를 말한 첫 문장을 코드 문장으로 바꾸고, 이미 있으면 건드리지 않는다", async () => {
    const { ensureYearClauses } = await import("../src/lib/ai/code-fixes.ts");
    const c = { year: 2029, clause: "하던 일이 성과로 이어져 인정받아", sentence: "2029년(31살 무렵)에는 하던 일이 성과로 이어져 인정받아." };
    const md = "## 직업\n\n준비를 해 둬. 2029년은 성과가 눈에 띄는 해라서 기대해도 좋아. 마무리는 차분하게.\n\n✅ 아씨의 한마디: 천천히 가.";
    const out = ensureYearClauses(md, [c]);
    assert.ok(out.includes("2029년(31살 무렵)에는 하던 일이 성과로 이어져 인정받아.") && !out.includes("성과가 눈에 띄는 해라서"), out);
    assert.equal(ensureYearClauses(out, [c]), out);
    assert.equal(ensureYearClauses("연도 없는 글이야.", [c]), "연도 없는 글이야.");
  });
});

describe("오행 상생·전체 개수·점수 관용구 마무리", () => {
  it("'나무와 쇠 기운은 물을 거들어'는 치명, '쇠 기운은 물을 거들어'는 통과", async () => {
    const { checkPlan } = await import("../src/lib/report/audit-plan.ts");
    const chart = computeChart(BASE);
    const run = (t: string) => {
      const out: string[] = [];
      checkPlan(chart, { gaewoon: `## 개운법\n\n${t}` }, (_s, code) => out.push(code), true);
      return out.includes("오행 상생 오류");
    };
    assert.equal(run("나무와 쇠 기운은 물을 거들어 주니 초록 식물을 곁에 둬도 괜찮아."), true);
    assert.equal(run("쇠 기운은 물을 거들어 주니 흰색 소품을 곁에 둬."), false);
  });
  it("'흙 기운이 겉에 세 글자'는 전체 개수일 때 '사주 전체에'로, 점수 관용구가 잘린 문장은 이어 붙인다", async () => {
    const { fixCountClaims, replaceScoreIdioms } = await import("../src/lib/ai/code-fixes.ts");
    const facts = { stemCount: 4, stemByEl: { 흙: 2 }, daewoonCount: 8, elementTotal: { 흙: 3 } };
    assert.ok(fixCountClaims("흙 기운이 겉에 세 글자나 몰려 있어서 무거워.", facts).includes("흙 기운이 사주 전체에 세 글자나"));
    assert.equal(fixCountClaims("흙 기운이 겉에 두 글자나 있어서 무거워.", facts), "흙 기운이 겉에 두 글자나 있어서 무거워.");
    assert.equal(replaceScoreIdioms("그 자체로 점수를 크게 따."), "그 자체로 마음을 크게 얻어.");
    assert.equal(replaceScoreIdioms("점수를 크게 따고 싶어."), "마음을 크게 얻고 싶어.");
  });
});

describe("고민 칩 인용·양인·편인 오탐", () => {
  it("질문이 없을 때 고민 칩을 따옴표로 인용한 문장은 지운다", async () => {
    const { stripChipQuotes } = await import("../src/lib/ai/code-fixes.ts");
    assert.equal(stripChipQuotes("앞 문장이야. 지금 네가 마음에 두고 온 건 '방향'이라는 주제야. 뒤 문장이야.", "방향"), "앞 문장이야. 뒤 문장이야.");
    assert.equal(stripChipQuotes("방향이 흔들릴 때는 쉬어 가.", "방향"), "방향이 흔들릴 때는 쉬어 가.");
  });
  it("'양인지'·'약한 편인 네게는'은 전문어가 아니다", async () => {
    const { findBodyJargon } = await import("../src/lib/ai/forbidden-phrases.ts");
    assert.deepEqual(findBodyJargon("힘이 약한 편인 네게는 도움이 필요해."), []);
    const { checkDepth } = await import("../src/lib/report/audit-depth.ts");
    const chart = computeChart(BASE);
    const f = checkDepth(chart, { daewoon: "## 대운\n\n감당할 만한 양인지 먼저 따져 봐." }, { partial: true });
    assert.ok(!f.some((x) => x.code === "계산 없는 신살"));
  });
});

describe("최종 배치 판정 반영(오탈자·작성 과정·편지 같은 해)", () => {
  it("'어른들게'→'어른들께', '구체해지'→'구체화되'", async () => {
    const { fixCommonTypos } = await import("../src/lib/report/typos.ts");
    assert.equal(fixCommonTypos("어른들게 하기 어려운 이야기가 구체해지는 해야."), "어른들께 하기 어려운 이야기가 구체화되는 해야.");
  });
  it("작성 과정 말은 문장째 지우고, 편지는 같은 문장의 연도와 '올해'를 섞지 않는다", async () => {
    const { stripProcessLeaks, fixLetterSameYear } = await import("../src/lib/ai/code-fixes.ts");
    for (const s of ["이런 기질은 장마다 되풀이해 말하지 않고 담당 장에서만 풀어 쓸 거야.", "흙 기운 얘기는 빼고, 몸이 쉽게 지치니까 쉬어.", "자세한 이야기는 곧 이어서 해 줄게.", "이어서 '사주명식풀이'에서 글자 하나하나 짚어 줄게."]) {
      assert.equal(stripProcessLeaks(`앞이야. ${s} 뒤야.`), "앞이야. 뒤야.", s);
    }
    assert.equal(fixLetterSameYear("2027년에 맞춰 둔 사람들이 올해 길을 열어 줬어. 2026년은 달랐어.", 2027), "맞춰 둔 사람들이 올해 길을 열어 줬어. 2026년은 달랐어.");
  });
  it("'불 기운은 그 쇠를 보조해 주는 쪽'은 오행 상생 오류", async () => {
    const { checkPlan } = await import("../src/lib/report/audit-plan.ts");
    const chart = computeChart(BASE);
    const out: string[] = [];
    checkPlan(chart, { gaewoon: "## 개운법\n\n불 기운은 그 쇠를 보조해 주는 쪽이라 해롭지 않아." }, (_s, c) => out.push(c), true);
    assert.ok(out.includes("오행 상생 오류"));
  });
});
