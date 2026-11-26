import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute.ts";
import {
  buildFixedCoreMonths,
  fortuneRawToStar,
  fortuneRawToTag,
  getCautionYms,
  getRecommendedYms,
  sanitizeCoreMonthConflicts,
} from "../src/lib/saju/month-scores.ts";
import { scoreMonthFortune } from "../src/lib/saju/preview.ts";

const sampleInput = {
  name: "테스트",
  gender: "M" as const,
  calendar: "solar" as const,
  year: 1990,
  month: 5,
  day: 15,
  hour: 10,
  minute: 30,
  concern: "방향",
  question: "이직?",
  maritalStatus: "single" as const,
  asOf: "2026-11-18T03:00:00.000Z",
};

describe("month-scores · scoreMonthFortune 고정", () => {
  it("24개월이고 scoreMonthFortune과 별점·태그가 일치한다", () => {
    const chart = computeChart(sampleInput);
    const months = buildFixedCoreMonths(chart);
    assert.equal(months.length, 24);
    assert.equal(chart.monthly.length, 24);
    for (let i = 0; i < 24; i++) {
      const raw = scoreMonthFortune(chart.monthly[i].tenGod);
      assert.equal(months[i].ym, chart.monthly[i].ym);
      assert.equal(months[i].score, fortuneRawToStar(raw));
      assert.equal(months[i].tag, fortuneRawToTag(raw));
    }
  });

  it("같은 입력이면 매번 같은 달 판정", () => {
    const a = buildFixedCoreMonths(computeChart(sampleInput));
    const b = buildFixedCoreMonths(computeChart(sampleInput));
    assert.deepEqual(a, b);
  });

  it("별점·태그 경계가 결정적이다", () => {
    assert.equal(fortuneRawToStar(14), 5);
    assert.equal(fortuneRawToStar(11), 4);
    assert.equal(fortuneRawToStar(8), 3);
    assert.equal(fortuneRawToStar(5), 2);
    assert.equal(fortuneRawToStar(4), 1);
    assert.equal(fortuneRawToTag(12), "기회");
    assert.equal(fortuneRawToTag(10), "재물");
    assert.equal(fortuneRawToTag(8), "다지기");
    assert.equal(fortuneRawToTag(6), "휴식");
    assert.equal(fortuneRawToTag(5), "주의");
  });

  it("추천 달(peakMoneyYm·questionTiming)에 주의 태그 달이 들어가면 코드에서 빼고 교체한다", () => {
    const chart = computeChart(sampleInput);
    const fixedMonths = buildFixedCoreMonths(chart);
    const mainYear = chart.yearRoles.main;
    const cautionMain = getCautionYms(fixedMonths, mainYear);
    assert.ok(cautionMain.length > 0, "main year should have at least one caution month");
    const firstCautionYm = cautionMain[0]; // 예: 2027-03 또는 2027-06
    const cautionMonthNum = Number(firstCautionYm.slice(5, 7));

    // 주의 달을 peakMoneyYm과 questionTiming 차선/추천에 일부러 넣은 core
    const pollutedCore = {
      oneLine: "테스트 한 줄",
      keywords: ["원칙", "버팀", "전환"] as [string, string, string],
      strength: "weak" as const,
      usefulElement: chart.usefulElement,
      yearThemes: [
        { year: chart.yearRoles.review, keyword: "정리", score: 2 as const },
        { year: mainYear, keyword: "안정", score: 4 as const },
      ],
      months: fixedMonths,
      peakMoneyYm: firstCautionYm,
      cautionYms: [],
      questionTiming: `이직 최적 ${mainYear}년 4월 전후, 차선 ${cautionMonthNum}~7월, ${cautionMonthNum}월 결정 금지`,
      luckyColor: "검정",
      luckyNumber: 1,
      luckyDirection: "북쪽",
    };

    const sanitized = sanitizeCoreMonthConflicts(chart, pollutedCore);
    // 1) peakMoneyYm은 주의 태그 달이 아니어야 한다
    assert.equal(cautionMain.includes(sanitized.peakMoneyYm), false);
    // 2) 추천 달 목록과 주의 달 목록이 겹치지 않는다
    const rec = getRecommendedYms(sanitized.months, mainYear);
    const cautionSet = new Set(getCautionYms(sanitized.months, mainYear));
    for (const ym of rec) {
      assert.equal(cautionSet.has(ym), false, `conflict month: ${ym}`);
    }
    // 3) questionTiming의 "차선" 절에서 주의 달은 빠지고, "결정 금지" 절의 주의 달은 유지
    assert.ok(!sanitized.questionTiming.includes(`차선 ${cautionMonthNum}~7월`));
    assert.ok(sanitized.questionTiming.includes(`${cautionMonthNum}월 결정 금지`));
  });
});
