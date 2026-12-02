/**
 * 공통 사실표(핵심 성향): 힘의 세기·내 편 수·돈 감각·표현력·책임을 코드가 한 번만 판정해
 * 모든 장 재료에 같은 문장으로 넘긴다. 장마다 같은 사람을 다르게 말하던 문제(명식 "계산이 빠름" vs 재물 "돈 감각 약함" 등)를 막는다.
 * 자리별 특징이 전체 판정과 다르면 한 문장으로 합쳐 쓰게 한다.
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import type { ChartFacts } from "../saju/compute";

export type Level = "없음" | "약함" | "보통" | "강함";

function level(w: number): Level {
  return w < 0.3 ? "없음" : w < 1.2 ? "약함" : w < 2.6 ? "보통" : "강함";
}

export type CoreTraits = {
  power: { verdict: "신강" | "신약"; sentence: string };
  allies: { count: number; sentence: string };
  money: { level: Level; sentence: string };
  expression: { level: Level; sentence: string };
  duty: { level: Level; sentence: string };
};

export function coreTraitsOf(chart: ChartFacts): CoreTraits {
  const s = analysisOf(chart).strength;
  const w = s.weights;
  const c = s.counts;
  const money = level(w.재성);
  const expr = level(w.식상);
  const duty = level(w.관성);
  return {
    power: {
      verdict: s.verdict,
      sentence: s.verdict === "신강" ? "타고난 힘은 센 편이라 스스로 밀고 가는 힘이 있어" : "타고난 힘은 약한 편이라 받쳐 주는 기운과 사람의 도움이 중요해",
    },
    allies: {
      count: c.비겁,
      sentence: c.비겁 === 0 ? "나와 같은 기운(내 편)은 없어서 혼자 버티는 순간이 많아" : c.비겁 === 1 ? "나와 같은 기운(내 편)은 하나뿐이라 믿는 한두 사람에게 의지하는 편이야" : "나와 같은 기운(내 편)이 여럿이라 함께하는 사람이 많은 편이야",
    },
    money: {
      level: money,
      sentence: money === "강함" ? "바탕의 돈 기운은 큰 편이야" : money === "보통" ? "바탕의 돈 기운은 평균 정도야" : money === "약함" ? "바탕의 돈 기운은 얇은 편이야" : "바탕의 돈 기운은 거의 없어",
    },
    expression: {
      level: expr,
      sentence: expr === "강함" ? "재주와 표현이 넘치는 편이야" : expr === "보통" ? "재주와 표현은 필요할 때 나오는 편이야" : expr === "약함" ? "재주와 표현은 아끼는 편이야" : "재주와 표현은 겉으로 거의 드러나지 않아",
    },
    duty: {
      level: duty,
      sentence: duty === "강함" ? "책임과 규칙이 몸에 배어 있는 편이야" : duty === "보통" ? "책임은 맡은 만큼 지는 편이야" : duty === "약함" ? "책임과 규칙의 틀은 느슨한 편이야" : "책임과 규칙의 틀이 거의 없어",
    },
  };
}

/** 모든 장 프롬프트 재료 맨 앞에 붙이는 공통 사실표 */
export function coreTraitLines(chart: ChartFacts): string[] {
  const t = coreTraitsOf(chart);
  return [
    "",
    "[핵심 성향 — 모든 장 공통 사실(코드 판정). 어느 장에서든 이 사람을 다르게 말하지 않는다]",
    `- 힘의 세기: ${t.power.sentence}`,
    `- 내 편: ${t.allies.sentence} (받쳐 주는 기운과 구분: 나를 돕는 기운은 "받쳐 주는 기운"이라 부르고 "내 편"은 나와 같은 기운에만 쓴다)`,
    `- 돈 감각: ${t.money.sentence}`,
    `- 표현력: ${t.expression.sentence}`,
    `- 책임: ${t.duty.sentence}`,
    "- 자리별 특징(일터·어린 시절·속마음 자리 등)이 위 전체 판정과 다르면 둘을 한 문장으로 합쳐 쓴다. 예: '일터에서는 돈 계산이 빠르게 드러나지만 바탕의 돈 기운은 얇아', '겉은 반듯해 보여도 바탕의 책임 틀은 느슨해'. 전체 판정을 뒤집는 문장은 쓰지 않는다.",
  ];
}
