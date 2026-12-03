process.env.MOCK_AI = "1";
process.env.MOCK_AI_FAST = "1";

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { buildTimingPlan } from "../src/lib/report/timing-plan.ts";
import { monthLife, monthLifeList } from "../src/lib/report/life-language.ts";
import { timingBlockForPrompt } from "../src/lib/report/materials.ts";
import { tenseOfMonth } from "../src/lib/saju/month-scores.ts";

const BASE: ComputeInput = {
  name: "합성",
  gender: "F",
  calendar: "solar",
  year: 1993,
  month: 5,
  day: 21,
  hour: 9,
  minute: 30,
  concern: "연애",
  question: "지금 만나는 사람과 결혼해도 될까?",
  maritalStatus: "single",
  asOf: "2026-12-02T12:00:00+09:00",
};

const CASES: ComputeInput[] = [
  BASE,
  { ...BASE, concern: "돈", question: "돈을 모으려면 어떻게 해야 해?", maritalStatus: "single" },
  { ...BASE, concern: "일", question: null, maritalStatus: "married", year: 1988, month: 9, day: 3 },
  { ...BASE, concern: "연애", question: null, maritalStatus: "single", gender: "M", year: 1979, month: 12, day: 30, hour: 23, minute: 5 },
  { ...BASE, concern: "건강", question: "요즘 몸이 안 좋아", maritalStatus: "unknown", year: 2001, month: 2, day: 14 },
];

let checked = 0;

describe("연애·결혼 장의 달은 열두 달 표식 달과 같은 배정표에서 나온다", () => {
  for (const [i, input] of CASES.entries()) {
    it(`사례 ${i + 1}: 장 배정 달 = 열두 달의 결론 달, 표식 문장이 장 재료에 같이 들어간다`, () => {
      const chart = computeChart(input);
      const plan = buildTimingPlan(chart);
      const life = monthLifeList(chart);
      for (const ch of ["love", "marriage"] as const) {
        const assigned = plan.chapters[ch].months;
        const marked = life.filter((m) => m.chapterConclusion === ch).map((m) => m.ym);
        // 열두 달에서 이 장의 결론 달로 표시된 달은 모두 이 장에 배정된 달이다
        for (const ym of marked) assert.ok(assigned.includes(ym), `${ch}: ${ym}은 열두 달 표식 달인데 장 배정에 없음(${assigned.join(",")})`);
        // 배정된 달 가운데 질문 달이 아니고 아직 오지 않은 달은 열두 달에서 표식 달이다
        const block = timingBlockForPrompt(chart, [ch]).join("\n");
        for (const ym of assigned) {
          const m = monthLife(chart, ym);
          if (!m || m.question || tenseOfMonth(chart, ym) !== "future") continue;
          checked += 1;
          assert.equal(m.chapterConclusion, ch, `${ch}: ${ym}이 열두 달에서 이 장의 결론 달이 아님`);
          assert.ok(m.marker, `${ch}: ${ym} 표식 문장 없음`);
          assert.ok(m.text.includes(m.marker!), `${ch}: ${ym} 열두 달 풀이에 표식 문장이 없음`);
          assert.ok(block.includes(m.marker!), `${ch}: ${ym} 표식 문장이 장 재료에 없음`);
        }
      }
    });
  }
});

describe("표식 검사가 실제로 달을 검사했다", () => {
  it("검사한 달이 1개 이상", () => {
    assert.ok(checked > 0);
  });
});
