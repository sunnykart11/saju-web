/**
 * 장별 고정 구조. 분량은 글자 수 기준.
 * 실제 목표(경고): FIELD 7×4,000 + LONG 4×5,000 = 48,000 ≈ A4 약 50장.
 * 프롬프트 목표: 모델이 ~70–80%만 쓰는 경향 → 약 30% 상향 (5,200 / 6,500).
 */

export type OutlineItem = {
  heading: string;
  minChars: number;
  maxChars: number;
};

export type SectionOutline = {
  /** 실제 목표 저장 글자 수 (분량 경고 ±20% 기준) */
  targetChars: number;
  /** 프롬프트에 넣는 목표 글자 (상향) */
  promptChars: number;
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

/** 분야 장 — 실제 4,000 · 프롬프트 ≈ 5,200 */
const FIELD_THEME_ITEMS: OutlineItem[] = [
  { heading: "한 줄 요약", minChars: 50, maxChars: 80 },
  { heading: "전체 흐름", minChars: 900, maxChars: 1100 },
  { heading: "기회·강점", minChars: 980, maxChars: 1170 },
  { heading: "주의·약점", minChars: 980, maxChars: 1170 },
  { heading: "시기(기회 달·주의 달)", minChars: 1040, maxChars: 1240 },
  { heading: "실천", minChars: 520, maxChars: 650 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 210, maxChars: 290 },
];

const FIELD_OUTLINE: SectionOutline = {
  targetChars: 4000,
  promptChars: 5200,
  targetCharsMin: sumMin(FIELD_THEME_ITEMS),
  targetCharsMax: sumMax(FIELD_THEME_ITEMS),
  items: FIELD_THEME_ITEMS,
};

/** 첫마디+마지막 말 — 실제 5,000 · 프롬프트 ≈ 6,500 */
const INTRO_LETTER_ITEMS: OutlineItem[] = [
  { heading: "## 첫마디 · 한 줄 요약", minChars: 50, maxChars: 80 },
  { heading: "## 첫마디 · 본문(3~4단락)", minChars: 2450, maxChars: 3000 },
  { heading: "## 첫마디 · 근거·한마디", minChars: 210, maxChars: 290 },
  { heading: "## 마지막 말 · 한 줄 요약", minChars: 50, maxChars: 80 },
  { heading: "## 마지막 말 · 본문(3~4단락)", minChars: 2450, maxChars: 3000 },
  { heading: "## 마지막 말 · 근거·한마디", minChars: 210, maxChars: 290 },
];

const MYEONGSIK_ITEMS: OutlineItem[] = [
  { heading: "한 줄 요약", minChars: 50, maxChars: 80 },
  { heading: "일주·일간", minChars: 900, maxChars: 1100 },
  { heading: "원국 기운·오행 균형", minChars: 900, maxChars: 1100 },
  { heading: "겉과 속", minChars: 900, maxChars: 1100 },
  { heading: "강점", minChars: 780, maxChars: 980 },
  { heading: "약점·주의", minChars: 780, maxChars: 980 },
  { heading: "일간의 과제", minChars: 720, maxChars: 910 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 230, maxChars: 310 },
];

const DAEWOON_ITEMS: OutlineItem[] = [
  { heading: "한 줄 요약", minChars: 50, maxChars: 80 },
  { heading: "평생 대운 지도", minChars: 1100, maxChars: 1370 },
  { heading: "현재 대운", minChars: 1100, maxChars: 1370 },
  { heading: "지난 전환점", minChars: 1100, maxChars: 1370 },
  { heading: "앞으로의 흐름", minChars: 1100, maxChars: 1370 },
  { heading: "실천", minChars: 520, maxChars: 650 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 230, maxChars: 310 },
];

/** 복기·신년: 월별은 짧게 유지해 프롬프트 총 ≈ 6,500 */
const THREE_YEARS_ITEMS: OutlineItem[] = [
  { heading: "한 줄 요약", minChars: 50, maxChars: 80 },
  { heading: "복기 총운", minChars: 650, maxChars: 800 },
  { heading: "복기 핵심 월(2~3개)", minChars: 910, maxChars: 1170 },
  { heading: "신년 총운", minChars: 650, maxChars: 800 },
  { heading: "신년 12개월(월당 220~260자, 넘기지 마)", minChars: 2640, maxChars: 3120 },
  { heading: "두 해 한눈에 보기", minChars: 450, maxChars: 590 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 230, maxChars: 310 },
];

const PEOPLE_GAEWOON_ITEMS: OutlineItem[] = [
  { heading: "## 인간관계 · 한 줄 요약", minChars: 50, maxChars: 80 },
  { heading: "## 인간관계 · 흐름·기회·주의", minChars: 1560, maxChars: 1890 },
  { heading: "## 인간관계 · 시기·실천", minChars: 780, maxChars: 980 },
  { heading: "## 개운법 · 한 줄 요약", minChars: 50, maxChars: 80 },
  { heading: "## 개운법 · 색·방향·습관", minChars: 1300, maxChars: 1630 },
  { heading: "## 개운법 · 실천", minChars: 450, maxChars: 590 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 210, maxChars: 290 },
];

const ANSWER_LETTERS_ITEMS: OutlineItem[] = [
  { heading: "## 질문 답 · 직답·근거·시기·할 일", minChars: 2600, maxChars: 3190 },
  { heading: "## 편지 A (아씨 말대로 산 나, 약 580자)", minChars: 580, maxChars: 680 },
  { heading: "## 편지 B (그냥 흘러간 나, 약 580자)", minChars: 580, maxChars: 680 },
  { heading: "연결·마무리 + 📜 근거 + ✅ 아씨의 한마디", minChars: 520, maxChars: 720 },
];

function outlineFrom(
  items: readonly OutlineItem[],
  targetChars: number,
  promptChars: number,
): SectionOutline {
  return {
    targetChars,
    promptChars,
    targetCharsMin: sumMin(items),
    targetCharsMax: sumMax(items),
    items,
  };
}

export const SECTION_OUTLINES: Record<string, SectionOutline> = {
  intro_letter: outlineFrom(INTRO_LETTER_ITEMS, 5000, 6500),
  myeongsik: outlineFrom(MYEONGSIK_ITEMS, 5000, 6500),
  daewoon: outlineFrom(DAEWOON_ITEMS, 5000, 6500),
  threeYears: outlineFrom(THREE_YEARS_ITEMS, 5000, 6500),
  money: FIELD_OUTLINE,
  career: FIELD_OUTLINE,
  love: FIELD_OUTLINE,
  marriage: FIELD_OUTLINE,
  health: FIELD_OUTLINE,
  people_gaewoon: outlineFrom(PEOPLE_GAEWOON_ITEMS, 4000, 5200),
  answer_futureLetters: outlineFrom(ANSWER_LETTERS_ITEMS, 4000, 5200),
};

export function formatOutlineForPrompt(outline: SectionOutline): string {
  const lines = outline.items.map(
    (it, i) => `${i + 1}. ${it.heading}: ${it.minChars}~${it.maxChars}자`,
  );
  return [
    `[고정 구조 — 이 순서·글자 범위를 지켜라. 총 목표 약 ${outline.promptChars}자 (${outline.targetCharsMin}~${outline.targetCharsMax}자)]`,
    ...lines,
    "소제목을 빼거나 순서를 바꾸지 마. 각 소제목은 범위 안에서 끝내고 다음으로 넘어가. 총량을 넘기지 마.",
  ].join("\n");
}

/** 저장 글자 수 기준 실제 목표 ±20% */
export type LengthBudgetStatus = "ok" | "over" | "under";

export function lengthBudgetStatus(charCount: number, targetChars: number): LengthBudgetStatus {
  if (charCount > targetChars * 1.2) return "over";
  if (charCount < targetChars * 0.8) return "under";
  return "ok";
}
