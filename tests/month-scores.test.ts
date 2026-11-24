import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute.ts";
import {
  buildFixedCoreMonths,
  fortuneRawToStar,
  fortuneRawToTag,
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
});
