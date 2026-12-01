/**
 * 어느 장에서 구체적인 달(○년 ○월)과 질문 주제를 말해도 되는가.
 * - 달: 복기·신년운(열두 달 블록과 본문), 질문 장, 질문 분류에 해당하는 분야 장 1개. 질문이 없으면 복기·신년운만.
 *   두 통의 편지는 질문 관련 달만 최대 3번. 첫마디를 포함한 나머지 장은 달을 쓰지 않는다(시기는 연·대운 단위).
 * - 질문 주제(예: 돈 고민): 첫마디·질문 장·해당 분야 장에서만.
 */
import type { ChapterId } from "../saju/analysis";
import type { ChartFacts } from "../saju/compute";
import { classifyQuestion, type QuestionType } from "./question-type";

/** 질문 분류 → 해당 분야 장(잡). 방향(direction)은 해당 분야 장이 없다 */
const FIELD_JOB: Record<QuestionType, string | null> = {
  money: "money",
  career: "career",
  love: "love",
  marriage: "marriage",
  child: "marriage",
  health: "health",
  family: "people_gaewoon",
  move: null,
  exam: "career",
  direction: null,
};

const FIELD_CHAPTER: Record<QuestionType, ChapterId | null> = {
  money: "money",
  career: "career",
  love: "love",
  marriage: "marriage",
  child: "marriage",
  health: "health",
  family: "people",
  move: null,
  exam: "career",
  direction: null,
};

export const hasQuestion = (chart: ChartFacts): boolean => !!chart.question?.trim();

export const questionTypeOf = (chart: ChartFacts): QuestionType => classifyQuestion(chart.question, chart.concern);

export function fieldJobOf(chart: ChartFacts): string | null {
  return FIELD_JOB[questionTypeOf(chart)];
}

/** 질문 분류에 해당하는 분야 장(목차 id). 방향 질문은 null */
export function fieldChapterOf(chart: ChartFacts): ChapterId | null {
  return FIELD_CHAPTER[questionTypeOf(chart)];
}

/** 구체적인 달을 쓸 수 있는 장(목차 id) */
export function monthChapters(chart: ChartFacts): Set<ChapterId> {
  const out = new Set<ChapterId>(["threeYears"]);
  if (!hasQuestion(chart)) return out;
  out.add("answer");
  out.add("futureLetters");
  const f = FIELD_CHAPTER[questionTypeOf(chart)];
  if (f) out.add(f);
  return out;
}

/** 구체적인 달을 쓸 수 있는 잡 */
export function monthJobs(chart: ChartFacts): Set<string> {
  const out = new Set<string>(["threeYears"]);
  if (!hasQuestion(chart)) return out;
  out.add("answer_futureLetters");
  const f = fieldJobOf(chart);
  if (f) out.add(f);
  return out;
}

/**
 * 시기 배정표가 달을 배정할 수 있는 장(목차 id): 복기·신년운, 질문 장, 질문 분야 장, 편지, 그리고 연애·결혼 장(각 장 점수로 고른 달 최대 2개).
 * 이 장들이 말하는 달은 buildTimingPlan이 배정한 것만 허용된다.
 */
export function plannedMonthChapters(chart: ChartFacts): Set<ChapterId> {
  const out = monthChapters(chart);
  out.add("love");
  out.add("marriage");
  return out;
}

export function plannedMonthJobs(chart: ChartFacts): Set<string> {
  const out = monthJobs(chart);
  out.add("love");
  out.add("marriage");
  return out;
}

/** 질문 주제(고민)를 말할 수 있는 잡 */
export function topicJobs(chart: ChartFacts): Set<string> {
  const out = new Set<string>(["intro_letter", "answer_futureLetters"]);
  const f = fieldJobOf(chart);
  if (f) out.add(f);
  return out;
}

export function topicChapters(chart: ChartFacts): Set<ChapterId> {
  const out = new Set<ChapterId>(["intro", "answer", "futureLetters"]);
  const f = FIELD_CHAPTER[questionTypeOf(chart)];
  if (f) out.add(f);
  return out;
}

/** 두 통의 편지가 질문 관련 달을 쓸 수 있는 최대 횟수 */
export const LETTER_MONTH_LIMIT = 3;
