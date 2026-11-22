/**
 * 장별 고정 구조. max_tokens는 안전선(12k)이고, 분량은 여기 소제목·글자 범위로만 조절한다.
 * 목표: FIELD 약 4–5k 토큰(≈2,800–3,500자), LONG 약 5–6k 토큰(≈3,500–4,200자).
 */

export type OutlineItem = {
  /** 프롬프트에 넣는 소제목(## 아래) */
  heading: string;
  minChars: number;
  maxChars: number;
};

export type SectionOutline = {
  targetTokensMin: number;
  targetTokensMax: number;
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

/** 분야 장 공통 골격 ≈ 2,800–3,500자 */
const FIELD_THEME_ITEMS: OutlineItem[] = [
  { heading: "한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "전체 흐름", minChars: 480, maxChars: 600 },
  { heading: "기회·강점", minChars: 520, maxChars: 650 },
  { heading: "주의·약점", minChars: 520, maxChars: 650 },
  { heading: "시기(기회 달·주의 달)", minChars: 560, maxChars: 700 },
  { heading: "실천", minChars: 280, maxChars: 360 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 120, maxChars: 160 },
];

const FIELD_OUTLINE: SectionOutline = {
  targetTokensMin: 4000,
  targetTokensMax: 5000,
  targetCharsMin: sumMin(FIELD_THEME_ITEMS),
  targetCharsMax: sumMax(FIELD_THEME_ITEMS),
  items: FIELD_THEME_ITEMS,
};

/** 첫마디+마지막 말 ≈ 3,500–4,200자 */
const INTRO_LETTER_ITEMS: OutlineItem[] = [
  { heading: "## 첫마디 · 한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "## 첫마디 · 본문(3단락)", minChars: 1100, maxChars: 1350 },
  { heading: "## 첫마디 · 근거·한마디", minChars: 120, maxChars: 160 },
  { heading: "## 마지막 말 · 한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "## 마지막 말 · 본문(3단락)", minChars: 1100, maxChars: 1350 },
  { heading: "## 마지막 말 · 근거·한마디", minChars: 120, maxChars: 160 },
];

const MYEONGSIK_ITEMS: OutlineItem[] = [
  { heading: "한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "일주·일간", minChars: 560, maxChars: 680 },
  { heading: "원국 기운·오행 균형", minChars: 520, maxChars: 640 },
  { heading: "겉과 속", minChars: 520, maxChars: 640 },
  { heading: "강점", minChars: 480, maxChars: 580 },
  { heading: "약점·주의", minChars: 480, maxChars: 580 },
  { heading: "일간의 과제", minChars: 420, maxChars: 520 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 140, maxChars: 180 },
];

const DAEWOON_ITEMS: OutlineItem[] = [
  { heading: "한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "평생 대운 지도", minChars: 560, maxChars: 700 },
  { heading: "현재 대운", minChars: 560, maxChars: 700 },
  { heading: "지난 전환점", minChars: 560, maxChars: 700 },
  { heading: "앞으로의 흐름", minChars: 560, maxChars: 700 },
  { heading: "실천", minChars: 280, maxChars: 360 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 140, maxChars: 180 },
];

/** 복기·신년: 월별은 짧게, 총량 상한 준수 */
const THREE_YEARS_ITEMS: OutlineItem[] = [
  { heading: "한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "복기 총운", minChars: 360, maxChars: 450 },
  { heading: "복기 핵심 월(2~3개)", minChars: 560, maxChars: 700 },
  { heading: "신년 총운", minChars: 360, maxChars: 450 },
  { heading: "신년 12개월(월당 130~160자, 넘기지 마)", minChars: 1560, maxChars: 1920 },
  { heading: "두 해 한눈에 보기", minChars: 240, maxChars: 320 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 140, maxChars: 180 },
];

const PEOPLE_GAEWOON_ITEMS: OutlineItem[] = [
  { heading: "## 인간관계 · 한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "## 인간관계 · 흐름·기회·주의", minChars: 900, maxChars: 1150 },
  { heading: "## 인간관계 · 시기·실천", minChars: 480, maxChars: 600 },
  { heading: "## 개운법 · 한 줄 요약", minChars: 40, maxChars: 60 },
  { heading: "## 개운법 · 색·방향·습관", minChars: 700, maxChars: 900 },
  { heading: "## 개운법 · 실천", minChars: 280, maxChars: 360 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 140, maxChars: 180 },
];

const ANSWER_LETTERS_ITEMS: OutlineItem[] = [
  { heading: "## 질문 답 · 직답·근거·시기·할 일", minChars: 900, maxChars: 1200 },
  { heading: "## 편지 A (아씨 말대로 산 나, 약 450자)", minChars: 420, maxChars: 480 },
  { heading: "## 편지 B (그냥 흘러간 나, 약 450자)", minChars: 420, maxChars: 480 },
  { heading: "📜 근거 + ✅ 아씨의 한마디", minChars: 120, maxChars: 160 },
];

function outlineFrom(items: readonly OutlineItem[], tokenMin: number, tokenMax: number): SectionOutline {
  return {
    targetTokensMin: tokenMin,
    targetTokensMax: tokenMax,
    targetCharsMin: sumMin(items),
    targetCharsMax: sumMax(items),
    items,
  };
}

export const SECTION_OUTLINES: Record<string, SectionOutline> = {
  intro_letter: outlineFrom(INTRO_LETTER_ITEMS, 5000, 6000),
  myeongsik: outlineFrom(MYEONGSIK_ITEMS, 5000, 6000),
  daewoon: outlineFrom(DAEWOON_ITEMS, 5000, 6000),
  threeYears: outlineFrom(THREE_YEARS_ITEMS, 5000, 6000),
  money: FIELD_OUTLINE,
  career: FIELD_OUTLINE,
  love: FIELD_OUTLINE,
  marriage: FIELD_OUTLINE,
  health: FIELD_OUTLINE,
  people_gaewoon: outlineFrom(PEOPLE_GAEWOON_ITEMS, 4000, 5000),
  answer_futureLetters: outlineFrom(ANSWER_LETTERS_ITEMS, 4000, 5000),
};

export function formatOutlineForPrompt(outline: SectionOutline): string {
  const lines = outline.items.map(
    (it, i) => `${i + 1}. ${it.heading}: ${it.minChars}~${it.maxChars}자`,
  );
  return [
    `[고정 구조 — 이 순서·글자 범위를 지켜라. 총 ${outline.targetCharsMin}~${outline.targetCharsMax}자, 출력 목표 ${outline.targetTokensMin}~${outline.targetTokensMax}토큰]`,
    ...lines,
    "소제목을 빼거나 순서를 바꾸지 마. 각 소제목은 범위 안에서 끝내고 다음으로 넘어가. 총량을 넘기지 마.",
  ].join("\n");
}

/** 목표 상한의 1.2배 초과 여부 (토큰 기준, 없으면 글자) */
export function isOverLengthBudget(args: {
  outline: SectionOutline;
  outputTokens: number | null;
  charCount: number;
}): boolean {
  if (args.outputTokens != null && args.outputTokens > 0) {
    return args.outputTokens > args.outline.targetTokensMax * 1.2;
  }
  return args.charCount > args.outline.targetCharsMax * 1.2;
}
