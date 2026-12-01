/**
 * ChartFacts → ChartAnalysis (작은 캐시). 프롬프트·미리보기·월별 태그가 같은 계산을 한 번만 쓰게 한다.
 */
import { analyzeChart, inputFromChart } from "./index";
import type { ChartAnalysis } from "./types";
import type { ChartFacts } from "../compute";

const cache = new Map<string, ChartAnalysis>();

function keyOf(chart: ChartFacts): string {
  const p = chart.pillars;
  const pil = [p.year, p.month, p.day, p.hour].map((x) => (x ? `${x.stem}${x.branch}` : "--")).join("");
  return `${chart.gender}|${chart.maritalStatus === "married" ? "m" : "s"}|${pil}|${chart.asOf}|${chart.age}|${chart.currentDaewoonIndex}|${chart.daewoon.map((d) => `${d.stem}${d.branch}${d.startDate ?? d.startYear}`).join(",")}|${chart.monthly.length}`;
}

export function analysisOf(chart: ChartFacts): ChartAnalysis {
  const k = keyOf(chart);
  const hit = cache.get(k);
  if (hit) return hit;
  const a = analyzeChart(inputFromChart(chart));
  if (cache.size >= 8) cache.delete(cache.keys().next().value as string);
  cache.set(k, a);
  return a;
}
