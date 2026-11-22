/**
 * 장별 고정 구조. 분량은 글자 수 기준.
 * 리포트 전체 ≈ 5만 자(= A4 약 50장): FIELD 7×4,000 + LONG 4×5,000 = 48,000.
 */

export type OutlineItem = {
  heading: string;
  minChars: number;
  maxChars: number;
};

export type SectionOutline = {
  /** 목표 저장 글자 수 (분량 경고 ±20% 기준) */
  targetChars: number;
  targetCharsMin: number;
  targetCharsMax: number;
  items: readonly OutlineItem[];
};

function sumMax(items: readonly OutlineItem[]): number {
  return items.reduce((s, i) => s + i.maxChars, 0);
}

function sumMin(items: readonly OutlineItem[]): number {
  return items.reduce((s, i) => s + i.minChars, 0);
}

/** 분야 장 ≈ 4,000자 */
const FIELD_THEME_ITEMS: OutlineItem[] = [
  { heading: "한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "전체 흐름", minChars: 700, maxChars: 850 },
  { heading: "기회·강점", minChars: 750, maxChars: 900 },
  { heading: "주의·약점", minChars: 750, maxChars: 900 },
  { heading: "시기(기회 달·주의 달)", minChars: 800, maxChars: 950 },
  { heading: "실천", minChars: 400, maxChars: 500 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 160, maxChars: 220 },
];

const FIELD_OUTLINE: SectionOutline = {
  targetChars: 4000,
  targetCharsMin: sumMin(FIELD_THEME_ITEMS),
  targetCharsMax: sumMax(FIELD_THEME_ITEMS),
  items: FIELD_THEME_ITEMS,
};

/** 첫마디+마지막 말 ≈ 5,000자 */
const INTRO_LETTER_ITEMS: OutlineItem[] = [
  { heading: "## 첫마디 · 한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "## 첫마디 · 본문(3~4단락)", minChars: 1900, maxChars: 2300 },
  { heading: "## 첫마디 · 근거·한마디", minChars: 160, maxChars: 220 },
  { heading: "## 마지막 말 · 한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "## 마지막 말 · 본문(3~4단락)", minChars: 1900, maxChars: 2300 },
  { heading: "## 마지막 말 · 근거·한마디", minChars: 160, maxChars: 220 },
];

const MYEONGSIK_ITEMS: OutlineItem[] = [
  { heading: "한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "일주·일간", minChars: 700, maxChars: 850 },
  { heading: "원국 기운·오행 균형", minChars: 700, maxChars: 850 },
  { heading: "겉과 속", minChars: 700, maxChars: 850 },
  { heading: "강점", minChars: 600, maxChars: 750 },
  { heading: "약점·주의", minChars: 600, maxChars: 750 },
  { heading: "일간의 과제", minChars: 550, maxChars: 700 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 180, maxChars: 240 },
];

const DAEWOON_ITEMS: OutlineItem[] = [
  { heading: "한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "평생 대운 지도", minChars: 850, maxChars: 1050 },
  { heading: "현재 대운", minChars: 850, maxChars: 1050 },
  { heading: "지난 전환점", minChars: 850, maxChars: 1050 },
  { heading: "앞으로의 흐름", minChars: 850, maxChars: 1050 },
  { heading: "실천", minChars: 400, maxChars: 500 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 180, maxChars: 240 },
];

/** 복기·신년: 월별은 짧게 유지해 총 5,000자 */
const THREE_YEARS_ITEMS: OutlineItem[] = [
  { heading: "한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "복기 총운", minChars: 500, maxChars: 620 },
  { heading: "복기 핵심 월(2~3개)", minChars: 700, maxChars: 900 },
  { heading: "신년 총운", minChars: 500, maxChars: 620 },
  { heading: "신년 12개월(월당 170~210자, 넘기지 마)", minChars: 2040, maxChars: 2520 },
  { heading: "두 해 한눈에 보기", minChars: 350, maxChars: 450 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 180, maxChars: 240 },
];

const PEOPLE_GAEWOON_ITEMS: OutlineItem[] = [
  { heading: "## 인간관계 · 한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "## 인간관계 · 흐름·기회·주의", minChars: 1200, maxChars: 1450 },
  { heading: "## 인간관계 · 시기·실천", minChars: 600, maxChars: 750 },
  { heading: "## 개운법 · 한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "## 개운법 · 색·방향·습관", minChars: 1000, maxChars: 1250 },
  { heading: "## 개운법 · 실천", minChars: 350, maxChars: 450 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 160, maxChars: 220 },
];

const ANSWER_LETTERS_ITEMS: OutlineItem[] = [
  { heading: "## 질문 답 · 직답·근거·시기·할 일", minChars: 2000, maxChars: 2450 },
  { heading: "## 편지 A (아씨 말대로 산 나, 약 450자)", minChars: 450, maxChars: 520 },
  { heading: "## 편지 B (그냥 흘러간 나, 약 450자)", minChars: 450, maxChars: 520 },
  { heading: "연결·마무리 + 📜 근거 + ✅ 아씨의 한마디", minChars: 400, maxChars: 550 },
];

function outlineFrom(items: readonly OutlineItem[], targetChars: number): SectionOutline {
  return {
    targetChars,
    targetCharsMin: sumMin(items),
    targetCharsMax: sumMax(items),
    items,
  };
}

export const SECTION_OUTLINES: Record<string, SectionOutline> = {
  intro_letter: outlineFrom(INTRO_LETTER_ITEMS, 5000),
  myeongsik: outlineFrom(MYEONGSIK_ITEMS, 5000),
  daewoon: outlineFrom(DAEWOON_ITEMS, 5000),
  threeYears: outlineFrom(THREE_YEARS_ITEMS, 5000),
  money: FIELD_OUTLINE,
  career: FIELD_OUTLINE,
  love: FIELD_OUTLINE,
  marriage: FIELD_OUTLINE,
  health: FIELD_OUTLINE,
  people_gaewoon: outlineFrom(PEOPLE_GAEWOON_ITEMS, 4000),
  answer_futureLetters: outlineFrom(ANSWER_LETTERS_ITEMS, 4000),
};

export function formatOutlineForPrompt(outline: SectionOutline): string {
  const lines = outline.items.map(
    (it, i) => `${i + 1}. ${it.heading}: ${it.minChars}~${it.maxChars}자`,
  );
  return [
    `[고정 구조 — 이 순서·글자 범위를 지켜라. 총 목표 약 ${outline.targetChars}자 (${outline.targetCharsMin}~${outline.targetCharsMax}자)]`,
    ...lines,
    "소제목을 빼거나 순서를 바꾸지 마. 각 소제목은 범위 안에서 끝내고 다음으로 넘어가. 총량을 넘기지 마.",
  ].join("\n");
}

/** 저장 글자 수 기준 목표 ±20% */
export type LengthBudgetStatus = "ok" | "over" | "under";

export function lengthBudgetStatus(charCount: number, targetChars: number): LengthBudgetStatus {
  if (charCount > targetChars * 1.2) return "over";
  if (charCount < targetChars * 0.8) return "under";
  return "ok";
}
