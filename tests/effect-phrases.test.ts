/* 등급 문장 표: (등급 × 기운 종류 × 힘의 세기). 힘이 센 사주에 받쳐 주는 기운이 더 들어오면 "힘이 빠진다"가 아니다 */
process.env.MOCK_AI = "1";
process.env.MOCK_AI_FAST = "1";

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { effectKindOf, effectPhrase, tierSentence } from "../src/lib/saju/analysis/luck.ts";
import { gradeOf } from "../src/lib/report/daewoon-grade.ts";
import { checkPlan } from "../src/lib/report/audit-plan.ts";
import { elementMeaning } from "../src/lib/report/trait-owners.ts";

describe("효과 문장 표", () => {
  it("기운 종류: 인성·비겁은 받쳐 주는 쪽, 식상·재성·관성은 힘을 쓰는 쪽", () => {
    for (const g of ["정인", "편인", "비견", "겁재"] as const) assert.equal(effectKindOf(g), "support", g);
    for (const g of ["식신", "상관", "정재", "편재", "정관", "편관"] as const) assert.equal(effectKindOf(g), "use", g);
  });

  it("힘이 센 사주: 받쳐 주는 기운이 나쁘면 '이미 넘치는 기운이 더 쌓여 무거워진다'(힘이 빠진다 아님)", () => {
    for (const t of [-1, -2]) {
      const [a, b] = effectPhrase(t, "support", true);
      assert.ok(/이미 넘치는 기운/.test(a) && /이미 넘치는 기운/.test(b) && /고집과 답답함/.test(b));
      assert.ok(!/힘이 빠|힘을 받/.test(a + b));
    }
  });

  it("힘이 센 사주: 힘을 쓰는 기운이 좋으면 '넘치는 힘을 쓸 곳이 생긴다'(힘을 받는다 아님)", () => {
    for (const t of [1, 2]) {
      const [a, b] = effectPhrase(t, "use", true);
      assert.ok(/넘치는 힘을 쓸 곳/.test(a + b));
      assert.ok(!/힘을 받/.test(a + b));
    }
  });

  it("힘이 약한 사주: 받쳐 주는 기운이 좋으면 힘을 받고, 힘을 쓰는 기운이 나쁘면 부담이 되어 힘이 빠진다", () => {
    assert.ok(/힘을 받/.test(effectPhrase(2, "support", false)[1]));
    assert.ok(/힘이 빠/.test(effectPhrase(-1, "use", false)[1]));
    assert.ok(/크게/.test(effectPhrase(-2, "use", false)[1]));
  });

  it("모든 조합에서 잘못된 관계 문장이 없다: 힘이 센 사주의 받쳐 주는 기운은 '힘이 빠진다'가 없고, 힘이 약한 사주의 받쳐 주는 기운은 '넘치는 기운'이 없다", () => {
    for (const t of [-2, -1, 0, 1, 2]) {
      for (const k of ["support", "use"] as const) {
        const strong = effectPhrase(t, k, true).join(" ");
        const weak = effectPhrase(t, k, false).join(" ");
        if (k === "support") assert.ok(!/힘이 빠/.test(strong), `강·받쳐·${t}`);
        assert.ok(!/넘치는 기운/.test(weak) && !/넘치는 힘/.test(weak), `약·${k}·${t}`);
      }
    }
  });

  it("tierSentence: 신강이면 겉·속 문장에 기운 종류별 말이 쓰인다", () => {
    const s = tierSentence("정인", "편인", "수", "수", -1, -1, true);
    assert.ok(/이미 넘치는 기운/.test(s) && !/힘이 빠/.test(s), s);
    const w = tierSentence("정관", "편관", "화", "화", -1, -1, false);
    assert.ok(/부담이 되어 힘이 빠/.test(w), w);
  });
});

describe("대운 라벨은 힘의 세기를 따른다", () => {
  it("신강 라벨에는 '도움이 크고 힘이 실리는'이 없고 '돈의 규모'가 없다", () => {
    for (const [a, b] of [[2, 2], [1, 1], [-1, -1], [2, -1], [0, 0]] as const) {
      const s = gradeOf(a, b, true).label;
      const w = gradeOf(a, b, false).label;
      assert.ok(!/힘이 실리|돈의 규모/.test(s), s);
      assert.ok(!/돈의 규모/.test(w), w);
    }
    assert.ok(/넘치는 힘을 쓸 곳/.test(gradeOf(2, 2, true).label));
    assert.ok(/이미 넘치는 기운/.test(gradeOf(-1, -1, true).label));
  });
});

describe("오행 관계 감사: 받쳐 줌·힘 뺌", () => {
  const BASE: ComputeInput = { name: "합성", gender: "F", calendar: "solar", year: 1988, month: 9, day: 12, hour: 14, minute: 0, concern: "돈", question: "돈을 모을 수 있을까?", maritalStatus: "unknown", asOf: "2026-12-01T12:00:00+09:00" };
  it("나를 받쳐 주는 오행이 힘을 뺀다고, 힘을 쓰는 오행이 나를 받쳐 준다고 쓰면 치명", () => {
    const chart = computeChart(BASE);
    const t = elementMeaning(chart);
    const sup = t.find((x) => x.meaning === "도움·배움")!.element;
    const use = t.find((x) => x.meaning === "돈")!.element;
    const run = (txt: string) => {
      const out: string[] = [];
      checkPlan(chart, { gaewoon: `## 개운법\n\n${txt}` }, (_s, code) => out.push(code), true);
      return out.includes("오행 관계 오류");
    };
    assert.equal(run(`${sup} 기운은 네 힘을 빼는 쪽이라 조심해.`), true);
    assert.equal(run(`${use} 기운이 나를 받쳐 줘서 든든해.`), true);
    assert.equal(run(`${sup} 기운은 네 힘을 받쳐 주는 쪽이야.`), false);
    assert.equal(run(`${use} 기운은 네 힘을 쓰게 하는 쪽이라 쓸 곳을 만들어 줘.`), false);
  });
});
