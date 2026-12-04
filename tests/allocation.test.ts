/* 구조 변경: 장별 배정표(성향·사실·장면은 주인 장에만) */
process.env.MOCK_AI = "1";
process.env.MOCK_AI_FAST = "1";

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { allocatedTraitLines, CORE_TRAIT_OWNER } from "../src/lib/report/allocation.ts";
import { scenesOf } from "../src/lib/report/scene-bank.ts";
import { coreTraitsOf } from "../src/lib/report/core-traits.ts";
import { timingBlockForPrompt } from "../src/lib/report/materials.ts";
import { buildTimingPlan } from "../src/lib/report/timing-plan.ts";

const BASE: ComputeInput = {
  name: "합성",
  gender: "F",
  calendar: "solar",
  year: 1998,
  month: 7,
  day: 22,
  hour: null,
  minute: null,
  concern: "사랑",
  question: "지금 남친이랑 헤어져야 할까?",
  maritalStatus: "single",
  asOf: "2026-12-02T12:00:00+09:00",
};

describe("장별 배정표", () => {
  const chart = computeChart(BASE);
  const t = coreTraitsOf(chart);
  const jobs: Record<string, string[]> = {
    intro_letter: ["intro"],
    myeongsik: ["myeongsik"],
    money: ["money"],
    career: ["career"],
    love: ["love"],
    marriage: ["marriage"],
    health: ["health"],
    people_gaewoon: ["people", "gaewoon"],
  };

  it("핵심 성향 문장은 주인 장 재료에만 들어가고(첫마디는 힘 한 줄 요약만), 다른 장에는 주제 이름만 간다", () => {
    for (const [job, chs] of Object.entries(jobs)) {
      const block = allocatedTraitLines(chart, chs as never).join("\n");
      for (const k of Object.keys(CORE_TRAIT_OWNER) as (keyof typeof CORE_TRAIT_OWNER)[]) {
        const has = block.includes(t[k].sentence);
        const owns = chs.includes(CORE_TRAIT_OWNER[k]) || (job === "intro_letter" && k === "power");
        assert.equal(has, owns, `${job}: ${k}`);
      }
      assert.ok(block.includes("[다른 장이 다루는 주제"), job);
    }
  });

  it("장면 예시는 주인 장에만, 개수 사실은 필요한 장(명식·건강·개운·대운·결혼)에만 간다", () => {
    const my = allocatedTraitLines(chart, ["myeongsik"]).join("\n");
    const money = allocatedTraitLines(chart, ["money"]).join("\n");
    assert.ok(scenesOf(chart, "myeongsik").every((s) =>my.split("\n").find((l) => l.startsWith("[장면 예시 배정]"))!.split(". 다른 장이")[0].includes(s)));
    assert.ok(!money.split("\n").find((l) => l.startsWith("[장면 예시 배정]"))!.split(". 다른 장이")[0].includes(scenesOf(chart, "myeongsik")[0]));
    assert.ok(my.includes("하늘 글자") && !money.includes("하늘 글자"));
    assert.ok(allocatedTraitLines(chart, ["health"]).join("\n").includes("오행 분포"));
    assert.ok(!allocatedTraitLines(chart, ["career"]).join("\n").includes("오행 분포"));
  });

  it("미혼 결혼 장: 자녀 인연의 해가 만나는 해보다 이르면 확신하지 않는 말로 바꾼다", () => {
    for (const y of [1990, 1995, 1998, 2001, 2003]) {
      const c = computeChart({ ...BASE, year: y, question: null, concern: "방향" });
      const plan = buildTimingPlan(c);
      if (!plan.marriage.meetYears.length) continue;
      const meet = Math.min(...plan.marriage.meetYears);
      const block = timingBlockForPrompt(c, ["marriage"]).join("\n");
      if (plan.marriage.childYears.some((cy) => cy < meet)) assert.ok(block.includes("아이에 대한 생각이 구체해지는 해"), String(y));
      for (const fy of plan.chapters.marriage.futureYears.filter((fy) => fy < meet)) assert.ok(block.includes(`[만나기 전의 해] ${fy}년`), `${y}: ${fy}`);
    }
  });
});
