import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import {
  buildGaewoon,
  GAEWOON_BY_ELEMENT,
  pickUsefulElement,
  type UsefulElementInput,
} from "../src/lib/saju/gaewoon.ts";

const asOf = "2026-11-18T03:00:00.000Z";

function baseInput(partial: Partial<ComputeInput> & Pick<ComputeInput, "year" | "month" | "day">): ComputeInput {
  return {
    name: "테스트",
    gender: "M",
    calendar: "solar",
    hour: 10,
    minute: 30,
    concern: "방향",
    question: null,
    maritalStatus: "single",
    asOf,
    ...partial,
  };
}

describe("gaewoon · usefulElement 대응표", () => {
  it("수 → 검정·남색 / 북쪽 / 1·6 / 겨울", () => {
    const g = buildGaewoon("수");
    assert.deepEqual(g.colors, ["검정", "남색"]);
    assert.deepEqual(g.directions, ["북쪽"]);
    assert.deepEqual(g.numbers, [1, 6]);
    assert.equal(g.season, "겨울");
    assert.equal(g.element, "수");
  });

  it("금 → 흰색·은색 / 서쪽 (수와 다름)", () => {
    const g = buildGaewoon("금");
    assert.ok(g.colors.includes("흰색"));
    assert.ok(g.directions.includes("서쪽"));
    assert.equal(g.numbers.includes(7), false);
  });

  it("오행 5종이 상수표에 있다", () => {
    for (const el of ["목", "화", "토", "금", "수"] as const) {
      assert.ok(GAEWOON_BY_ELEMENT[el]);
      assert.equal(buildGaewoon(el).element, el);
    }
  });
});

describe("pickUsefulElement · 조후 → 억부", () => {
  it("庚午·辛巳·庚辰·辛巳 → 수 (1단계 조후)", () => {
    // 1990-05-15 10:30 → 경진일주 테스트 사주
    const chart = computeChart(baseInput({ year: 1990, month: 5, day: 15, hour: 10, minute: 30 }));
    assert.equal(
      `${chart.pillars.year.stem}${chart.pillars.year.branch}`,
      "庚午",
    );
    assert.equal(
      `${chart.pillars.month.stem}${chart.pillars.month.branch}`,
      "辛巳",
    );
    assert.equal(
      `${chart.pillars.day.stem}${chart.pillars.day.branch}`,
      "庚辰",
    );
    assert.equal(
      `${chart.pillars.hour!.stem}${chart.pillars.hour!.branch}`,
      "辛巳",
    );
    assert.equal(chart.usefulElement, "수");
    assert.equal(chart.usefulElementReason.stage, "조후");
    assert.equal(chart.gaewoon.element, "수");
    assert.deepEqual(chart.gaewoon.colors, ["검정", "남색"]);
  });

  it("월지 子, 화 0개 → 화 (1단계 조후)", () => {
    const input: UsefulElementInput = {
      dayStem: "甲",
      monthBranch: "子",
      elementCount: { wood: 2, fire: 0, earth: 2, metal: 2, water: 2 },
      pillars: [
        { stem: "甲", branch: "子" },
        { stem: "丙", branch: "子" },
        { stem: "甲", branch: "寅" },
        { stem: "乙", branch: "亥" },
      ],
    };
    const r = pickUsefulElement(input);
    assert.equal(r.element, "화");
    assert.equal(r.reason.stage, "조후");
  });

  it("봄생·1단계 미해당 신강 → 2단계 억부(식상)", () => {
    // [년,월,일,시]. 월지 寅(봄). 일간 천간은 세지 않음. 비겁 많아 신강·인성≤비겁
    const input: UsefulElementInput = {
      dayStem: "甲",
      monthBranch: "寅",
      elementCount: { wood: 4, fire: 1, earth: 1, metal: 1, water: 1 },
      pillars: [
        { stem: "乙", branch: "卯" }, // 비겁 + 비겁
        { stem: "甲", branch: "寅" }, // 비겁 + 비겁×2(월)
        { stem: "甲", branch: "辰" }, // (일간 skip) + 재성(戊)
        { stem: "壬", branch: "子" }, // 인성 + 인성
      ],
    };
    const r = pickUsefulElement(input);
    assert.equal(r.reason.stage, "억부");
    assert.equal(r.reason.strength, "신강");
    assert.ok(r.reason.strengthScore > 0);
    assert.ok(r.reason.categoryCounts.인성 <= r.reason.categoryCounts.비겁);
    // 신강·인성≤비겁·관성 0 · 식상(0)≤재성(1) → 식상 = 화
    assert.equal(r.element, "화");
  });

  it("가을생·1단계 미해당 신약 → 2단계 억부(인성)", () => {
    // [년,월,일,시]. 월지 酉(가을). 관성·설기 많게 → 신약
    const input: UsefulElementInput = {
      dayStem: "甲",
      monthBranch: "酉",
      elementCount: { wood: 1, fire: 1, earth: 2, metal: 3, water: 1 },
      pillars: [
        { stem: "庚", branch: "申" }, // 관성 + 관성
        { stem: "辛", branch: "酉" }, // 관성 + 관성×2(월)
        { stem: "戊", branch: "辰" }, // (일간≠戊이지만 index2 stem skip) + 재성
        { stem: "甲", branch: "寅" }, // 비겁 + 비겁
      ],
    };
    const r = pickUsefulElement(input);
    assert.equal(r.reason.stage, "억부");
    assert.equal(r.reason.strength, "신약");
    assert.ok(r.reason.strengthScore <= 0);
    // 신약·관성≥3 → 인성 = 수
    assert.equal(r.element, "수");
  });

  it("乙未·己卯·辛亥·庚寅 → 금 (신약·비겁<인성)", () => {
    const chart = computeChart(
      baseInput({
        name: "테스트",
        gender: "F",
        year: 2015,
        month: 4,
        day: 5,
        hour: 5,
        minute: 0,
      }),
    );
    assert.equal(
      [chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour!]
        .map((p) => p.stem + p.branch)
        .join("·"),
      "乙未·己卯·辛亥·庚寅",
    );
    assert.equal(chart.usefulElementReason.categoryCounts.비겁, 1);
    assert.equal(chart.usefulElementReason.categoryCounts.인성, 2);
    assert.equal(chart.usefulElementReason.strength, "신약");
    assert.equal(chart.usefulElement, "금");
  });

  it("己巳·丁丑·乙酉·癸未 → 목 (신약·비겁<인성)", () => {
    const chart = computeChart(
      baseInput({
        name: "테스트",
        gender: "F",
        year: 1990,
        month: 1,
        day: 20,
        hour: 15,
        minute: 0,
      }),
    );
    assert.equal(
      [chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour!]
        .map((p) => p.stem + p.branch)
        .join("·"),
      "己巳·丁丑·乙酉·癸未",
    );
    assert.equal(chart.usefulElementReason.categoryCounts.비겁, 0);
    assert.equal(chart.usefulElementReason.categoryCounts.인성, 1);
    assert.equal(chart.usefulElementReason.strength, "신약");
    assert.equal(chart.usefulElement, "목");
  });

  it("戊戌·辛酉·癸酉·庚申 → 화 (신강·인성>비겁 → 재성 우선)", () => {
    const chart = computeChart(
      baseInput({
        name: "테스트",
        gender: "F",
        year: 2018,
        month: 10,
        day: 8,
        hour: 16,
        minute: 0,
      }),
    );
    assert.equal(
      [chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour!]
        .map((p) => p.stem + p.branch)
        .join("·"),
      "戊戌·辛酉·癸酉·庚申",
    );
    assert.ok(
      chart.usefulElementReason.categoryCounts.인성 >
        chart.usefulElementReason.categoryCounts.비겁,
    );
    assert.equal(chart.usefulElementReason.strength, "신강");
    assert.equal(chart.usefulElement, "화");
  });

  it("동점→득령: 辛巳·庚寅·丁卯·庚子 → 금", () => {
    const chart = computeChart(
      baseInput({ year: 2001, month: 3, day: 5, hour: 0, minute: 20 }),
    );
    assert.equal(
      [chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour!]
        .map((p) => p.stem + p.branch)
        .join("·"),
      "辛巳·庚寅·丁卯·庚子",
    );
    assert.equal(chart.usefulElementReason.strengthScore, 0);
    assert.equal(chart.usefulElementReason.strengthTieBreak, "득령");
    assert.equal(chart.usefulElementReason.strength, "신강");
    assert.match(chart.usefulElementReason.detail, /동점 → 득령 기준/);
    assert.equal(chart.usefulElement, "금");
  });

  it("동점→득령: 辛巳·辛卯·丁卯·辛亥 → 금", () => {
    const chart = computeChart(
      baseInput({ year: 2001, month: 3, day: 5, hour: 23, minute: 10 }),
    );
    assert.equal(
      [chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour!]
        .map((p) => p.stem + p.branch)
        .join("·"),
      "辛巳·辛卯·丁卯·辛亥",
    );
    assert.equal(chart.usefulElementReason.strengthScore, 0);
    assert.equal(chart.usefulElementReason.strengthTieBreak, "득령");
    assert.equal(chart.usefulElementReason.strength, "신강");
    assert.equal(chart.usefulElement, "금");
  });

  it("동점→득령: 丙申·辛卯·丙辰·丙申 → 토", () => {
    const chart = computeChart(
      baseInput({
        name: "테스트",
        gender: "F",
        year: 2016,
        month: 4,
        day: 4,
        hour: 16,
        minute: 0,
      }),
    );
    assert.equal(
      [chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour!]
        .map((p) => p.stem + p.branch)
        .join("·"),
      "丙申·辛卯·丙辰·丙申",
    );
    assert.equal(chart.usefulElementReason.strengthScore, 0);
    assert.equal(chart.usefulElementReason.strengthTieBreak, "득령");
    assert.equal(chart.usefulElementReason.strength, "신강");
    assert.equal(chart.usefulElement, "토");
  });

  it("동점→득령이라도 월지 비득령이면 신약 유지: 乙亥·甲申·乙亥·辛巳 → 수", () => {
    const chart = computeChart(
      baseInput({ year: 1995, month: 8, day: 12, hour: 10, minute: 0 }),
    );
    assert.equal(
      [chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour!]
        .map((p) => p.stem + p.branch)
        .join("·"),
      "乙亥·甲申·乙亥·辛巳",
    );
    assert.equal(chart.usefulElementReason.strengthScore, 0);
    assert.equal(chart.usefulElementReason.strengthTieBreak, "득령");
    assert.equal(chart.usefulElementReason.strength, "신약");
    assert.equal(chart.usefulElement, "수");
  });

  it("동점→득령이라도 월지 비득령이면 신약 유지: 壬申·庚戌·癸未 → 금", () => {
    const chart = computeChart(
      baseInput({
        year: 1992,
        month: 11,
        day: 3,
        hour: null,
        minute: null,
      }),
    );
    assert.equal(
      [chart.pillars.year, chart.pillars.month, chart.pillars.day]
        .map((p) => p.stem + p.branch)
        .join("·"),
      "壬申·庚戌·癸未",
    );
    assert.equal(chart.pillars.hour, null);
    assert.equal(chart.usefulElementReason.strengthScore, 0);
    assert.equal(chart.usefulElementReason.strengthTieBreak, "득령");
    assert.equal(chart.usefulElementReason.strength, "신약");
    assert.equal(chart.usefulElement, "금");
  });

  it("같은 입력이면 항상 같은 결과", () => {
    const chart = computeChart(baseInput({ year: 1990, month: 5, day: 15 }));
    const a = pickUsefulElement({
      dayStem: chart.dayMaster.stem,
      monthBranch: chart.pillars.month.branch,
      elementCount: chart.elementCount,
      pillars: [
        chart.pillars.year,
        chart.pillars.month,
        chart.pillars.day,
        chart.pillars.hour!,
      ].map((p) => ({ stem: p.stem, branch: p.branch })),
    });
    const b = pickUsefulElement({
      dayStem: chart.dayMaster.stem,
      monthBranch: chart.pillars.month.branch,
      elementCount: chart.elementCount,
      pillars: [
        chart.pillars.year,
        chart.pillars.month,
        chart.pillars.day,
        chart.pillars.hour!,
      ].map((p) => ({ stem: p.stem, branch: p.branch })),
    });
    assert.deepEqual(a, b);
    assert.equal(chart.usefulElement, a.element);
  });

  it("computeChart에 usefulElement·reason·gaewoon이 붙는다", () => {
    const chart = computeChart(baseInput({ year: 1990, month: 5, day: 15 }));
    assert.ok(chart.usefulElement);
    assert.ok(chart.usefulElementReason.detail.includes(chart.usefulElement));
    assert.equal(
      chart.usefulElementReason.customerSummary,
      "여름(巳월)에 태어났는데 물이 없어, 열을 식혀 줄 水가 필요해",
    );
    assert.equal(chart.gaewoon.element, chart.usefulElement);
    assert.deepEqual(chart.gaewoon, buildGaewoon(chart.usefulElement));
  });

  it("usefulElementReason.customerSummary는 판정 용어·숫자 없이 고객용 문장을 만든다", () => {
    const forbidden = /점수|동점|득령|설기|신강|신약|\d/;
    // 조후 여름(巳월, 수 0)
    const summer = computeChart(baseInput({ year: 1990, month: 5, day: 15 }));
    assert.equal(
      summer.usefulElementReason.customerSummary,
      "여름(巳월)에 태어났는데 물이 없어, 열을 식혀 줄 水가 필요해",
    );
    assert.doesNotMatch(summer.usefulElementReason.customerSummary, forbidden);

    // 조후 겨울(子월, 화 0)
    const winter = pickUsefulElement({
      dayStem: "甲",
      monthBranch: "子",
      elementCount: { wood: 2, fire: 0, earth: 2, metal: 2, water: 2 },
      pillars: [
        { stem: "甲", branch: "子" },
        { stem: "丙", branch: "子" },
        { stem: "甲", branch: "寅" },
        { stem: "乙", branch: "亥" },
      ],
    });
    assert.equal(
      winter.reason.customerSummary,
      "겨울(子월)에 태어났는데 불이 없어, 차가움을 녹여 줄 火가 필요해",
    );
    assert.doesNotMatch(winter.reason.customerSummary, forbidden);

    // 억부 신강 (동점→득령 포함)
    const strong = computeChart(baseInput({ year: 2001, month: 3, day: 5, hour: 0, minute: 20 }));
    assert.equal(
      strong.usefulElementReason.customerSummary,
      "타고난 힘이 강한 편이라 그 힘을 덜어 줄 金이 필요해",
    );
    assert.doesNotMatch(strong.usefulElementReason.customerSummary, forbidden);

    // 억부 신약
    const weak = computeChart(baseInput({ year: 1995, month: 8, day: 12, hour: 10, minute: 0 }));
    assert.equal(
      weak.usefulElementReason.customerSummary,
      "타고난 힘이 약한 편이라 받쳐 줄 水가 필요해",
    );
    assert.doesNotMatch(weak.usefulElementReason.customerSummary, forbidden);
  });
});
