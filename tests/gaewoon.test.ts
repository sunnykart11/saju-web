import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute.ts";
import {
  buildGaewoon,
  GAEWOON_BY_ELEMENT,
  pickUsefulElement,
} from "../src/lib/saju/gaewoon.ts";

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

  it("부족 오행을 usefulElement로 고른다", () => {
    assert.equal(pickUsefulElement({ missingElements: ["수"], dayMasterElement: "금" }), "수");
    assert.equal(pickUsefulElement({ missingElements: [], dayMasterElement: "금" }), "수");
  });

  it("computeChart에 usefulElement·gaewoon이 붙는다", () => {
    const chart = computeChart({
      name: "테스트",
      gender: "M",
      calendar: "solar",
      year: 1990,
      month: 5,
      day: 15,
      hour: 10,
      minute: 30,
      concern: "방향",
      question: null,
      maritalStatus: "single",
      asOf: "2026-11-18T03:00:00.000Z",
    });
    assert.ok(chart.usefulElement);
    assert.equal(chart.gaewoon.element, chart.usefulElement || chart.gaewoon.element);
    assert.deepEqual(chart.gaewoon, buildGaewoon(chart.usefulElement));
  });
});
