import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import profiles from "../data/ilju.json";
import { getIljuProfile, type IljuProfile } from "../src/lib/saju/ilju.ts";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";

const STEMS = "갑을병정무기경신임계";
const BRANCHES = "자축인묘진사오미신유술해";
const ORDER = Array.from({ length: 60 }, (_, i) => STEMS[i % 10] + BRANCHES[i % 12]);

const list = profiles as IljuProfile[];

const TEXT_FIELDS = ["ilju", "oneLine", "outside", "inside", "loveStyle", "workStyle"] as const;

function filled(value: string): boolean {
  return value.trim().length > 0;
}

describe("ilju.json", () => {
  it("60개이고 갑자부터 계해 순서이며 중복이 없다", () => {
    assert.equal(list.length, 60);
    assert.deepEqual(
      list.map((profile) => profile.ilju),
      ORDER,
    );
    assert.equal(new Set(list.map((profile) => profile.ilju)).size, 60);
  });

  it("모든 필드가 비어 있지 않고 strengths·weakness·hookLines는 3개다", () => {
    for (const profile of list) {
      for (const field of TEXT_FIELDS) assert.ok(filled(profile[field]), `${profile.ilju} ${field}`);
      for (const field of ["strengths", "weakness", "hookLines"] as const) {
        assert.equal(profile[field].length, 3, `${profile.ilju} ${field}`);
        for (const line of profile[field]) assert.ok(filled(line), `${profile.ilju} ${field}`);
      }
    }
  });

  it("hookLines는 한 문장에 60자 이하다", () => {
    for (const profile of list) {
      for (const line of profile.hookLines) {
        assert.ok(line.length <= 60, `${profile.ilju}: ${line.length}자 ${line}`);
      }
    }
  });
});

describe("getIljuProfile", () => {
  const fixtures = JSON.parse(readFileSync(new URL("./fixtures.json", import.meta.url), "utf8")) as {
    cases: { id: string; input: ComputeInput }[];
  };

  for (const fixture of fixtures.cases) {
    it(fixture.id, () => {
      const chart = computeChart(fixture.input);
      const profile = getIljuProfile(chart.ilju);
      assert.equal(profile.ilju, chart.ilju);
      assert.equal(profile, list.find((item) => item.ilju === chart.ilju));
    });
  }
});
