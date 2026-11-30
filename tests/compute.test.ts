import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";

type Expected = {
  pillars: [string, string, string, string | null];
  daewoonStartAge: number;
};

type Fixture = {
  id: string;
  covers: string;
  input: ComputeInput;
  expected: Expected | null;
};

const REQUIRED = ["일광절약", "절입", "자시", "윤달"];

const fixtures = JSON.parse(readFileSync(new URL("./fixtures.json", import.meta.url), "utf8")) as {
  cases: Fixture[];
};

function gz(stem: string, branch: string): string {
  return stem + branch;
}

describe("fixtures 틀", () => {
  it("24개이고 일광절약·절입·자시·윤달을 포함한다", () => {
    assert.equal(fixtures.cases.length, 24);
    const covers = new Set(fixtures.cases.map((c) => c.covers));
    for (const name of REQUIRED) assert.ok(covers.has(name), name);
  });
});

describe("computeChart", () => {
  for (const fixture of fixtures.cases) {
    it(fixture.id, (t) => {
      const chart = computeChart(fixture.input);
      if (fixture.expected == null) {
        t.skip("expected가 비어 있다. 외부 만세력 정답을 넣은 뒤 비교한다.");
        return;
      }
      const hour = chart.pillars.hour;
      assert.deepEqual(
        [
          gz(chart.pillars.year.stem, chart.pillars.year.branch),
          gz(chart.pillars.month.stem, chart.pillars.month.branch),
          gz(chart.pillars.day.stem, chart.pillars.day.branch),
          hour ? gz(hour.stem, hour.branch) : null,
        ],
        fixture.expected.pillars,
      );
      assert.equal(chart.daewoon[0].classicStartAge, fixture.expected.daewoonStartAge);
      assert.equal(chart.pillars.hour === null, fixture.input.hour === null);
    });
  }
});

describe("벽시계 시·분 그대로", () => {
  const base: Omit<ComputeInput, "hour" | "minute"> = {
    name: "테스트",
    gender: "M",
    calendar: "solar",
    year: 1990,
    month: 5,
    day: 31,
    concern: "일",
    question: null,
    maritalStatus: "unknown",
    asOf: "2026-11-18T12:00:00+09:00",
  };

  it("같은 날 01:10과 01:40의 시주가 각각 다르다", () => {
    const at0110 = computeChart({ ...base, hour: 1, minute: 10 });
    const at0140 = computeChart({ ...base, hour: 1, minute: 40 });
    assert.ok(at0110.pillars.hour);
    assert.ok(at0140.pillars.hour);
    assert.equal(gz(at0110.pillars.hour.stem, at0110.pillars.hour.branch), "戊子");
    assert.equal(gz(at0140.pillars.hour.stem, at0140.pillars.hour.branch), "己丑");
  });
});
