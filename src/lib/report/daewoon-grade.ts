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
  /** 고객 말투로 쓴 한 줄 평가 */
  label: string;
};

export function gradeOf(stemTier: number, branchTier: number): { sum: number; kind: DaewoonGradeKind; label: string } {
  const sum = stemTier + branchTier;
  if (sum < 0) return { sum, kind: "burden", label: "부담이 커서 지키고 정리하는 구간(무난·안정이라고 쓰지 않는다)" };
  if (stemTier * branchTier < 0) return { sum, kind: "mixed", label: "도움은 이어지지만 돈의 규모와 부담이 함께 커지는 구간(가장 안정적이라고 쓰지 않는다)" };
  if (sum >= 3) return { sum, kind: "strong", label: "도움이 크고 힘이 실리는 구간" };
  if (sum >= 1) return { sum, kind: "help", label: "도움이 이어지는 구간" };
  return { sum, kind: "flat", label: "큰 영향 없이 이어지는 구간" };
}

export function daewoonGrades(chart: ChartFacts): DaewoonGrade[] {
  return analysisOf(chart).daeun.map((d) => ({ index: d.index, stemTier: d.stemTier, branchTier: d.branchTier, ...gradeOf(d.stemTier, d.branchTier) }));
}
