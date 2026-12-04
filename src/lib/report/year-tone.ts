/**
 * 연도 평가는 코드가 한 번만 정한다(장마다 같은 해를 다르게 평가하던 문제).
 * 연도 요약은 "전체 톤 + 두드러지는 분야"가 아니라 **분야별 방향**이다:
 *   "{오르는 분야} 쪽은 열리고, {부담 분야} 쪽은 조심하는 해"
 * 근거 줄 꼬리말·복기/신년 재료·대운 장 연도 흐름·편지·분야 장이 모두 이 같은 값에서 나온다.
 * 별점도 같은 연도 점수에서 계산한다. 분야 장은 자기 분야 평가만 말하고 이 요약 표현은 쓰지 않는다.
 */
import { childPremise } from "./question-type";
import { analysisOf } from "../saju/analysis/chart-analysis";
import { fieldLabel, type FieldId } from "../saju/analysis/fields";
import type { ChartFacts } from "../saju/compute";

export type YearTone = "기회" | "조심" | "혼재" | "평온";

/** 분야 장에서 쓰면 안 되는 "그해 전체 요약" 표현 */
export const YEAR_TONE_PHRASE_RE = /조심하며\s*다지는\s*해|기회가\s*열리는\s*해|기회와\s*부담이\s*함께\s*(?:오는|와|온)|차분히\s*이어지는\s*해|쪽은\s*열리고|쪽은\s*조심하는\s*해|쪽은\s*조심하며\s*다지는/;

const UP_MIN = 6.5;

export type YearDirections = { up: FieldId[]; down: FieldId[]; tone: YearTone; good: boolean; bad: boolean };

/** 그해 분야별 방향: 오르는 분야(점수 6.5 이상, 대표 분야)와 부담 분야(주의 분야 또는 연 전체가 부담이면 가장 낮은 분야) */
export function yearDirectionsOf(chart: ChartFacts, year: number): YearDirections | null {
  const row = analysisOf(chart).years.find((y) => y.year === year);
  if (!row) return null;
  const married = chart.maritalStatus === "married";
  const skip = (f: FieldId) => !married && f === "child"; // 미혼은 자녀를 연도 요약에 쓰지 않는다
  const good = row.raw >= 10 || row.scores[row.top[0]].score >= 7.5;
  const bad = row.raw <= 7 || row.moving || row.scores.health.score <= 3.5;
  const up = row.top.filter((f) => !skip(f) && row.scores[f].score >= UP_MIN);
  if (!up.length && good) {
    const best = (Object.keys(row.scores) as FieldId[]).filter((f) => !skip(f)).sort((a, b) => row.scores[b].score - row.scores[a].score)[0];
    if (best) up.push(best);
  }
  let down = row.cautionFields.filter((f) => !skip(f) && !up.includes(f)).sort((a, b) => row.scores[a].score - row.scores[b].score).slice(0, 2);
  if (bad && !down.length) {
    const low = (Object.keys(row.scores) as FieldId[]).filter((f) => !skip(f) && !up.includes(f)).sort((a, b) => row.scores[a].score - row.scores[b].score)[0];
    if (low) down = [low];
  }
  const tone: YearTone = up.length && down.length ? "혼재" : down.length || (bad && !up.length) ? "조심" : up.length ? "기회" : "평온";
  return { up, down, tone, good, bad };
}

/** 한 분야의 그해 방향을 연도 요약(yearDirectionsOf)과 같은 값으로: 오르는 분야=good, 부담 분야=caution, 나머지=steady */
export function fieldPolarityOf(chart: ChartFacts, f: FieldId, year: number): "good" | "caution" | "steady" | null {
  const d = yearDirectionsOf(chart, year);
  if (!d) return null;
  return d.up.includes(f) ? "good" : d.down.includes(f) ? "caution" : "steady";
}

/** 연도 한 줄 요약(모든 장이 같은 문장을 쓴다) */
export function yearSummaryLine(chart: ChartFacts, year: number): string {
  const d = yearDirectionsOf(chart, year);
  if (!d) return "";
  const married = chart.maritalStatus === "married";
  const names = (fs: FieldId[]) => fs.map((f) => (f === "child" && !childPremise(chart) ? "가족" : fieldLabel(f, married))).join("·");
  if (d.up.length && d.down.length) return `${names(d.up)} 쪽은 열리고, ${names(d.down)} 쪽은 조심하는 해`;
  if (d.up.length) return `${names(d.up)} 쪽이 열리고 나머지는 차분히 이어지는 해`;
  if (d.down.length) return `${names(d.down)} 쪽은 조심하며 다지고 나머지는 차분히 이어지는 해`;
  return "큰 변화 없이 차분히 이어지는 해";
}

export function yearToneOf(chart: ChartFacts, year: number): { tone: YearTone; phrase: string; good: boolean; bad: boolean } | null {
  const d = yearDirectionsOf(chart, year);
  if (!d) return null;
  return { tone: d.tone, phrase: yearSummaryLine(chart, year), good: d.good, bad: d.bad };
}

/** 두 해 한눈에 별점(1~5): 연도 점수(raw)를 그대로 따르고, 부담이 섞이면 한 칸 낮춘다 */
export function yearStarsOf(chart: ChartFacts, year: number): 1 | 2 | 3 | 4 | 5 {
  const row = analysisOf(chart).years.find((y) => y.year === year);
  if (!row) return 3;
  const t = yearDirectionsOf(chart, year)!;
  const base = Math.round(2 + (row.raw - 6) / 2.5) - (t.tone === "혼재" ? 1 : 0);
  // 별점 기준: 연도 요약의 전체 톤이 칸을 정하고(기회 4~5·평온 3~4·혼재 2~3·조심 1~2), 연도 점수는 그 칸 안의 위치만 정한다
  // (본문이 "조심하며 다지는 해"인데 별 다섯이던 어긋남을 막는다)
  const [lo, hi] = t.tone === "기회" ? [4, 5] : t.tone === "평온" ? [3, 4] : t.tone === "혼재" ? [2, 3] : [1, 2];
  return Math.max(lo, Math.min(hi, Math.max(1, Math.min(5, base)))) as 1 | 2 | 3 | 4 | 5;
}

/** 두 해 한눈에 라벨: 코드가 만든다(AI 라벨과 별점이 본문과 어긋나던 문제). 별점과 같은 방향 */
export function yearThemeKeyword(chart: ChartFacts, year: number): string {
  const d = yearDirectionsOf(chart, year);
  if (!d) return "";
  const married = chart.maritalStatus === "married";
  const names = (fs: FieldId[]) => fs.map((f) => (f === "child" && !childPremise(chart) ? "가족" : fieldLabel(f, married))).join("·");
  if (d.up.length && d.down.length) return `${names(d.up)} 열림 · ${names(d.down)} 조심`;
  if (d.up.length) return `${names(d.up)} 열림`;
  if (d.down.length) return `${names(d.down)} 조심하며 다지기`;
  return "차분히 이어짐";
}
