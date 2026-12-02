import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute.ts";
import {
  buildFixedCoreMonths,
  daewoonChangeYms,
  starForTag,
  planQuestionTimingForChart,
  getCautionYms,
  getRecommendedYms,
  sanitizeCoreMonthConflicts,
} from "../src/lib/saju/month-scores.ts";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";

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

describe("month-scores · 해석 엔진 고정", () => {
  it("24개월이고 엔진의 상대 순위 태그·별점과 일치한다", () => {
    const chart = computeChart(sampleInput);
    const months = buildFixedCoreMonths(chart);
    const tags = analysisOf(chart).monthTags;
    assert.equal(months.length, 24);
    assert.equal(chart.monthly.length, 24);
    for (let i = 0; i < 24; i++) {
      assert.equal(months[i].ym, chart.monthly[i].ym);
      assert.equal(months[i].tag, tags[i].tag);
      assert.equal(months[i].score, tags[i].star);
      assert.equal(months[i].score, starForTag(tags[i].tag, tags[i].raw));
    }
  });

  it("같은 입력이면 매번 같은 달 판정", () => {
    const a = buildFixedCoreMonths(computeChart(sampleInput));
    const b = buildFixedCoreMonths(computeChart(sampleInput));
    assert.deepEqual(a, b);
  });

  it("달 이름은 24개월 상대 순위(좋은 25·다지기 25·쉬어 30·조심 20%)이고 움직임 큰 달은 별점 3 이하", () => {
    const chart = computeChart(sampleInput);
    const tags = analysisOf(chart).monthTags;
    const kind = (t: string) => (t === "기회" || t === "재물" ? "좋은" : t === "다지기" ? "다지기" : t === "휴식" ? "쉬어" : "조심");
    const c: Record<string, number> = {};
    for (const t of tags) c[kind(t.tag)] = (c[kind(t.tag)] ?? 0) + 1;
    const capped = tags.filter((t) => t.capped).length;
    assert.equal((c["좋은"] ?? 0) + capped, 6);
    assert.equal(c["쉬어"], 7);
    assert.equal(c["조심"], 5);
    for (const t of tags.filter((x) => x.moving)) assert.ok(t.star <= 3);
  });

  it("별 개수 규칙: 조심할 달 1 < 쉬어 가는 달 2 < 다지기 3 < 좋은 달 4(기회이면서 월 점수 13 이상이면 5)", () => {
    assert.equal(starForTag("기회", 13), 5);
    assert.equal(starForTag("기회", 12), 4);
    assert.equal(starForTag("재물", 10), 4);
    assert.equal(starForTag("다지기", 8), 3);
    assert.equal(starForTag("휴식", 6), 2);
    assert.equal(starForTag("주의", 4), 1);
    assert.equal(starForTag("주의", 6), 1);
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
    // 3) questionTiming은 AI 값이 아니라 코드가 정한다: 범위 표현(전후·~) 없음, 최적·차선은 조심할 달이 아님
    const qt = sanitized.questionTiming;
    assert.ok(!/전후|쯤|무렵|d~d/.test(qt), qt);
    const plan = planQuestionTimingForChart(chart, sanitized.months, daewoonChangeYms(chart));
    assert.ok(plan.best);
    assert.ok(![plan.best, ...plan.second].some((ym) => cautionMain.includes(ym!)));
    assert.ok(qt.includes(`최적 ${Number(plan.best!.slice(5, 7))}월`) || qt.includes(`최적 ${plan.best!.slice(0, 4)}년 ${Number(plan.best!.slice(5, 7))}월`));
    assert.ok(qt.includes(`${mainYear}년 ${cautionMonthNum}월`) && qt.includes("결정 보류"));
    // 차선은 좋은 달·다지기 달에서만 고른다
    const tagBy = new Map(sanitized.months.map((m) => [m.ym, m.tag]));
    for (const ym of [plan.best!, ...plan.second]) {
      assert.ok(["기회", "귀인", "재물", "연애", "다지기"].includes(tagBy.get(ym)!), `${ym} ${tagBy.get(ym)}`);
    }
  });
});
