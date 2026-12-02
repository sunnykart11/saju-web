/**
 * 월별 점수·태그는 해석 엔진(analysis)만 정한다 (Haiku가 정하지 않음).
 * 미리보기 별점·CoreInsight.months·본문이 같은 값. 달 이름은 24개월 상대 순위, 움직임 큰 달은 별점 ≤3.
 */
import { yearStarsOf, yearThemeKeyword } from "../report/year-tone";
import type { ChartFacts } from "./compute";
import { analysisOf } from "./analysis/chart-analysis";
import { groupOfGod, type Group } from "./analysis/tables";
import type { LuckEffect } from "./analysis/types";
import { starForTag } from "./analysis/month-tags";
import type { CoreInsight } from "../ai/types";
import { classifyQuestion } from "../report/question-type";
import { isPregnantQuestion, questionFocusFor } from "../report/question-intent";

export type MonthScoreTag = CoreInsight["months"][number]["tag"];
export { starForTag };

/** ChartFacts.monthly → CoreInsight.months (결정적) */
export function buildFixedCoreMonths(chart: ChartFacts): CoreInsight["months"] {
  const tags = analysisOf(chart).monthTags;
  return chart.monthly.map((m) => {
    const t = tags.find((x) => x.ym === m.ym);
    if (!t) throw new Error(`month tag missing: ${m.ym}`);
    return { ym: m.ym, score: t.star, tag: t.tag };
  });
}

/**
 * 결제일 이전(이미 지났거나 결제일이 들어 있는 달) 달들. 질문 시기·분야 장·편지의 달 후보에서 뺀다.
 * 1~6월 결제는 신년 해의 앞 달들이 이미 지난 달이다(예: 결제 2027-06-25 → 2027-05는 지난 달).
 */
export function pastYmsOf(chart: ChartFacts): string[] {
  return chart.monthly.filter((m) => m.tense !== "future").map((m) => m.ym);
}

/** 결제일보다 앞선 지난 달만(결제일이 든 "지금 달"은 뺀다). 지금 달은 두 문장(요즘 + 남은 날에는)이므로 한 문장으로 줄이면 안 된다. */
export function pastOnlyYmsOf(chart: ChartFacts): string[] {
  return chart.monthly.filter((m) => m.tense === "past").map((m) => m.ym);
}

/** 열두 달에서 좋은 달(기회·재물·귀인·연애)이 아닌 달 — "가장 좋은 달" 같은 최상급을 쓰면 안 되는 달 */
export function plainYmsOf(chart: ChartFacts): string[] {
  const good = new Set(["기회", "재물", "귀인", "연애"]);
  return buildFixedCoreMonths(chart).filter((m) => !good.has(m.tag)).map((m) => m.ym);
}

/** 이 달이 결제일 기준 지난 달(past)·결제일이 든 달(current)·이후 달(future)인가 */
export function tenseOfMonth(chart: ChartFacts, ym: string): "past" | "current" | "future" {
  return chart.monthly.find((m) => m.ym === ym)?.tense ?? "future";
}

/** 이 달이 결제일 이후의 달(추천·미래형을 쓸 수 있는 달)인가 */
export function isFutureMonth(chart: ChartFacts, ym: string): boolean {
  return chart.monthly.find((m) => m.ym === ym)?.tense === "future";
}

/** 고객용 달 이름 통일 (제목·프롬프트·본문 공통) */
export function monthTagToCustomerLabel(tag: MonthScoreTag): string {
  switch (tag) {
    case "주의":
      return "조심할 달";
    case "휴식":
      return "쉬어 가는 달";
    case "다지기":
      return "다지기 달";
    case "기회":
    case "재물":
    default:
      return "좋은 달";
  }
}

/** 프롬프트용 등급 말 — 고객용 달 이름으로 통일 (숫자 점수는 넣지 않음) */
export function monthScoreToGrade(score: 1 | 2 | 3 | 4 | 5): string {
  if (score >= 4) return "좋은 달";
  if (score <= 1) return "조심할 달";
  if (score <= 2) return "쉬어 가는 달";
  return "다지기 달";
}

export type PromptMonth = { ym: string; tag: MonthScoreTag; grade: string };

/** AI 프롬프트에 넘기는 월 목록 (score 숫자 없음, 고객용 달 이름 통일) */
export function buildPromptMonths(
  months: CoreInsight["months"] | ReturnType<typeof buildFixedCoreMonths>,
): PromptMonth[] {
  return months.map((m) => ({
    ym: m.ym,
    tag: m.tag,
    grade: monthTagToCustomerLabel(m.tag),
  }));
}

/* 질문 시기 — 코드가 한 달로 고정 */
function ymKoShort(ym: string): string {
  return `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;
}


const GOOD_TAGS = new Set(["기회", "귀인", "재물", "연애"]);

/** 질문 시기·연애·결혼·재물 정점의 달 후보는 좋은 달·다지기 달에서만 고른다(쉬어 가는 달·조심할 달 불가) */
export const isCandidateTag = (tag: string): boolean => GOOD_TAGS.has(tag) || tag === "다지기";
const TAG_RANK: Record<string, number> = { 기회: 4, 귀인: 4, 재물: 3, 연애: 3, 다지기: 2 };

export type QuestionTimingPlan = {
  best: string | null;
  second: string[];
  caution: string[];
};

/**
 * 질문 시기 결론을 코드가 정한다.
 * - 최적: 신년 달 중 좋은 달·다지기 달에서 등급(기회>재물>다지기) → 별점 → 이른 달 순으로 1개
 * - 차선: 같은 후보에서 다음 2개(시간순). 조심할 달·쉬어 가는 달은 절대 넣지 않는다
 * - "전후·쯤"처럼 범위를 넓히는 표현은 쓰지 않는다
 */
export function planQuestionTiming(
  months: CoreInsight["months"],
  mainYear: number,
  /** 대운이 바뀌는 달(예: 2027-08)은 이직·결정 최적·차선 후보에서 뺀다 */
  excludeYms: readonly string[] = [],
): QuestionTimingPlan {
  const excluded = new Set(excludeYms);
  const pool = months
    .filter((m) => m.ym.startsWith(`${mainYear}-`) && !excluded.has(m.ym) && (GOOD_TAGS.has(m.tag) || m.tag === "다지기"))
    .sort(
      (a, b) =>
        (TAG_RANK[b.tag] ?? 0) - (TAG_RANK[a.tag] ?? 0) || b.score - a.score || a.ym.localeCompare(b.ym),
    );
  const best = pool[0]?.ym ?? null;
  const second = pool
    .slice(1, 3)
    .map((m) => m.ym)
    .sort();
  const caution = months
    .filter((m) => m.ym.startsWith(`${mainYear}-`) && m.tag === "주의")
    .map((m) => m.ym)
    .sort();
  return { best, second, caution };
}


/* ---------------------------------------------------------------- 질문 분류별 시기 */

type TimingType = ReturnType<typeof classifyQuestion>;

const groupsOf = (w: LuckEffect): [Group, Group] => [groupOfGod(w.stemGod), groupOfGod(w.branchGod)];
const weightOf = (w: LuckEffect, g: Group): number => (groupsOf(w)[0] === g ? 2 : 0) + (groupsOf(w)[1] === g ? 1 : 0);
const HARD = new Set(["육충", "삼형", "형(일부)", "상형", "자형"]);

/**
 * 질문 분류별 달 점수(null이면 이 질문의 후보가 아님).
 * 돈: 재성이 움직이고 일간이 감당할 힘(비겁·인성, 용신 쪽)이 있는 달. 일: 관성·인성. 연애·결혼: 여성은 관성, 남성은 재성 + 일지 합 + 일간 합.
 */
export function typedMonthScore(chart: ChartFacts, w: LuckEffect, type: TimingType): number | null {
  const tier = w.stemTier + w.branchTier;
  const base = (tier >= 0 ? 1 : 0) + (w.raw >= 9 ? 1 : 0);
  switch (type) {
    case "money": {
      const mover = weightOf(w, "재성");
      if (mover === 0) return null;
      const bear = weightOf(w, "비겁") + weightOf(w, "인성") > 0 ? 1 : 0;
      return mover + bear + base;
    }
    case "career": {
      const s = weightOf(w, "관성") + weightOf(w, "인성");
      return s === 0 ? null : s + base;
    }
    case "love":
    case "marriage": {
      const spouse = weightOf(w, chart.gender === "F" ? "관성" : "재성");
      const dayHap = w.relations.some((r) => ["육합", "삼합", "반합"].includes(r.kind) && r.items.some((i) => i.slot === "dayBranch")) ? 2 : 0;
      const stemHap = w.relations.some((r) => r.kind === "천간합" && r.items.some((i) => i.slot === "dayStem")) ? 2 : 0;
      const sum = spouse + dayHap + stemHap;
      return sum === 0 ? null : sum + base;
    }
    default:
      return null;
  }
}

/**
 * 질문 분류 쪽 달 신호(문장). 신호가 없으면 null — 그 달은 질문 달 후보에서 뺀다.
 * 자녀: 자녀 별(여성 식상·남성 관성)이 들어오거나 시주(자녀·말년 자리)와 합·충이 걸린 달.
 * variant로 같은 신호를 달마다 다른 말로 쓴다.
 */
const HOUR_REL = new Set(["육합", "삼합", "반합", "방합", "천간합", "육충", "천간충", "삼형", "형(일부)", "상형", "자형"]);
export function questionMonthSignal(chart: ChartFacts, w: LuckEffect, type: TimingType, variant = 0): string | null {
  const v = ((variant % 3) + 3) % 3;
  if (type === "child") {
    const g: Group = chart.gender === "F" ? "식상" : "관성";
    const star = groupOfGod(w.stemGod) === g || groupOfGod(w.branchGod) === g;
    const rel = w.relations.some((r) => HOUR_REL.has(r.kind) && r.items.some((i) => i.slot === "hourBranch" || i.slot === "hourStem"));
    if (!star && !rel) return null;
    // 열두 달 문장 금지어(십신 풀이 말·궁위 이름·자녀)를 피해 생활 말로 쓴다
    const S = ["가족을 꾸리는 이야기가 마음에 올라와", "가족 계획을 편하게 말로 꺼내게 돼", "앞날의 가족 그림이 머릿속에서 구체적으로 그려져"];
    const R = ["가족 계획 이야기가 선명해져", "가족을 어떻게 꾸릴지 생각이 구체적으로 정리돼", "앞날의 가족 그림을 다시 맞춰 보게 돼"];
    return star && rel ? `${S[v]}, ${R[(v + 1) % 3]}` : star ? S[v] : R[v];
  }
  if (type === "money" || type === "career" || type === "love" || type === "marriage") {
    if (typedMonthScore(chart, w, type) == null) return null;
    const T: Record<string, string[]> = {
      money: ["돈의 흐름이 움직이고 받쳐 줄 힘도 있어 돈 이야기가 풀려", "수입과 돈의 흐름이 움직이고 감당할 힘도 받쳐 줘", "돈이 오가는 일이 늘고 그 돈을 지킬 힘도 같이 붙어"],
      career: ["직장 자리와 도움이 들어와 이직 이야기가 움직여", "맡은 책임과 도움이 같이 들어와 자리가 달라져", "인정받을 자리와 받쳐 줄 사람이 함께 들어와"],
      love: ["마음이 가는 사람과의 인연이 움직여 관계 이야기가 구체적으로 나와", "끌리는 사람과 가까워질 계기가 생겨", "서로의 마음을 확인할 기회가 열려"],
      marriage: ["관계가 앞날 이야기로 이어지는 흐름이 움직여 구체적인 대화가 나와", "함께할 앞날을 맞춰 보는 자리가 생겨", "두 사람의 생각이 하나로 모이는 계기가 들어와"],
    };
    if (chart.maritalStatus === "married" && (type === "love" || type === "marriage")) {
      const M: Record<string, string[]> = {
        love: ["배우자와 마음이 가까워질 이야기가 늘어", "배우자와 서로의 마음을 확인할 시간이 생겨", "배우자에게 고마움을 표현할 계기가 들어와"],
        marriage: ["가정의 앞날을 함께 맞춰 보는 대화가 늘어", "집안 계획을 두고 부부의 생각이 하나로 모여", "함께 꾸리는 살림 이야기가 구체적으로 나와"],
      };
      return M[type][v];
    }
    return T[type][v];
  }
  return null;
}

/** 건강: 충·형이 겹치거나 기신 쪽 기운이 크게 들어오는 달은 피할 달 */
function healthAvoid(w: LuckEffect): boolean {
  return w.relations.some((r) => HARD.has(r.kind)) || w.stemTier + w.branchTier <= -2;
}

/**
 * 질문 분류에 맞는 시기 결론(코드가 정한다). 후보는 신년의 좋은 달·다지기 달 중 움직임 큰 달이 아닌 달.
 * 분류별 점수가 높은 달이 최적, 다음 둘이 차선. 건강은 충형·기신이 겹치는 달을 피할 달(조심할 달)로 둔다.
 */
export function planQuestionTimingForChart(
  chart: ChartFacts,
  months: CoreInsight["months"],
  excludeYms: readonly string[] = [],
): QuestionTimingPlan {
  // 이미 임신 중인 질문은 '가족 계획 달'이 아니라 엄마 몸을 챙기고 출산 준비를 해 두기 좋은 달(건강 점수)로 고른다
  const type = isPregnantQuestion(chart.question, chart.concern) ? "health" : classifyQuestion(chart.question, chart.concern);
  const mainYear = chart.yearRoles.main;
  const a = analysisOf(chart);
  // 결제일 이전 달은 최적·차선·조심할 달 어디에도 쓰지 않는다
  const past = new Set(pastYmsOf(chart));
  excludeYms = [...excludeYms, ...past];
  const excluded = new Set(excludeYms);
  const eff = (ym: string) => a.wolun.find((w) => w.id === `wolun:${ym}`);
  const main = months.filter((m) => m.ym.startsWith(`${mainYear}-`));
  // 같은 분야 신호가 있는 '좋은 달'을 먼저, 좋은 달이 모자랄 때만 다지기 달에서 고른다(점수 순서는 유지)
  const tagOfYm = new Map(months.map((m) => [m.ym, m.tag]));
  const isGoodTag = (ym: string) => GOOD_TAGS.has(tagOfYm.get(ym) ?? "");
  const goodFirst = <T,>(arr: T[], ymOf: (x: T) => string): T[] => [...arr.filter((x) => isGoodTag(ymOf(x))), ...arr.filter((x) => !isGoodTag(ymOf(x)))];
  const usable = main.filter((m) => !excluded.has(m.ym) && m.tag !== "주의" && m.tag !== "휴식" && !eff(m.ym)?.moving);
  let caution = main.filter((m) => m.tag === "주의" && !past.has(m.ym)).map((m) => m.ym);
  // 후보가 모자랄 때의 기본 계획도 결제일 이전 달을 조심할 달로 말하지 않는다
  const fallback = () => {
    const fb = planQuestionTiming(months, mainYear, excludeYms);
    return { ...fb, caution: fb.caution.filter((ym) => !past.has(ym)) };
  };

  if (type === "health") {
    const avoid = main.filter((m) => { const w = eff(m.ym); return !!w && healthAvoid(w); }).map((m) => m.ym);
    caution = [...new Set([...caution, ...avoid.filter((ym) => !past.has(ym))])].sort();
    const pool = goodFirst(
      usable
        .filter((m) => !caution.includes(m.ym))
        .sort((x, y) => (eff(y.ym)?.raw ?? 0) - (eff(x.ym)?.raw ?? 0) || y.score - x.score || x.ym.localeCompare(y.ym)),
      (m) => m.ym,
    );
    if (pool.length === 0) return fallback();
    return { best: pool[0].ym, second: pool.slice(1, 3).map((m) => m.ym).sort(), caution };
  }
  // 자녀(부부·가정 점수)·가족(사람 점수)·시험(일 점수): 분야 월 점수가 높은 달. 임신 달이 아니라 "계획을 이야기하기 좋은 달"이다
  const FIELD_OF_TYPE: Partial<Record<TimingType, "child" | "people" | "work">> = { child: "child", family: "people", exam: "work" };
  const tf = FIELD_OF_TYPE[type];
  if (tf) {
    // 자녀 질문: 자녀 신호(자녀 별 입성·시주와의 합·충)가 없는 달은 후보에서 뺀다(2개 이상 남으면)
    const rankBy = (list: typeof usable) =>
      list
        .map((m) => ({ m, sc: a.monthFields.find((x) => x.ym === m.ym)?.scores[tf].score ?? 0 }))
        .sort((x, y) => y.sc - x.sc || y.m.score - x.m.score || x.m.ym.localeCompare(y.m.ym));
    const hasSig = (ym: string) => { const w = eff(ym); return !!w && questionMonthSignal(chart, w, "child") != null; };
    const sigRanked = type === "child" ? rankBy(usable.filter((m) => hasSig(m.ym))) : [];
    // 신호가 없는 달은 후보에서 뺀다(신호 있는 달이 2개 미만일 때만 점수 순으로 채운다)
    const ranked0 = type !== "child" ? rankBy(usable) : sigRanked.length >= 2 ? sigRanked : [...sigRanked, ...rankBy(usable.filter((m) => !hasSig(m.ym)))];
    const ranked = goodFirst(ranked0, (x) => x.m.ym);
    if (ranked.length === 0) return fallback();
    return { best: ranked[0].m.ym, second: ranked.slice(1, 3).map((x) => x.m.ym).sort(), caution };
  }
  if (type === "money" || type === "career" || type === "love" || type === "marriage") {
    const scored = goodFirst(
      usable
        .map((m) => ({ m, sc: eff(m.ym) ? typedMonthScore(chart, eff(m.ym)!, type) : null }))
        .filter((x): x is { m: (typeof usable)[number]; sc: number } => x.sc != null)
        .sort((x, y) => y.sc - x.sc || y.m.score - x.m.score || x.m.ym.localeCompare(y.m.ym)),
      (x) => x.m.ym,
    );
    if (scored.length === 0) return fallback();
    return { best: scored[0].m.ym, second: scored.slice(1, 3).map((x) => x.m.ym).sort(), caution };
  }
  return fallback();
}

/** 재물이 움직이고 감당할 힘이 있는 신년 좋은 달·다지기 달(없으면 그 후보 중 별점이 가장 높은 달) */
export function peakMoneyYmFor(chart: ChartFacts, months: CoreInsight["months"]): string | null {
  const a = analysisOf(chart);
  const past = new Set(pastYmsOf(chart));
  const main = months.filter((m) => m.ym.startsWith(`${chart.yearRoles.main}-`) && isCandidateTag(m.tag) && !past.has(m.ym));
  const scored = main
    .map((m) => ({ m, w: a.wolun.find((x) => x.id === `wolun:${m.ym}`) }))
    .filter((x) => x.w && !x.w.moving)
    .map((x) => ({ m: x.m, sc: typedMonthScore(chart, x.w!, "money") }))
    .filter((x): x is { m: (typeof main)[number]; sc: number } => x.sc != null)
    .sort((x, y) => y.sc - x.sc || y.m.score - x.m.score || x.m.ym.localeCompare(y.m.ym));
  return scored[0]?.m.ym ?? null;
}

export function formatQuestionTiming(plan: QuestionTimingPlan): string {
  const parts: string[] = [];
  if (plan.best) parts.push(`최적 ${ymKoShort(plan.best)}`);
  if (plan.second.length) parts.push(`차선 ${plan.second.map(ymKoShort).join("·")}`);
  if (plan.caution.length) parts.push(`조심할 달 ${plan.caution.map(ymKoShort).join("·")}은 결정 보류`);
  return parts.join(", ") || "뚜렷한 최적 달 없음";
}

export function buildQuestionTiming(
  months: CoreInsight["months"],
  mainYear: number,
  excludeYms: readonly string[] = [],
): string {
  return formatQuestionTiming(planQuestionTiming(months, mainYear, excludeYms));
}

/** 대운 교체가 있는 달(ym). 없으면 빈 배열 */
export function daewoonChangeYms(chart: ChartFacts): string[] {
  return chart.nextDaewoonDate ? [chart.nextDaewoonDate.slice(0, 7)] : [];
}

/**
 * 핵심 한 줄에 AI가 쓴 월·시기 표현을 코드가 정한 최적 달 하나로 맞춘다("4월 이후" 같은 다른 시기가 남지 않게).
 * 월 표현이 없으면 그대로 둔다.
 */
export function unifyOneLineTiming(oneLine: string, bestYm: string | null): string {
  if (!bestYm) return oneLine;
  const label = `${bestYm.slice(0, 4)}년 ${Number(bestYm.slice(5, 7))}월`;
  return oneLine
    .replace(/(?:\d{4}년\s*)?\d{1,2}월(?:\s*(?:이후|전후|쯤|무렵|경|부터|중심))?/g, label)
    .replace(/대운\s*전환(?:\s*(?:기|시점))?\s*전후/g, "")
    .replace(new RegExp(`(${label})(?:\\s*${label})+`, "g"), label)
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.])/g, "$1");
}


/** 화면 맨 위 별점용: 신년(mainYear) 열두 달만 추출 */
export function selectMainYearMonths<T extends { ym: string }>(
  months: readonly T[],
  mainYear: number,
): T[] {
  const prefix = `${mainYear}-`;
  // 폴백 없음: 신년 12개월이 아니면 빈 배열이 아니라 있는 만큼만 돌려주고, 화면은 12개일 때만 그린다(감사에서 치명 처리)
  return months.filter((x) => x.ym.startsWith(prefix)).slice(0, 12);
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

/** 주의 태그 달 목록 (ym) */
export function getCautionYms(months: readonly CoreInsight["months"][number][], year?: number): string[] {
  return months
    .filter((m) => m.tag === "주의" && (!year || m.ym.startsWith(`${year}-`)))
    .map((m) => m.ym);
}

/** 추천 달 목록 (주의 태그 제외, score >= 4 우선, 없으면 다지기/재물 등 비주의 달) */
export function getRecommendedYms(
  months: readonly CoreInsight["months"][number][],
  year?: number,
): string[] {
  const pool = months.filter((m) => m.tag !== "주의" && (!year || m.ym.startsWith(`${year}-`)));
  const high = pool.filter((m) => m.score >= 4);
  if (high.length > 0) return high.map((m) => m.ym);
  return pool.filter((m) => m.score >= 3).map((m) => m.ym);
}

/**
 * core의 추천 달(peakMoneyYm, questionTiming)에 scoreMonthFortune 주의 태그 달이
 * 들어가면 코드에서 제거·교체하고, cautionYms도 고정 월별 목록과 일치시킨다.
 */
export function sanitizeCoreMonthConflicts(chart: ChartFacts, core: CoreInsight): CoreInsight {
  const fixedMonths = buildFixedCoreMonths(chart);
  const mainYear = chart.yearRoles.main;
  const cautionSet = new Set(getCautionYms(fixedMonths));

  // peakMoneyYm이 주의 달이면 신년 비주의 최고 점수 달로 교체
  let peakMoneyYm = core.peakMoneyYm;
  // 재물 최고 달은 재성이 움직이고 감당할 힘이 있는 달(질문 분류와 상관없이 재물 기준)
  peakMoneyYm = peakMoneyYmFor(chart, fixedMonths) ?? peakMoneyYm;
  const peakTag = fixedMonths.find((m) => m.ym === peakMoneyYm)?.tag;
  if (!peakMoneyYm || cautionSet.has(peakMoneyYm) || !peakTag || !isCandidateTag(peakTag)) {
    const candidates = fixedMonths
      .filter((m) => m.ym.startsWith(`${mainYear}-`) && isCandidateTag(m.tag) && isFutureMonth(chart, m.ym))
      .sort((a, b) => b.score - a.score || a.ym.localeCompare(b.ym));
    if (candidates[0]) {
      peakMoneyYm = candidates[0].ym;
    }
  }

  // cautionYms는 두 해의 주의 태그 달 전부(감사가 태그와 1:1로 대조한다)
  const mergedCaution = [...cautionSet].sort();

  // 질문 시기는 AI가 아니라 코드가 한 달로 고정한다("전후" 같은 범위 표현 없음, 차선은 좋은 달·다지기 달만)
  const timingPlan = planQuestionTimingForChart(chart, fixedMonths, daewoonChangeYms(chart));
  const questionTiming = formatQuestionTiming(timingPlan);

  return {
    ...core,
    oneLine: unifyOneLineTiming(core.oneLine, timingPlan.best),
    questionType: classifyQuestion(chart.question, chart.concern),
    questionFocus: questionFocusFor(chart.question, chart.concern),
    months: fixedMonths,
    // 두 해 한눈에 별점은 AI가 아니라 코드가 연도 점수로 정한다(전부 ★3으로 나오던 문제)
    yearThemes: core.yearThemes.map((y) => ({ ...y, keyword: yearThemeKeyword(chart, y.year) || y.keyword, score: yearStarsOf(chart, y.year) })),
    peakMoneyYm,
    cautionYms: mergedCaution,
    questionTiming,
  };
}
