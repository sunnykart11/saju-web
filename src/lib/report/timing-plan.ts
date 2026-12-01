/**
 * 시기 배정표 — 리포트 전체의 달·연도 언급을 코드가 미리 정한다. AI는 배정받은 것만 쓴다. AI 호출 0회.
 *
 * 달(구체적인 ○년 ○월):
 *   복기·신년운 / 질문 답 / 질문 분야 장 1개 / 연애·결혼 장(각 장 점수로 고른 최대 2개) / 편지(질문 시기 달만).
 *   그 밖의 장은 달을 쓰지 않는다. 분야 간 같은 달 중복 금지(복기·신년운의 열두 달 블록만 예외).
 *   달 후보는 신년의 좋은 달·다지기 달(움직임 큰 달 제외)에서만 고른다.
 * 미래 연도(신년 다음 해부터 3년):
 *   장마다 그 분야 점수가 높은 연도 최대 2개, 같은 미래 연도는 최대 3개 장(대운 장은 연 단위 흐름이라 제외),
 *   리포트 전체 6회 이상 · 세 해 모두 한 번 이상.
 * 규칙 문서: docs/PLAN-rewrite.md 9-3.
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import type { ChapterId } from "../saju/analysis";
import { fieldLabel, type FieldId, type YearFieldRow } from "../saju/analysis/fields";
import type { ChartFacts } from "../saju/compute";
import { buildFixedCoreMonths, daewoonChangeYms, isCandidateTag, planQuestionTimingForChart } from "../saju/month-scores";
import { fieldChapterOf, hasQuestion } from "./topic-policy";

export const FUTURE_CHAPTER_CAP = 3;
export const FUTURE_MIN_MENTIONS = 6;
export const LETTER_MONTHS_MAX = 3;
/** 연도 배정에서 둘째 해를 붙이는 최소 점수 */
const SECOND_YEAR_MIN = 6;

/** 분야 장 → 점수를 매기는 분야 */
const CHAPTER_FIELD: Partial<Record<ChapterId, FieldId>> = {
  money: "money",
  career: "work",
  love: "bond",
  marriage: "marriage",
  health: "health",
  people: "people",
};
const FUTURE_CHAPTERS: ChapterId[] = ["money", "career", "love", "marriage", "health", "people"];

export type ChapterTiming = {
  /** 이 장이 구체적으로 말할 수 있는 달(ym) */
  months: string[];
  monthBasis: string;
  /** 이 장이 말할 수 있는 미래 연도(신년 다음 해부터) */
  futureYears: number[];
  futureBasis: string;
};

export type TimingPlan = {
  married: boolean;
  /** 질문 분류에 해당하는 분야 장(없으면 null) */
  questionChapter: ChapterId | null;
  /** 질문 시기 결론 달: 최적 + 차선(최대 3) */
  questionMonths: string[];
  chapters: Record<ChapterId, ChapterTiming>;
  /** 리포트 해(복기·신년)와 이후 3년의 분야 점수 요약 */
  years: YearFieldRow[];
  /** 편지 끝에서 기대하는 해와 그해 대표 분야 */
  letter: { year: number; fields: FieldId[] };
  /** 결혼·가정 장 연도 배정(허용 연도 안에서만) */
  marriage: {
    /** 미혼: 결혼 상대를 만나기 쉬운 해(1~2) */
    meetYears: number[];
    /** 미혼: 결혼으로 이어지기 쉬운 해(1~2) */
    marryYears: number[];
    /** 기혼: 갈등 주의 해(0~2) */
    cautionYears: number[];
    /** 자녀 인연이 선명해지는 해(1~2) */
    childYears: number[];
  };
  /** 대운 장이 연 단위로 짚을 수 있는 해 */
  daewoonYears: number[];
  /** 미래 연도별 언급 장 수(대운 장 제외, 편지 포함) */
  futureCount: Record<number, number>;
  futureMentions: number;
};

const ALL_CHAPTERS: ChapterId[] = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"];


export function ageInYear(chart: ChartFacts, year: number): number {
  const asOfYear = Number(chart.asOf.slice(0, 4));
  return year - asOfYear + chart.age;
}

/** 후보 달 순위: 분야 점수 → 좋은 달 먼저 → 이른 달 */
function rankMonths(chart: ChartFacts, field: FieldId, exclude: ReadonlySet<string>): string[] {
  const a = analysisOf(chart);
  const main = chart.yearRoles.main;
  const change = new Set(daewoonChangeYms(chart));
  return a.monthTags
    .filter((t) => t.ym.startsWith(`${main}-`) && isCandidateTag(t.tag) && !t.moving && !exclude.has(t.ym) && !change.has(t.ym))
    .map((t) => ({ t, sc: a.monthFields.find((m) => m.ym === t.ym)!.scores[field].score }))
    .sort((x, y) => y.sc - x.sc || y.t.star - x.t.star || x.t.ym.localeCompare(y.t.ym))
    .map((x) => x.t.ym);
}

export function buildTimingPlan(chart: ChartFacts): TimingPlan {
  const a = analysisOf(chart);
  const married = chart.maritalStatus === "married";
  const main = chart.yearRoles.main;
  const review = chart.yearRoles.review;
  const qChapter = hasQuestion(chart) ? fieldChapterOf(chart) : null;

  const months = buildFixedCoreMonths(chart);
  const timing = planQuestionTimingForChart(chart, months, daewoonChangeYms(chart));
  const questionMonths = hasQuestion(chart) ? ([timing.best, ...timing.second].filter(Boolean) as string[]).slice(0, LETTER_MONTHS_MAX) : [];

  const chapters = Object.fromEntries(
    ALL_CHAPTERS.map((c) => [c, { months: [], monthBasis: "", futureYears: [], futureBasis: "" } as ChapterTiming]),
  ) as Record<ChapterId, ChapterTiming>;

  // ---- 달
  chapters.threeYears.months = a.monthTags.map((t) => t.ym);
  chapters.threeYears.monthBasis = "months:threeYears(열두 달 블록·본문)";
  if (hasQuestion(chart)) {
    chapters.answer.months = questionMonths;
    chapters.answer.monthBasis = "months:question-timing";
    chapters.futureLetters.months = questionMonths;
    chapters.futureLetters.monthBasis = "months:question-timing(편지는 질문 시기 달만, 최대 3번)";
    if (qChapter && qChapter !== "love" && qChapter !== "marriage") {
      chapters[qChapter].months = questionMonths;
      chapters[qChapter].monthBasis = "months:question-timing";
    }
  }
  // 질문 시기 달은 질문 도메인이 쓰고, 연애·결혼 장의 달은 그것과 겹치지 않는다
  const used = new Set<string>(questionMonths);
  const pickOwn = (chapter: "love" | "marriage") => {
    if (qChapter === chapter) {
      chapters[chapter].months = questionMonths.slice(0, 2);
      chapters[chapter].monthBasis = "months:question-timing";
      return;
    }
    const field: FieldId = chapter === "love" ? "bond" : "marriage";
    const picked = rankMonths(chart, field, used).slice(0, 2).sort();
    picked.forEach((m) => used.add(m));
    chapters[chapter].months = picked;
    chapters[chapter].monthBasis = `months:field:${field}`;
  };
  pickOwn("love");
  pickOwn("marriage");

  // ---- 미래 연도
  const rows = a.years;
  const future = rows.filter((r) => r.year > main);
  const letterYear = main + 1;
  const letterFields = rows.find((r) => r.year === letterYear)?.top ?? [];
  const cap = new Map<number, number>(future.map((r) => [r.year, 0]));
  const assigned = new Map<ChapterId, number[]>(FUTURE_CHAPTERS.map((c) => [c, []]));
  const score = (c: ChapterId, y: number) => rows.find((r) => r.year === y)!.scores[CHAPTER_FIELD[c]!].score;
  const room = (c: ChapterId, y: number) => (assigned.get(c)!.length < 2 && !assigned.get(c)!.includes(y) && (cap.get(y) ?? 0) < FUTURE_CHAPTER_CAP);
  const put = (c: ChapterId, y: number) => {
    assigned.get(c)!.push(y);
    cap.set(y, (cap.get(y) ?? 0) + 1);
  };
  if (future.some((r) => r.year === letterYear)) cap.set(letterYear, 1); // 편지가 첫 미래 해를 쓴다
  const order = [...FUTURE_CHAPTERS].sort((x, y) => (y === qChapter ? 1 : 0) - (x === qChapter ? 1 : 0));
  // 1) 세 해가 모두 한 번 이상: 해마다 그 해 점수가 가장 높은 장 하나
  for (const r of [...future].sort((x, y) => (cap.get(x.year) ?? 0) - (cap.get(y.year) ?? 0))) {
    if ((cap.get(r.year) ?? 0) > 0 && r.year === letterYear) continue;
    const best = order.filter((c) => room(c, r.year) && assigned.get(c)!.length === 0).sort((x, y) => score(y, r.year) - score(x, r.year))[0];
    if (best) put(best, r.year);
  }
  // 2) 장마다 최소 한 해: 그 분야 점수가 가장 높은 해
  for (const c of order) {
    if (assigned.get(c)!.length > 0) continue;
    const best = future.filter((r) => room(c, r.year)).sort((x, y) => score(c, y.year) - score(c, x.year) || x.year - y.year)[0];
    if (best) put(c, best.year);
  }
  // 3) 둘째 해: 점수가 충분히 높은 해만
  const extra = FUTURE_CHAPTERS.flatMap((c) => future.map((r) => ({ c, y: r.year, s: score(c, r.year) }))).sort((x, y) => y.s - x.s || x.y - y.y);
  for (const x of extra) if (x.s >= SECOND_YEAR_MIN && room(x.c, x.y)) put(x.c, x.y);
  for (const c of FUTURE_CHAPTERS) {
    chapters[c].futureYears = [...assigned.get(c)!].sort();
    chapters[c].futureBasis = `years:field:${CHAPTER_FIELD[c]}`;
  }
  chapters.futureLetters.futureYears = future.some((r) => r.year === letterYear) ? [letterYear] : [];
  chapters.futureLetters.futureBasis = "years:letter(신년 다음 해 대표 분야)";

  // ---- 결혼·가정 장: 허용 연도(신년 + 배정된 미래 해) 안에서만
  const allowed = [main, ...chapters.marriage.futureYears].sort();
  const pickYears = (field: FieldId, n: number, min: number, from: number[] = allowed): number[] => {
    const ranked = from
      .map((y) => ({ y, s: rows.find((r) => r.year === y)!.scores[field].score }))
      .sort((p, q) => q.s - p.s || p.y - q.y);
    return ranked.filter((x, i) => i === 0 || x.s >= min).slice(0, n).map((x) => x.y).sort();
  };
  const marriage = {
    meetYears: married ? [] : pickYears("bond", 2, SECOND_YEAR_MIN),
    marryYears: married ? [] : pickYears("marriage", 2, SECOND_YEAR_MIN),
    cautionYears: married
      ? allowed.filter((y) => rows.find((r) => r.year === y)!.scores.marriage.flags.includes("갈등 주의") || rows.find((r) => r.year === y)!.scores.bond.flags.includes("갈등 주의"))
      : [],
    childYears: pickYears("child", 2, SECOND_YEAR_MIN),
  };
  if (married && marriage.cautionYears.length === 0) {
    const lowest = allowed.map((y) => ({ y, s: rows.find((r) => r.year === y)!.scores.marriage.score })).sort((p, q) => p.s - q.s || p.y - q.y)[0];
    if (lowest && lowest.s <= 5) marriage.cautionYears = [lowest.y];
  }

  chapters.daewoon.futureYears = future.map((r) => r.year);
  chapters.daewoon.futureBasis = "years:daewoon-flow(연 단위 흐름, 개수 제한 제외)";

  const futureCount: Record<number, number> = {};
  for (const r of future) futureCount[r.year] = 0;
  for (const c of [...FUTURE_CHAPTERS, "futureLetters" as ChapterId]) for (const y of chapters[c].futureYears) futureCount[y] = (futureCount[y] ?? 0) + 1;
  const futureMentions = Object.values(futureCount).reduce((s, n) => s + n, 0);

  return {
    married,
    questionChapter: qChapter,
    questionMonths,
    chapters,
    years: rows,
    letter: { year: letterYear, fields: letterFields },
    marriage,
    daewoonYears: rows.filter((r) => r.year >= review).map((r) => r.year),
    futureCount,
    futureMentions,
  };
}

/** 장 id → 분야 이름(기혼 여부에 따라) */
export function chapterFieldLabel(chapter: ChapterId, married: boolean): string | null {
  const f = CHAPTER_FIELD[chapter];
  return f ? fieldLabel(f, married) : null;
}
