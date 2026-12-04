import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { convertDaewoonAgesToYears } from "../src/lib/ai/code-fixes.ts";
import { ageYearMapOf, chartBirthYear, exactManAge } from "../src/lib/saju/age.ts";
import { computeChart } from "../src/lib/saju/compute.ts";
import { ageInYear } from "../src/lib/report/timing-plan.ts";

// 5번 사례(1964-04-17, 남, 시간 모름, 결제일 2027-01-05): 결제일이 생일보다 앞이라 옛 규칙은 모든 연도가 1살 적게 나왔다
const IN = { name: "x", gender: "M", calendar: "solar", year: 1964, month: 4, day: 17, hour: null, minute: null, concern: "방향", question: null, maritalStatus: "single", asOf: "2027-01-05T12:00:00+09:00" } as never;

describe("나이 규칙(saju/age.ts)", () => {
  const chart = computeChart(IN);
  it("명식: 연주 甲辰·월주 戊辰·일주 丙申, 대운 시작 1970-05-31(대운수 6)", () => {
    const p = chart.pillars;
    assert.deepEqual([p.year, p.month, p.day].map((x) => x.stem + x.branch), ["甲辰", "戊辰", "丙申"]);
    assert.equal(chart.daewoon[0].startDate, "1970-05-31");
    assert.equal(chart.daewoon[0].classicStartAge, 6);
  });
  it("지금 나이는 결제일 기준 정확한 만 나이(62세)", () => {
    assert.equal(chart.age, 62);
    assert.equal(chart.birthYear, 1964);
  });
  it("연도별 나이 = 연도 − 출생 연도(2029년 65세가 되는 해)", () => {
    assert.equal(ageInYear(chart, 2027), 63);
    assert.equal(ageInYear(chart, 2029), 65);
  });
  it("대운 시작 나이 = 시작 날짜 기준 정확한 만 나이(1970-05-31 → 만 6세)", () => {
    assert.deepEqual(chart.daewoon.slice(0, 3).map((d) => d.startAge), [6, 16, 26]);
    for (const d of chart.daewoon) {
      const [y, m, day] = d.startDate!.split("-").map(Number);
      assert.equal(d.startAge, exactManAge({ year: 1964, month: 4, day: 17 }, { year: y, month: m, day }));
    }
  });
  it("예전 차트(birthYear 없음)도 대운 시작 해 − 대운수로 출생 연도를 되살린다", () => {
    const old = { ...chart } as Partial<typeof chart>;
    delete old.birthYear;
    assert.equal(chartBirthYear(old as typeof chart), 1964);
  });
  it("대운 장 본문의 나이는 출생 연도 + N, 대운 시작 나이는 시작 날짜의 해로 바뀐다", () => {
    const out = convertDaewoonAgesToYears("65살 무렵에는 정리가 돼. 6세부터 흐름이 열려.", chart.age, chart.asOf, ageYearMapOf(chart));
    assert.ok(out.includes("2029년에는 정리가 돼"), out);
    assert.ok(out.includes("1970년부터 흐름이"), out);
  });
});
