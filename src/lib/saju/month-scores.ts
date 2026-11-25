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

/** 프롬프트용 등급 말 — 숫자 점수는 넣지 않는다 (화면 별점만 숫자) */
export function monthScoreToGrade(score: 1 | 2 | 3 | 4 | 5): string {
  if (score >= 5) return "가장 좋은 달";
  if (score >= 4) return "좋은 달";
  if (score <= 1) return "한 해 중 가장 낮은 달";
  if (score <= 2) return "조심할 달";
  return "다지기 달";
}

export type PromptMonth = { ym: string; tag: MonthScoreTag; grade: string };

/** AI 프롬프트에 넘기는 월 목록 (score 숫자 없음) */
export function buildPromptMonths(
  months: CoreInsight["months"] | ReturnType<typeof buildFixedCoreMonths>,
): PromptMonth[] {
  return months.map((m) => ({
    ym: m.ym,
    tag: m.tag,
    grade: monthScoreToGrade(m.score),
  }));
}

/** CORE JSON에서 월·연도 score 숫자를 빼고 프롬프트용으로 치환 */
export function coreForPrompt(core: CoreInsight): Record<string, unknown> {
  return {
    ...core,
    months: buildPromptMonths(core.months),
    yearThemes: core.yearThemes.map(({ year, keyword }) => ({
      year,
      keyword,
    })),
  };
}
