import type { Concern } from "../birth";
import { analysisOf } from "./analysis/chart-analysis";
import type { ReportYears } from "../years";
import type { ChartFacts } from "./compute";
import type { IljuProfile } from "./ilju";

/** 고민 칩 6종 — 아씨 첫마디 맨 앞 한 줄 (바로 뒤에 hookLines[0]) */
export const CONCERN_OPENERS = {
  돈: "요즘 돈 생각에 잠이 잘 안 오는구나. 돈 얘기 전에, 너부터 볼게.",
  일: "일이 마음처럼 안 풀리는구나. 이유는 일보다 너한테 먼저 있어.",
  사랑: "사람 때문에 마음이 복잡하구나. 상대보다 네가 어떤 사람인지부터 볼게.",
  건강: "몸이 자꾸 신호를 보내는구나. 진단은 병원에서 받고, 나는 네가 어디서 무리하는지 볼게.",
  가족: "가족 일로 마음이 쓰이는구나. 가까운 사이일수록 네 성향이 크게 작동해.",
  방향: "어디로 가야 할지 막막하구나. 길을 고르기 전에, 너부터 제대로 보자.",
} as const satisfies Record<Concern, string>;

/**
 * 세운 천간 십신 10종 — "{신년}년은 …"에 붙는 테마 문장.
 * 십신은 신년 세운 천간을 일간 기준으로 본 값(chart.yearly[].tenGod[0]).
 */
export const YEAR_TEN_GOD_THEMES = {
  비견: "내 힘으로 판을 다시 짜는 해가 돼. 남한테 맡겨 둔 걸 하나씩 네 손으로 가져오는 흐름이야",
  겁재: "사람과 돈이 같이 들고 나는 해가 돼. 누구와 손잡느냐가 한 해를 갈라",
  식신: "네가 만든 게 밖으로 나가는 해가 돼. 미뤄 둔 걸 시작하기 좋은 흐름이야",
  상관: "참았던 말이 터져 나오는 해가 돼. 그 말을 어디에 쓰느냐가 관건이야",
  편재: "큰돈이 눈앞을 지나가는 해가 돼. 잡을 것과 흘려보낼 것을 가려야 해",
  정재: "벌고 모으는 손이 단단해지는 해가 돼. 한 방보다 꾸준히 쌓는 쪽이 이겨",
  편관: "무거운 책임이 어깨에 올라오는 해가 돼. 버틴 만큼 네 자리가 커지는 흐름이야",
  정관: "네 자리와 이름이 굳어지는 해가 돼. 지켜야 할 약속도 같이 늘어나",
  편인: "생각이 깊어지고 새로운 걸 배우는 해가 돼. 혼자 있는 시간이 답을 주는 흐름이야",
  정인: "도와주는 사람이 나타나는 해가 돼. 혼자 다 하려고 하면 그 손을 놓쳐",
} as const;

export type TenGodName = keyof typeof YEAR_TEN_GOD_THEMES;

/** 복기 티저. ○ 자리에 실제 월은 넣지 않고 클라이언트에도 ○로만 보낸다. */
export const REVIEW_TEASER_TEMPLATE =
  "{review}년 ○월 무렵은 네 기운이 한 해 중 가장 낮게 가라앉는 달이었어. 그때 유난히 지치고 예민했다면, 네 탓만은 아니었어.";

const PAST_HIT_TEMPLATE = "네가 {age}살 무렵, 삶의 판이 한 번 크게 바뀌었을 거야.";

const LOCK_BLUR_LINES = [
  "이 구간에 자세한 풀이가 이어진다.",
  "결제한 뒤에만 본문이 열린다.",
] as const;

const TEN_YEARS_DAYS = 3650;

export type DdayCard =
  | { kind: "daewoon"; days: number; label: string }
  | { kind: "opportunity"; days: number; label: string };

export type LockedBlock = {
  teaser: string;
  blurLines: string[];
};

export type PreviewPublicChart = {
  birthTimeKnown: boolean;
  pillars: ChartFacts["pillars"];
  elementCount: ChartFacts["elementCount"];
  ilju: string;
  dayMaster: ChartFacts["dayMaster"];
};

export type PreviewResult = {
  years: ReportYears;
  chart: PreviewPublicChart;
  open: {
    concernLine: string;
    hookLines: [string, string];
    pastHitLine: string;
    dday: DdayCard;
    weaknessTitle: string;
    questionQuote: string | null;
    questionTeaser: string | null;
  };
  locks: {
    calendar: LockedBlock;
    review: LockedBlock;
    yearTheme: LockedBlock;
    weaknesses: LockedBlock;
    moneyLove: LockedBlock;
  };
  payment: {
    hookLine: string;
    lockLine: string;
  };
  /** 미리보기에 보여 준 문장 묶음. 본 리포트 PREVIEW용. */
  previewText: string;
};

export function formatReviewTeaser(reviewYear: number): string {
  return REVIEW_TEASER_TEMPLATE.replace("{review}", String(reviewYear));
}

function seoulYmdParts(at: Date): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { y: n("year"), m: n("month"), d: n("day") };
}

function ymdToUtcDay(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function asOfSeoulYmd(asOfIso: string): string {
  const p = seoulYmdParts(new Date(asOfIso));
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/**
 * 복기 연도에서 이미 절입이 지난 달만 후보로 두고,
 * 월운 점수가 가장 낮은(기운이 가라앉는) 양력 월을 고른다. 동점이면 빠른 달.
 * asOf는 chart.asOf(Asia/Seoul). 후보가 없으면 복기 연도 전체에서 고른다.
 */
export function findLowestEnergyMonth(chart: ChartFacts, reviewYear?: number): number {
  const year = reviewYear ?? chart.yearRoles.review;
  const asOfDay = ymdToUtcDay(asOfSeoulYmd(chart.asOf));
  const inYear = chart.monthly.filter((m) => m.ym.startsWith(`${year}-`));
  if (inYear.length === 0) throw new Error("review months missing");

  const past = inYear.filter((m) => ymdToUtcDay(m.jieqiDate) <= asOfDay);
  const pool = past.length > 0 ? past : inYear;

  // 해석 엔진의 상대 순위가 가장 낮은(가장 기운이 가라앉는) 달. 순위는 겹치지 않는다
  const tags = analysisOf(chart).monthTags;
  const rank = (ym: string) => tags.find((t) => t.ym === ym)?.rank ?? 0;
  const best = pool.reduce((acc, m) => (rank(m.ym) > rank(acc.ym) ? m : acc), pool[0]);
  return Number(best.ym.slice(5, 7));
}

/** 최근 대운이 바뀐 만 나이. 아직 첫 대운 전이면 첫 대운 시작 나이. */
export function getLastDaewoonChangeAge(chart: ChartFacts): number {
  if (chart.daewoon.length === 0) return 0;
  const idx = chart.currentDaewoonIndex;
  if (idx < 0) return chart.daewoon[0].startAge;
  return chart.daewoon[idx].startAge;
}

/** asOf(서울 날짜) 기준 nextYmd까지 남은 일수. 당일이면 0. */
export function daysUntilYmd(nextYmd: string, asOfIso: string): number {
  return Math.max(0, ymdToUtcDay(nextYmd) - ymdToUtcDay(asOfSeoulYmd(asOfIso)));
}

/** 앞으로 남은 달 중 에너지 점수가 가장 높은(별 5에 해당하는) 가장 가까운 달. */
export function findNextOpportunityMonth(chart: ChartFacts): { ym: string; jieqiDate: string } {
  const asOfDay = ymdToUtcDay(asOfSeoulYmd(chart.asOf));
  const upcoming = chart.monthly.filter((m) => ymdToUtcDay(m.jieqiDate) >= asOfDay);
  const pool = upcoming.length > 0 ? upcoming : chart.monthly;
  // 해석 엔진 상대 순위가 가장 높은 달(움직임 큰 달은 순위가 높아도 좋은 달이 아니므로 뺀다)
  const tags = analysisOf(chart).monthTags;
  const usable = pool.filter((m) => !tags.find((t) => t.ym === m.ym)?.moving);
  const from = usable.length > 0 ? usable : pool;
  const rank = (ym: string) => tags.find((t) => t.ym === ym)?.rank ?? 99;
  const pick = from.reduce((acc, m) => (rank(m.ym) < rank(acc.ym) ? m : acc), from[0]);
  return { ym: pick.ym, jieqiDate: pick.jieqiDate };
}

export function buildDdayCard(chart: ChartFacts): DdayCard {
  const days = daysUntilYmd(chart.nextDaewoonDate, chart.asOf);
  if (days <= TEN_YEARS_DAYS) {
    return {
      kind: "daewoon",
      days,
      label: `네 인생의 큰 물길이 바뀌는 날까지 D-${days}`,
    };
  }
  const opp = findNextOpportunityMonth(chart);
  const oppDays = daysUntilYmd(opp.jieqiDate, chart.asOf);
  return {
    kind: "opportunity",
    days: oppDays,
    label: `다음 기회의 달까지 D-${oppDays}`,
  };
}

function yearThemeLine(chart: ChartFacts): string {
  const main = chart.yearly.find((y) => y.year === chart.yearRoles.main);
  if (!main) throw new Error("main year missing");
  const god = main.tenGod[0] as TenGodName;
  const theme = YEAR_TEN_GOD_THEMES[god];
  if (!theme) throw new Error(`unknown ten god: ${main.tenGod[0]}`);
  return `${chart.yearRoles.main}년은 ${theme}. 그런데 조심해야 할 달이 있어.`;
}

function blurLines(): string[] {
  return [...LOCK_BLUR_LINES];
}

export function buildPreview(chart: ChartFacts, ilju: IljuProfile): PreviewResult {
  const years = chart.yearRoles;
  const concern = chart.concern as Concern;
  const concernLine = CONCERN_OPENERS[concern] ?? CONCERN_OPENERS.방향;

  const hook0 = ilju.hookLines[0] ?? "";
  const hook1 = ilju.hookLines[1] ?? "";
  const hook2 = ilju.hookLines[2] ?? "";

  const pastAge = getLastDaewoonChangeAge(chart);
  const pastHitLine = PAST_HIT_TEMPLATE.replace("{age}", String(pastAge));
  const dday = buildDdayCard(chart);
  const weaknessTitle = ilju.weakness[0] ?? "네 안의 약한 고리";
  const yearTheme = yearThemeLine(chart);
  const reviewTeaser = formatReviewTeaser(years.review);

  const questionQuote = chart.question;
  const questionTeaser = questionQuote
    ? "네 질문, 읽었어. 답은 여기 적어두었다."
    : null;

  const calendarTeaser = `${years.main}년 월별 운세 달력`;
  const moneyLoveTeaser =
    "재물이 가장 크게 움직이는 시기, 그리고 인연이 들어오는 시기 — 둘 다 여기에 적어 뒀다.";
  const weaknessesTeaser = "폭발하는 약점 3가지";

  // 실제 최저 월은 계산만 하고 응답 본문·티저에는 넣지 않는다.
  findLowestEnergyMonth(chart);

  const open = {
    concernLine,
    hookLines: [hook0, hook1] as [string, string],
    pastHitLine,
    dday,
    weaknessTitle,
    questionQuote,
    questionTeaser,
  };

  const locks = {
    calendar: { teaser: calendarTeaser, blurLines: blurLines() },
    review: { teaser: reviewTeaser, blurLines: blurLines() },
    yearTheme: { teaser: yearTheme, blurLines: blurLines() },
    weaknesses: { teaser: weaknessesTeaser, blurLines: blurLines() },
    moneyLove: { teaser: moneyLoveTeaser, blurLines: blurLines() },
  };

  const payment = {
    hookLine: hook2,
    lockLine: "여기부터는 너만 봐야 하는 얘기야.",
  };

  const ddayPromptLine =
    dday.kind === "daewoon"
      ? "네 인생의 큰 물길이 바뀌는 시기가 다가오고 있어."
      : "다음 기회의 달이 다가오고 있어.";

  const previewParts = [
    concernLine,
    hook0,
    hook1,
    pastHitLine,
    ddayPromptLine,
    yearTheme,
    reviewTeaser,
    `약점: ${weaknessTitle}`,
    calendarTeaser,
    moneyLoveTeaser,
    payment.hookLine,
    payment.lockLine,
  ];
  if (questionQuote && questionTeaser) {
    previewParts.push(`「${questionQuote}」`, questionTeaser);
  }

  return {
    years,
    chart: {
      birthTimeKnown: chart.birthTimeKnown,
      pillars: chart.pillars,
      elementCount: chart.elementCount,
      ilju: chart.ilju,
      dayMaster: chart.dayMaster,
    },
    open,
    locks,
    payment,
    previewText: previewParts.filter(Boolean).join("\n"),
  };
}

/** PRD 4장 목차 제목. futureLetters의 {main}은 호출 쪽에서 치환. */
export const SECTION_TITLES: Record<string, string> = {
  intro: "혜안아씨의 첫마디",
  myeongsik: "사주명식풀이",
  daewoon: "평생 대운 흐름",
  threeYears: "복기·신년운",
  money: "재물운",
  career: "직업·성취운",
  love: "연애운",
  marriage: "결혼·가정운",
  health: "건강운",
  people: "인간관계",
  gaewoon: "개운법",
  answer: "아씨에게 물은 한 가지",
  futureLetters: "{main}년 12월 31일의 나에게서 온 편지",
};

/** 기혼이면 바뀌는 장 제목(연애 장은 부부 애정운, 결혼 장은 부부·가정운) */
export const SECTION_TITLES_MARRIED: Record<string, string> = {
  love: "부부 애정운",
  marriage: "부부·가정운",
};

/** 이혼·사별은 새 동반자 관점, 선택 안 함은 어느 상태도 가정하지 않는 중립 제목. 미혼은 기본 제목 */
export const SECTION_TITLES_BY_STATUS: Record<string, Record<string, string>> = {
  divorced: { love: "새 인연운", marriage: "새 동반자·가정운" },
  widowed: { love: "마음 기댈 인연운", marriage: "함께하는 삶·가정운" },
  unknown: { love: "관계·애정운", marriage: "동반자·가정운" },
};

/** PRD 4장 표 순서(0~12) */
export const SECTION_ORDER = [
  "intro",
  "myeongsik",
  "daewoon",
  "threeYears",
  "money",
  "career",
  "love",
  "marriage",
  "health",
  "people",
  "gaewoon",
  "answer",
  "futureLetters",
] as const;

/** 질문이 없을 때의 질문 장 제목(질문을 한 적이 없으니 "물은"이라 하지 않는다) */
export const ANSWER_TITLE_NO_QUESTION = "아씨가 짚어 주는 {main}년의 한 가지";

/** marital: boolean(기혼 여부, 옛 호출) 또는 혼인 상태 문자열 */
export function sectionTitle(id: string, mainYear: number, marital: boolean | string = false, noQuestion = false): string {
  if (id === "answer" && noQuestion) return ANSWER_TITLE_NO_QUESTION.replaceAll("{main}", String(mainYear));
  const status = marital === true ? "married" : marital === false ? "single" : marital;
  const raw = (status === "married" ? SECTION_TITLES_MARRIED[id] : SECTION_TITLES_BY_STATUS[status]?.[id]) ?? SECTION_TITLES[id] ?? id;
  return raw.replaceAll("{main}", String(mainYear));
}
