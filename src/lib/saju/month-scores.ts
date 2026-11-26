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
export function planQuestionTiming(months: CoreInsight["months"], mainYear: number): QuestionTimingPlan {
  const pool = months
    .filter((m) => m.ym.startsWith(`${mainYear}-`) && (GOOD_TAGS.has(m.tag) || m.tag === "다지기"))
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

export function formatQuestionTiming(plan: QuestionTimingPlan): string {
  const parts: string[] = [];
  if (plan.best) parts.push(`최적 ${ymKoShort(plan.best)}`);
  if (plan.second.length) parts.push(`차선 ${plan.second.map(ymKoShort).join("·")}`);
  if (plan.caution.length) parts.push(`조심할 달 ${plan.caution.map(ymKoShort).join("·")}은 결정 보류`);
  return parts.join(", ") || "뚜렷한 최적 달 없음";
}

export function buildQuestionTiming(months: CoreInsight["months"], mainYear: number): string {
  return formatQuestionTiming(planQuestionTiming(months, mainYear));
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
 * questionTiming 문자열에서 추천/최적/차선 절에 들어간 주의 태그 달을 제거한다.
 * ("결정 금지", "피해", "주의", "조심" 절에 나오는 주의 달은 그대로 유지)
 */
export function stripCautionMonthsFromTiming(
  questionTiming: string,
  cautionMonthsInMainYear: ReadonlySet<number>,
): string {
  if (!questionTiming || cautionMonthsInMainYear.size === 0) return questionTiming;

  const isCautionClause = (clause: string) => /금지|피하|피해|주의|조심|보류/.test(clause);

  const clauses = questionTiming.split(/(?<=,|·|\.)\s*/);
  const cleanedClauses: string[] = [];

  for (const rawClause of clauses) {
    if (isCautionClause(rawClause)) {
      cleanedClauses.push(rawClause);
      continue;
    }

    // 범위 표현 "6~7월" / "6~8월"에서 주의 달만 제외
    let c = rawClause.replace(/(\d{1,2})\s*~\s*(\d{1,2})\s*월/g, (full, aStr, bStr) => {
      const a = Number(aStr);
      const b = Number(bStr);
      if (a < 1 || b > 12 || a > b) return full;
      const kept: number[] = [];
      for (let m = a; m <= b; m++) {
        if (!cautionMonthsInMainYear.has(m)) kept.push(m);
      }
      if (kept.length === b - a + 1) return full;
      if (kept.length === 0) return "";
      if (kept.length === 1) return `${kept[0]}월`;
      // 연속이면 a~b월, 불연속이면 쉼표/중점 연결
      const contiguous = kept.every((v, idx) => idx === 0 || v === kept[idx - 1] + 1);
      return contiguous ? `${kept[0]}~${kept[kept.length - 1]}월` : kept.map((v) => `${v}월`).join("·");
    });

    // 단일 월 "2027년 6월 전후" / "6월"이 주의 달이면 제거
    c = c.replace(/(?:\d{4}년\s*)?(\d{1,2})\s*월(?:\s*전후)?/g, (full, mStr) => {
      const m = Number(mStr);
      return cautionMonthsInMainYear.has(m) ? "" : full;
    });

    c = c
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\s*,\s*,+/g, ",")
      .replace(/^\s*[,·]\s*|\s*[,·]\s*$/g, "")
      .trim();

    // 라벨만 남고 달이 전부 빠진 절(예: "차선", "최적")은 버린다
    if (!c || /^(?:최적|차선|추천|이동\s*최적|이직\s*최적|이동|이직)\s*[,·.]?$/.test(c)) {
      continue;
    }
    cleanedClauses.push(c);
  }

  return cleanedClauses
    .join(" ")
    .replace(/\s+,/g, ",")
    .replace(/,\s*$/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * core의 추천 달(peakMoneyYm, questionTiming)에 scoreMonthFortune 주의 태그 달이
 * 들어가면 코드에서 제거·교체하고, cautionYms도 고정 월별 목록과 일치시킨다.
 */
export function sanitizeCoreMonthConflicts(chart: ChartFacts, core: CoreInsight): CoreInsight {
  const fixedMonths = buildFixedCoreMonths(chart);
  const mainYear = chart.yearRoles.main;
  const cautionSet = new Set(getCautionYms(fixedMonths));
  const mainCautionYms = getCautionYms(fixedMonths, mainYear);

  // peakMoneyYm이 주의 달이면 신년 비주의 최고 점수 달로 교체
  let peakMoneyYm = core.peakMoneyYm;
  if (!peakMoneyYm || cautionSet.has(peakMoneyYm)) {
    const candidates = fixedMonths
      .filter((m) => m.ym.startsWith(`${mainYear}-`) && m.tag !== "주의")
      .sort((a, b) => b.score - a.score || a.ym.localeCompare(b.ym));
    if (candidates[0]) {
      peakMoneyYm = candidates[0].ym;
    }
  }

  // cautionYms는 주의 태그 달만 유지 (신년 주의 달 우선 포함)
  const mergedCaution = Array.from(
    new Set([
      ...core.cautionYms.filter((ym) => cautionSet.has(ym)),
      ...mainCautionYms,
    ]),
  );

  // 질문 시기는 AI가 아니라 코드가 한 달로 고정한다("전후" 같은 범위 표현 없음, 차선은 좋은 달·다지기 달만)
  const questionTiming = buildQuestionTiming(fixedMonths, mainYear);

  return {
    ...core,
    months: fixedMonths,
    peakMoneyYm,
    cautionYms: mergedCaution,
    questionTiming,
  };
}
