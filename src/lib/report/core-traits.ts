/**
 * 공통 사실표(핵심 성향): 힘의 세기·내 편 수·돈 감각·표현력·책임을 코드가 한 번만 판정해
 * 모든 장 재료에 같은 문장으로 넘긴다. 장마다 같은 사람을 다르게 말하던 문제(명식 "계산이 빠름" vs 재물 "돈 감각 약함" 등)를 막는다.
 * 자리별 특징이 전체 판정과 다르면 한 문장으로 합쳐 쓰게 한다.
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import { groupOfGod } from "../saju/analysis/tables";
import type { ChartFacts } from "../saju/compute";

export type Level = "없음" | "약함" | "보통" | "강함";

function level(w: number): Level {
  return w < 0.3 ? "없음" : w < 1.2 ? "약함" : w < 2.6 ? "보통" : "강함";
}

const EL_WORD: Record<string, string> = { 목: "나무", 화: "불", 토: "흙", 금: "쇠", 수: "물" };

/** 세어서 쓰는 사실: 하늘 글자(천간) 수·오행별 개수, 대운 구간 수, 비겁·인성의 겉/속 개수, 자녀 기운 위치 */
export type CountFacts = {
  stemCount: number;
  stemByEl: Record<string, number>;
  daewoonCount: number;
  allies: { outer: number; inner: number };
  support: { outer: number; inner: number };
  child: { group: "관성" | "식상"; outer: number; inner: number; now: boolean; sentence: string };
  /** 여덟 글자(시간 모름이면 여섯) 전체의 오행별 개수(하늘·땅 합계) */
  elementTotal: Record<string, number>;
};

export function countFactsOf(chart: ChartFacts): CountFacts {
  const a = analysisOf(chart);
  const stemByEl: Record<string, number> = {};
  let stemCount = 0;
  const tally = { 비겁: { outer: 0, inner: 0 }, 인성: { outer: 0, inner: 0 }, 관성: { outer: 0, inner: 0 }, 식상: { outer: 0, inner: 0 } };
  for (const p of a.positions) {
    if (p.type === "stem") {
      stemCount += 1;
      const w = EL_WORD[p.element] ?? p.element;
      stemByEl[w] = (stemByEl[w] ?? 0) + 1;
      if (p.group && !p.isDayMaster && p.group in tally) tally[p.group as keyof typeof tally].outer += 1;
    } else {
      for (const h of p.hidden) if (h.group in tally) tally[h.group as keyof typeof tally].inner += 1;
    }
  }
  const childGroup = chart.gender === "M" ? "관성" : "식상";
  const cur = chart.currentDaewoonIndex >= 0 ? a.daeun.find((d) => d.index === chart.currentDaewoonIndex) : undefined;
  const seun = a.seun.find((s) => s.id === `seun:${chart.yearRoles.main}`);
  const hit = (e?: { stemGod: Parameters<typeof groupOfGod>[0]; branchGod: Parameters<typeof groupOfGod>[0] }) => !!e && (groupOfGod(e.stemGod) === childGroup || groupOfGod(e.branchGod) === childGroup);
  const now = hit(cur) || hit(seun);
  const c = tally[childGroup];
  const base = c.outer > 0 ? "타고난 자리 겉에 드러나 있" : c.inner > 0 ? "타고난 자리엔 속에 숨어 있" : "타고난 자리엔 없";
  const sentence = now
    ? c.outer > 0 ? `${base}고 지금 운에서도 또렷해` : `${base}지만 지금 운에서 또렷해`
    : `${base}고 지금 운에서는 두드러지지 않아`;
  return {
    stemCount,
    stemByEl,
    daewoonCount: Math.min(8, chart.daewoon.length),
    allies: tally.비겁,
    support: tally.인성,
    child: { group: childGroup, outer: c.outer, inner: c.inner, now, sentence },
    elementTotal: { 나무: chart.elementCount.wood, 불: chart.elementCount.fire, 흙: chart.elementCount.earth, 쇠: chart.elementCount.metal, 물: chart.elementCount.water },
  };
}

export type CoreTraits = {
  power: { verdict: "신강" | "신약"; sentence: string };
  allies: { count: number; sentence: string };
  money: { level: Level; sentence: string };
  expression: { level: Level; sentence: string };
  duty: { level: Level; sentence: string };
};

/**
 * 힘의 세기 문장. 판정이 경계(점수 2점 — 도움·소모의 균형으로 갈린 경우)이거나 받쳐 주는 기운(인성)이 큰데 약하다는 판정이면
 * 독자가 "받쳐 주는 기운이 있는데 왜 약해?"라고 모순으로 읽지 않게 이유를 문장에 붙인다.
 */
export function powerSentence(s: { verdict: "신강" | "신약"; points: number; weights: Record<string, number> }): string {
  const sup = (s.weights.비겁 ?? 0) + (s.weights.인성 ?? 0);
  if (s.verdict === "신약") {
    const heavySupport = (s.weights.인성 ?? 0) >= 3 || sup >= 3;
    if (s.points === 2 || heavySupport) {
      return `받쳐 주는 기운은 ${heavySupport ? "많지만" : "있지만"} 힘을 빼는 기운이 더 커서 타고난 힘은 약한 편이야. 그래서 받쳐 주는 기운과 사람의 도움이 중요해`;
    }
    return "타고난 힘은 약한 편이라 받쳐 주는 기운과 사람의 도움이 중요해";
  }
  if (s.points === 2) return "힘을 빼는 기운도 있지만 받쳐 주는 기운이 더 커서 타고난 힘은 센 편이라 스스로 밀고 가는 힘이 있어";
  return "타고난 힘은 센 편이라 스스로 밀고 가는 힘이 있어";
}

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
      sentence: powerSentence(s),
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
      sentence: duty === "강함" ? "책임과 규칙이 몸에 배어 있는 편이야" : duty === "보통" ? "맡은 책임은 끝까지 지는 편이야" : duty === "약함" ? "책임과 규칙의 틀은 느슨한 편이야" : "책임과 규칙의 틀이 거의 없어",
    },
  };
}

/** 모든 장 프롬프트 재료 맨 앞에 붙이는 공통 사실표 */
/** 미혼은 결혼·가정 장 밖 재료에 자녀 이야기를 넣지 않는다(withChild=false) */
export function coreTraitLines(chart: ChartFacts, withChild = true): string[] {
  const t = coreTraitsOf(chart);
  return [
    "",
    "[핵심 성향 — 모든 장 공통 사실(코드 판정). 어느 장에서든 이 사람을 다르게 말하지 않는다]",
    `- 힘의 세기: ${t.power.sentence}${t.power.sentence.includes("더 커서") ? " (힘이 약하다·세다고 말할 때는 이 이유를 함께 쓴다. 이유 없이 결론만 쓰면 받쳐 주는 기운 이야기와 모순으로 읽힌다)" : ""}`,
    `- 내 편: ${t.allies.sentence} (받쳐 주는 기운과 구분: 나를 돕는 기운은 "받쳐 주는 기운"이라 부르고 "내 편"은 나와 같은 기운에만 쓴다)`,
    `- 돈 감각: ${t.money.sentence}`,
    `- 표현력: ${t.expression.sentence}`,
    `- 책임: ${t.duty.sentence}`,
    ...countLines(chart, withChild),
    "- 자리별 특징(일터·어린 시절·속마음 자리 등)이 위 전체 판정과 다르면 둘을 한 문장으로 합쳐 쓴다. 예: '일터에서는 돈 계산이 빠르게 드러나지만 바탕의 돈 기운은 얇아', '겉은 반듯해 보여도 바탕의 책임 틀은 느슨해'. 전체 판정을 뒤집는 문장은 쓰지 않는다.",
  ];
}

/** 세어서 쓰는 사실(개수·구간 수·위치)을 정확한 문장으로. 본문의 "N개 중 M개"·"N개 구간"·"하나도 없어"는 이 값과 같아야 한다 */
/** 오행 한글 이름과 여덟 글자(시간 모름이면 여섯 글자) 안의 개수 */
export function elementDistribution(chart: ChartFacts): { name: string; n: number }[] {
  const c = chart.elementCount;
  return [
    { name: "나무", n: c.wood },
    { name: "불", n: c.fire },
    { name: "흙", n: c.earth },
    { name: "쇠", n: c.metal },
    { name: "물", n: c.water },
  ];
}

export function countLines(chart: ChartFacts, withChild = true): string[] {
  const f = countFactsOf(chart);
  const els = Object.entries(f.stemByEl).map(([k, v]) => `${k} ${v}개`).join(", ");
  const a = f.allies;
  const s = f.support;
  const total = (x: { outer: number; inner: number }) => x.outer + x.inner;
  return [
    `- 하늘 글자(천간): 모두 ${f.stemCount}개${chart.birthTimeKnown ? "" : "(태어난 시간을 몰라 시간 글자가 없어 3개)"}, 오행별로 ${els}. 이 개수와 다르게 쓰지 않는다`,
    `- 대운 구간: 목록에 ${f.daewoonCount}개. "열 개 구간"처럼 목록과 다른 수를 쓰지 않는다`,
    `- 오행 분포(하늘·땅 글자 합계): ${elementDistribution(chart).map((e) => `${e.name} ${e.n}개`).join(", ")}. 가장 많은 오행 ${(() => { const d = elementDistribution(chart); const mx = Math.max(...d.map((e) => e.n)); return d.filter((e) => e.n === mx).map((e) => e.name).join("·"); })()}, 없거나 적은 오행 ${(() => { const d = elementDistribution(chart); const mn = Math.min(...d.map((e) => e.n)); return d.filter((e) => e.n === mn).map((e) => `${e.name} ${e.n}개`).join("·"); })()}. 오행이 \"가득·넘쳐\"인지 \"모자라·없어\"인지는 이 분포를 따른다(많은 오행을 모자란다고, 적은 오행을 넘친다고 쓰지 않는다)`,
    `- 나와 같은 기운(내 편): 겉(하늘 글자) ${a.outer}개 / 속(땅 글자 속) ${a.inner}개${total(a) === 0 ? " → 하나도 없어" : a.outer === 0 ? " → 겉에는 없고 속에만 있어" : ""}`,
    `- 받쳐 주는 기운(도움·배움): 겉 ${s.outer}개 / 속 ${s.inner}개`,
    ...(withChild ? [`- 자녀 기운(${f.child.group === "관성" ? "책임 기운" : "재주·표현 기운"}): ${f.child.sentence}. 장마다 이 한 문장과 같은 뜻으로만 쓴다`] : []),
  ];
}
