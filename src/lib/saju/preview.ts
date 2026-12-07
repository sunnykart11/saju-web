import type { ReportYears } from "../years";
import type { ChartFacts } from "./compute";

type PreviewPublicChart = {
  birthTimeKnown: boolean;
  pillars: ChartFacts["pillars"];
  elementCount: ChartFacts["elementCount"];
  ilju: string;
  dayMaster: ChartFacts["dayMaster"];
};

/** 결제 전 화면용 공개 값(명식 표). 해석 문장은 없다 */
export type PreviewResult = {
  years: ReportYears;
  chart: PreviewPublicChart;
};

export function buildPreview(chart: ChartFacts): PreviewResult {
  return {
    years: chart.yearRoles,
    chart: {
      birthTimeKnown: chart.birthTimeKnown,
      pillars: chart.pillars,
      elementCount: chart.elementCount,
      ilju: chart.ilju,
      dayMaster: chart.dayMaster,
    },
  };
}

/** PRD 4장 목차 제목. futureLetters의 {main}은 호출 쪽에서 치환. */
const SECTION_TITLES: Record<string, string> = {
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
const SECTION_TITLES_MARRIED: Record<string, string> = {
  love: "부부 애정운",
  marriage: "부부·가정운",
};

/** 이혼·사별은 새 동반자 관점, 선택 안 함은 어느 상태도 가정하지 않는 중립 제목. 미혼은 기본 제목 */
const SECTION_TITLES_BY_STATUS: Record<string, Record<string, string>> = {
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
const ANSWER_TITLE_NO_QUESTION = "아씨가 짚어 주는 {main}년의 한 가지";

/** marital: boolean(기혼 여부, 옛 호출) 또는 혼인 상태 문자열 */
export function sectionTitle(id: string, mainYear: number, marital: boolean | string = false, noQuestion = false): string {
  if (id === "answer" && noQuestion) return ANSWER_TITLE_NO_QUESTION.replaceAll("{main}", String(mainYear));
  const status = marital === true ? "married" : marital === false ? "single" : marital;
  const raw = (status === "married" ? SECTION_TITLES_MARRIED[id] : SECTION_TITLES_BY_STATUS[status]?.[id]) ?? SECTION_TITLES[id] ?? id;
  return raw.replaceAll("{main}", String(mainYear));
}
