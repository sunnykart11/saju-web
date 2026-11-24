/**
 * 월별 점수·태그는 scoreMonthFortune만 사용 (Haiku가 정하지 않음).
 * 미리보기 별점·CoreInsight.months·본문이 같은 값.
 */
import type { ChartFacts } from "./compute";
import { scoreMonthFortune } from "./preview";
import type { CoreInsight } from "../ai/types";

export type MonthScoreTag = CoreInsight["months"][number]["tag"];

/** raw(scoreMonthFortune) → 1~5 별점 */
export function fortuneRawToStar(raw: number): 1 | 2 | 3 | 4 | 5 {
  if (raw >= 14) return 5;
  if (raw >= 11) return 4;
  if (raw >= 8) return 3;
  if (raw >= 5) return 2;
  return 1;
}

export function fortuneRawToTag(raw: number): MonthScoreTag {
  if (raw >= 12) return "기회";
  if (raw >= 10) return "재물";
  if (raw >= 8) return "다지기";
  if (raw >= 6) return "휴식";
  return "주의";
}

/** ChartFacts.monthly → CoreInsight.months (결정적) */
export function buildFixedCoreMonths(chart: ChartFacts): CoreInsight["months"] {
  return chart.monthly.map((m) => {
    const raw = scoreMonthFortune(m.tenGod);
    return {
      ym: m.ym,
      score: fortuneRawToStar(raw),
      tag: fortuneRawToTag(raw),
    };
  });
}
