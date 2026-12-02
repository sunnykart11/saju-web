/**
 * 연도 평가는 코드가 한 번만 정한다(장마다 같은 해를 다르게 평가하던 문제).
 * - 전체 톤: 기회 / 조심 / 혼재(기회와 부담이 함께) / 평온 — 근거 줄 꼬리말·복기·신년 본문·대운 장 연도 흐름·별점이 모두 이 값을 쓴다.
 * - 분야 장(재물·직업·연애·결혼·건강·인간관계)은 자기 분야 평가만 말하고 이 전체 톤 표현은 쓰지 않는다.
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import { fieldLabel, type FieldId } from "../saju/analysis/fields";
import type { ChartFacts } from "../saju/compute";

export type YearTone = "기회" | "조심" | "혼재" | "평온";

export const YEAR_TONE_PHRASE: Record<YearTone, string> = {
  기회: "기회가 열리는 해",
  조심: "조심하며 다지는 해",
  혼재: "기회와 부담이 함께 오는 해",
  평온: "차분히 이어지는 해",
};

/** 분야 장에서 쓰면 안 되는 "그해 전체 톤" 표현 */
export const YEAR_TONE_PHRASE_RE = /조심하며\s*다지는\s*해|기회가\s*열리는\s*해|기회와\s*부담이\s*함께\s*(?:오는|와|온)|차분히\s*이어지는\s*해/;

export function yearToneOf(chart: ChartFacts, year: number): { tone: YearTone; phrase: string; good: boolean; bad: boolean } | null {
  const row = analysisOf(chart).years.find((y) => y.year === year);
  if (!row) return null;
  const good = row.raw >= 10 || row.scores[row.top[0]].score >= 7.5;
  const bad = row.raw <= 7 || row.moving || row.scores.health.score <= 3.5;
  const tone: YearTone = good && bad ? "혼재" : bad ? "조심" : good ? "기회" : "평온";
  return { tone, phrase: YEAR_TONE_PHRASE[tone], good, bad };
}

/** 두 해 한눈에 별점(1~5): 연도 점수(raw)를 그대로 따르고, 부담이 섞이면 한 칸 낮춘다 */
export function yearStarsOf(chart: ChartFacts, year: number): 1 | 2 | 3 | 4 | 5 {
  const row = analysisOf(chart).years.find((y) => y.year === year);
  if (!row) return 3;
  const t = yearToneOf(chart, year)!;
  const base = Math.round(2 + (row.raw - 6) / 2.5) - (t.tone === "혼재" ? 1 : 0);
  return Math.max(1, Math.min(5, base)) as 1 | 2 | 3 | 4 | 5;
}

/** 연도별 한 줄 요약: 전체 톤 + 분야별 차이(대표 분야는 기회, 부담이 있는 분야는 따로) */
export function yearSummaryLine(chart: ChartFacts, year: number): string {
  const a = analysisOf(chart);
  const row = a.years.find((y) => y.year === year);
  const t = yearToneOf(chart, year);
  if (!row || !t) return "";
  const married = chart.maritalStatus === "married";
  // 미혼은 '자녀'를 연도 요약의 대표 분야로 말하지 않는다(결혼 장 밖에서 아이·자녀 금지)
  const topIds = married ? row.top : row.top.filter((f) => f !== "child");
  const ids = topIds.length ? topIds : (Object.entries(row.scores) as [FieldId, { score: number }][]).filter(([f]) => f !== "child").sort((x, y) => y[1].score - x[1].score).slice(0, 1).map(([f]) => f);
  const top = ids.map((f) => fieldLabel(f, married)).join("·");
  const diff = row.cautionFields.filter((f) => !row.top.includes(f) && (married || f !== "child")).slice(0, 2).map((f) => fieldLabel(f, married));
  return `${top} 쪽이 두드러지고 ${t.phrase}${diff.length ? `, ${diff.join("·")} 쪽은 부담이 따라와` : ""}`;
}
