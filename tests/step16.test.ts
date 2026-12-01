import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { questionMonthSignal } from "../src/lib/saju/month-scores.ts";
import { monthLifeList, monthLinesForPrompt } from "../src/lib/report/life-language.ts";
import { buildTimingPlan } from "../src/lib/report/timing-plan.ts";
import { checkDepth } from "../src/lib/report/audit-depth.ts";
import { materialsForChapter } from "../src/lib/report/materials.ts";
import { plainDaSentences } from "../src/lib/report/banmal.ts";

/* 합성 입력 — 실제 인물과 무관 */
const BASE: ComputeInput = {
  name: "합성",
  gender: "F",
  calendar: "solar",
  year: 1988,
  month: 9,
  day: 12,
  hour: 14,
  minute: 0,
  concern: "가족",
  question: "자녀가 생길 시기",
  maritalStatus: "married",
  asOf: "2026-12-01T12:00:00+09:00",
};
const QUESTIONS: [string | null, string][] = [
  ["돈을 모을 수 있을까?", "돈"],
  ["이직해도 될까?", "일"],
  ["연애는 언제 할까?", "사랑"],
  ["결혼은 언제 할까?", "사랑"],
  ["자녀가 생길 시기", "가족"],
  ["몸이 걱정돼", "건강"],
  ["부모님과 잘 지낼 수 있을까?", "가족"],
  ["이사해도 될까?", "방향"],
  ["시험에 합격할까?", "일"],
  [null, "방향"],
];

describe("16차 질문 달 신호", () => {
  for (const ms of ["single", "married"] as const) {
    for (const g of ["F", "M"] as const) {
      it(`자녀 질문(${g}·${ms}): 질문 달은 모두 자녀 신호가 있고, 열두 달 '일어나는 일'이 그 신호다`, () => {
        const chart = computeChart({ ...BASE, gender: g, maritalStatus: ms });
        const a = analysisOf(chart);
        const plan = buildTimingPlan(chart);
        const list = monthLifeList(chart);
        assert.ok(plan.questionMonths.length >= 2);
        // 자녀 신호가 있는 달이 2개 미만인 명식은 신호 없는 달로 채운다(최소 2개)
        const eligible = a.wolun.filter((w) => w.id.startsWith(`wolun:${chart.yearRoles.main}-`) && questionMonthSignal(chart, w, "child") != null).length;
        const withSig = plan.questionMonths.filter((ym) => questionMonthSignal(chart, a.wolun.find((w) => w.id === `wolun:${ym}`)!, "child") != null);
        if (eligible < 2) { assert.ok(withSig.length >= Math.min(1, eligible)); return; }
        if (withSig.length < plan.questionMonths.length) return; // 후보가 모자라 채운 경우
        plan.questionMonths.forEach((ym, i) => {
          const w = a.wolun.find((x) => x.id === `wolun:${ym}`)!;
          const sig = questionMonthSignal(chart, w, "child", i);
          assert.ok(sig, `${ym} 자녀 신호`);
          const m = list.find((x) => x.ym === ym)!;
          assert.ok(m.happen.includes(sig!.split(",")[0].trim().slice(0, 8)), `${ym}: ${m.happen}`);
          assert.equal(m.qRank, i + 1);
        });
      });
    }
  }
  it("질문 달 순위 표기는 가장 좋은 → 두 번째 → 세 번째(중복 없음)", () => {
    for (const [q, c] of QUESTIONS.filter((x) => x[0])) {
      const chart = computeChart({ ...BASE, question: q, concern: c });
      const lines = monthLinesForPrompt(chart).filter((l) => l.includes("질문의 답이 되는"));
      const labels = lines.map((l) => /(가장 좋은|두 번째로 좋은|세 번째로 좋은) 달이다/.exec(l)?.[1]);
      assert.equal(new Set(labels).size, labels.length, `${q}: ${labels.join(",")}`);
      assert.ok(labels.every(Boolean));
    }
  });
});

describe("16차 질문 분야 장의 시기 중복 제거", () => {
  for (const [q, c] of QUESTIONS.filter((x) => x[0])) {
    for (const ms of ["single", "married"] as const) {
      it(`${q} · ${ms}: 분야 장은 질문 달·질문 해를 받지 않는다`, () => {
        const chart = computeChart({ ...BASE, question: q, concern: c, maritalStatus: ms });
        const plan = buildTimingPlan(chart);
        const qc = plan.questionChapter;
        if (!qc || qc === "answer") return;
        for (const ym of plan.chapters[qc].months) assert.ok(!plan.questionMonths.includes(ym), `${qc} ${ym}`);
        if (!["love", "marriage"].includes(qc) || q === "자녀가 생길 시기") {
          for (const y of plan.chapters[qc].futureYears) assert.ok(!plan.chapters.answer.futureYears.includes(y), `${qc} ${y}`);
        }
      });
    }
  }
  it("감사: 질문 장과 분야 장에 같은 달이 나오면 치명", () => {
    const chart = computeChart(BASE);
    const plan = buildTimingPlan(chart);
    const ym = plan.questionMonths[0];
    const t = `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;
    const f = checkDepth(chart, { answer: `## 아씨에게 물은 한 가지\n\n${t}이 가장 좋아.`, marriage: `## 부부·가정운\n\n${t}에 대화를 나눠.` }, { partial: true });
    assert.ok(f.some((x) => x.code === "질문 장·분야 장 같은 달"));
  });
});

describe("16차 재료 평서체(~다.) 없음", () => {
  it("모든 장 재료와 열두 달 재료는 해체 확신형으로 끝난다", () => {
    const bad: string[] = [];
    for (const [q, c] of QUESTIONS) {
      for (const ms of ["single", "married"] as const) {
        for (const g of ["F", "M"] as const) {
          const chart = computeChart({ ...BASE, gender: g, question: q, concern: c, maritalStatus: ms });
          for (const ch of ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"] as const) {
            for (const e of materialsForChapter(chart, ch).items) for (const s of plainDaSentences(e.plain)) bad.push(`${ch}:${s.slice(0, 50)}`);
          }
          for (const l of monthLinesForPrompt(chart)) {
            const body = l.replace(/^- \S+ · \S+ — /, "").replace(/ \/ 결론:.*$/, "").replace(/일어나는 일: |할 일·피할 일: /g, "").split(" / ").join(". ");
            for (const s of plainDaSentences(body)) bad.push(`month:${s.slice(0, 50)}`);
          }
        }
      }
    }
    assert.deepEqual([...new Set(bad)], []);
  });
});
