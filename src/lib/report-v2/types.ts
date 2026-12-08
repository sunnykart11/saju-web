/** 열두 달 달 이름(AI가 정한다). 화면 칩·달력(.ics)·메일 요약이 이 값을 그대로 쓴다 */
export const MONTH_LABELS = ["좋은 달", "다지기 달", "쉬어 가는 달", "조심할 달"] as const;
type MonthLabel = (typeof MONTH_LABELS)[number];

/** 뼈대의 달 평가(좋음/보통/조심) */
export const MONTH_TONES = ["좋음", "보통", "조심"] as const;
/** 뼈대의 분야별 좋은 달·조심 달 */
export const FIELDS = ["돈", "일", "연애", "건강"] as const;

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

/** 1단계 뼈대(작은 JSON). 본문 세 호출이 모두 이 값을 따른다 */
export type Skeleton = {
  oneLine: string;
  keywords: string[];
  /** 핵심 성향 3가지(한 줄씩) */
  traits: string[];
  /** 장마다 핵심 메시지 한 줄 */
  chapterMessages: { chapter: string; message: string; basis: string }[];
  months: { month: number; tag: MonthLabel; stars: number; tone: (typeof MONTH_TONES)[number] }[];
  twoYears: { year: number; label: string; stars: number }[];
  daewoonLabels: { index: number; label: string }[];
  fieldMonths: { field: (typeof FIELDS)[number]; good: number[]; caution: number[] }[];
  /** 답변 장의 답(해·달) */
  answerWhen: { year: number; months: number[]; note: string };
};

/** 본문 A: 답변 장 + 명식풀이 + 대운 */
export type PartA = { answerOpening: string; answer: ChapterContent; myeongsik: ChapterContent; daewoon: ChapterContent };
export type KeyMonth = { month: number; keyword: string; check: string; act: string; avoid: string };
/** 본문 B: 복기·신년(열두 달 본문 + 핵심 달 가이드) + 재물 + 직업 */
export type PartB = { threeYears: ChapterContent; monthBodies: { month: number; body: string }[]; keyMonths: KeyMonth[]; money: ChapterContent; career: ChapterContent };
/** 본문 C: 연애 + 결혼·가정 + 건강 + 인간관계 + 개운 + 편지 */
export type PartC = { love: ChapterContent; marriage: ChapterContent; health: ChapterContent; people: ChapterContent; gaewoon: ChapterContent; futureLetter: { paragraphs: string[] } };

/** 저장하는 리포트 전체(뼈대 + 본문 셋을 합친 것). 문장은 고치지 않는다 */
export type ReportContent = Omit<PartA & PartB & PartC, "monthBodies"> & {
  skeleton: Skeleton;
  oneLine: string;
  keywords: string[];
  daewoonLabels: { index: number; label: string }[];
  /** 신년 열두 달: 달 이름·별점은 뼈대, 본문은 B */
  months: { month: number; tag: MonthLabel; stars: number; body: string }[];
  twoYears: { year: number; label: string; stars: number }[];
};
