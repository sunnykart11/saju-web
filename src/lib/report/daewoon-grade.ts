/**
 * 대운 한 칸의 평가 등급. 엔진이 정한 용신 등급(천간·지지, -2~+2)을 따른다. AI는 이 등급과 반대로 풀지 않는다.
 * 순수 함수(AI 호출 없음).
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import type { ChartFacts } from "../saju/compute";

export type DaewoonGradeKind = "strong" | "help" | "flat" | "mixed" | "burden";

export type DaewoonGrade = {
  index: number;
  stemTier: number;
  branchTier: number;
  sum: number;
  kind: DaewoonGradeKind;
  /** 프롬프트용 평가(쓰지 말아야 할 말을 괄호로 덧붙임) */
  label: string;
  /** 고객에게 보이는 대운 목록의 라벨(코드가 붙인다) */
  customerLabel: string;
};

const CUSTOMER_LABEL: Record<DaewoonGradeKind, string> = {
  strong: "순풍이 크게 부는 구간",
  help: "순풍 구간",
  flat: "무난한 구간",
  mixed: "기회와 부담이 함께 오는 구간",
  burden: "지키며 가는 구간",
};
export const customerLabelOf = (kind: DaewoonGradeKind): string => CUSTOMER_LABEL[kind];

export function gradeOf(stemTier: number, branchTier: number, strong = false): { sum: number; kind: DaewoonGradeKind; label: string; customerLabel: string } {
  const g = gradeRaw(stemTier, branchTier, strong);
  return { ...g, customerLabel: CUSTOMER_LABEL[g.kind] };
}

/** 힘이 센 사주(신강)는 "도움·힘이 실림"이 아니라 "넘치는 힘을 쓸 곳"과 "이미 넘치는 기운이 더 쌓임"으로 말한다 */
function gradeRaw(stemTier: number, branchTier: number, strong = false): { sum: number; kind: DaewoonGradeKind; label: string } {
  const sum = stemTier + branchTier;
  if (strong) {
    if (sum < 0) return { sum, kind: "burden", label: "이미 넘치는 기운이 더 쌓여 무거워지니 지키고 정리하는 구간(무난·안정이라고 쓰지 않는다)" };
    if (stemTier * branchTier < 0) return { sum, kind: "mixed", label: "넘치는 힘을 쓸 곳은 생기지만 부담도 함께 커지는 구간(가장 안정적이라고 쓰지 않는다)" };
    if (sum >= 3) return { sum, kind: "strong", label: "넘치는 힘을 쓸 곳이 크게 열리는 구간" };
    if (sum >= 1) return { sum, kind: "help", label: "넘치는 힘을 쓸 곳이 생기는 구간" };
    return { sum, kind: "flat", label: "큰 영향 없이 이어지는 구간" };
  }
  if (sum < 0) return { sum, kind: "burden", label: "부담이 커서 지키고 정리하는 구간(무난·안정이라고 쓰지 않는다)" };
  if (stemTier * branchTier < 0) return { sum, kind: "mixed", label: "도움은 이어지지만 부담도 함께 커지는 구간(가장 안정적이라고 쓰지 않는다)" };
  if (sum >= 3) return { sum, kind: "strong", label: "도움이 크고 힘이 실리는 구간" };
  if (sum >= 1) return { sum, kind: "help", label: "도움이 이어지는 구간" };
  return { sum, kind: "flat", label: "큰 영향 없이 이어지는 구간" };
}

export function daewoonGrades(chart: ChartFacts): DaewoonGrade[] {
  return analysisOf(chart).daeun.map((d) => ({ index: d.index, stemTier: d.stemTier, branchTier: d.branchTier, ...gradeOf(d.stemTier, d.branchTier, analysisOf(chart).strength.verdict === "신강") }));
}
