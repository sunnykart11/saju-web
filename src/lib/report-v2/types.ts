/** 열두 달 달 이름(AI가 정한다). 화면 칩·달력(.ics)·메일 요약이 이 값을 그대로 쓴다 */
export const MONTH_LABELS = ["좋은 달", "다지기 달", "쉬어 가는 달", "조심할 달"] as const;
type MonthLabel = (typeof MONTH_LABELS)[number];

/** 리포트 표지·달력·메일 요약용 핵심 값. AI 응답에서 그대로 옮긴다 */
export type ReportCore = {
  oneLine: string;
  keywords: string[];
  /** 신년 열두 달(ym=YYYY-MM, score=별점 1~5, tag=달 이름) */
  months: { ym: string; score: number; tag: MonthLabel }[];
};

/** 장: 한 줄 요약 + 고정 소제목들 + 근거 + 아씨의 한마디(장에 따라 빈 문자열) */
export type ChapterContent = {
  oneLine?: string;
  /** 소제목 순서대로(스키마 설명이 코드의 소제목 순서를 알려 준다) */
  sections: { heading: string; paragraphs: string[] }[];
  evidence?: string;
  advice?: string;
};

/** AI가 돌려주는 리포트 전체(JSON). 문장은 고치지 않고 저장한다 */
export type ReportContent = {
  oneLine: string;
  keywords: string[];
  intro: { paragraphs: string[] };
  myeongsik: ChapterContent;
  daewoon: ChapterContent;
  threeYears: ChapterContent;
  money: ChapterContent;
  career: ChapterContent;
  love: ChapterContent;
  marriage: ChapterContent;
  health: ChapterContent;
  people: ChapterContent;
  gaewoon: ChapterContent;
  answer: ChapterContent;
  /** 대운표 번호(1부터)마다 짧은 이름 */
  daewoonLabels: { index: number; label: string }[];
  /** 신년 열두 달 */
  months: { month: number; tag: MonthLabel; stars: number; body: string }[];
  /** 두 해 한눈에(복기·신년) */
  twoYears: { year: number; label: string; stars: number }[];
  /** 질문 장 첫머리 */
  answerOpening: string;
  futureLetter: { paragraphs: string[] };
};
