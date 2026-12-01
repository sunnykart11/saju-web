/**
 * 쓰임 기운(용신) 단일 출처. computeChart가 이 함수로 usefulElement·usefulElementReason을 채운다.
 * 판정 자체는 해석 엔진의 강약·용신 규칙(core.ts)이다.
 */
import { analyzeStrength, buildPositions, elementCounts } from "./core";
import type { AnalysisInput } from "./types";
import { formatUsefulElementCustomerReason, yongshinReasonPlain, type UsefulElementResult } from "../gaewoon";

export function pickUsefulElement(input: AnalysisInput): UsefulElementResult {
  const positions = buildPositions(input);
  const st = analyzeStrength(input, positions);
  const y = st.yongshin;
  const ec = elementCounts(input);
  const support = st.weights.비겁 + st.weights.인성;
  const drain = st.weights.식상 + st.weights.재성 + st.weights.관성;
  const detail = [
    `용신 ${y.element}`,
    y.stage,
    y.note,
    `${st.verdict}(득령 ${st.deukryeong ? "○" : "×"}·득지 ${st.deukji ? "○" : "×"}·득세 ${st.deukse ? "○" : "×"} ${st.points}/4, 도움 ${support.toFixed(1)}−소모 ${drain.toFixed(1)})`,
  ].join(" · ");
  return {
    element: y.element,
    reason: {
      stage: y.stage,
      element: y.element,
      strength: st.verdict,
      supportScore: Math.round(support * 100) / 100,
      drainScore: Math.round(drain * 100) / 100,
      strengthScore: Math.round(st.balance * 100) / 100,
      ...(st.neutralish ? { neutralish: true } : {}),
      categoryCounts: st.counts,
      detail,
      plainReason: yongshinReasonPlain({ stage: y.stage, element: y.element, strength: st.verdict, group: y.group }),
      customerSummary: formatUsefulElementCustomerReason({
        stage: y.stage,
        element: y.element,
        strength: st.verdict,
        monthBranch: input.pillars.month.branch,
        elementCount: { wood: ec.목, fire: ec.화, earth: ec.토, metal: ec.금, water: ec.수 },
      }),
    },
  };
}
