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
  it("20개이고 일광절약·절입·자시·윤달을 포함한다", () => {
    assert.equal(fixtures.cases.length, 20);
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
      assert.equal(chart.daewoon[0].startAge, fixture.expected.daewoonStartAge);
      assert.equal(chart.pillars.hour === null, fixture.input.hour === null);
    });
  }
});
