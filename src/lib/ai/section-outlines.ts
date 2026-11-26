/**
 * 장별 고정 구조. 분량은 글자 수 기준.
 * 총 목표 약 38,000자는 report/briefs.ts의 장별 targetChars 합이다.
 * 소제목은 고객에게 보이는 자연어만. 글자 수·작업용 문구는 제목에 넣지 않는다.
 */
import { getBrief } from "../report/briefs";
import { sectionMarker } from "./section-markers";

export type OutlineItem = {
  /** 고객 화면 소제목 (## / ###). 작업용·글자 수 금지 */
  heading: string;
  minChars: number;
  maxChars: number;
  /** multi-section 잡에서 소속 목차 id */
  sectionId?: string;
};

export type SectionOutline = {
  /** 실제 목표 저장 글자 수 (분량 경고 ±20% 기준) */
  targetChars: number;
  /** 프롬프트에 넣는 목표 글자 (상향) */
  promptChars: number;
  targetCharsMin: number;
  targetCharsMax: number;
  items: readonly OutlineItem[];
  /** 분할이 필요한 목차 id (2개 이상이면 표식 필수) */
  splitSectionIds?: readonly string[];
};

function sumMax(items: readonly OutlineItem[]): number {
  return items.reduce((s, i) => s + i.maxChars, 0);
}

function sumMin(items: readonly OutlineItem[]): number {
  return items.reduce((s, i) => s + i.minChars, 0);
}

/**
 * 분야 장 — 장 사이 반복(명식 개요·연도 흐름)은 '전체 흐름'에서 줄이고, 장 고유 해석은 유지.
 * 목표 글자 수·프롬프트 목표·max_tokens는 report/briefs.ts가 정한다.
 */
const FIELD_THEME_ITEMS: OutlineItem[] = [
  { heading: "한 줄로 보면", minChars: 50, maxChars: 80 },
  { heading: "전체 흐름", minChars: 400, maxChars: 550 },
  { heading: "기회와 강점", minChars: 650, maxChars: 800 },
  { heading: "주의할 점", minChars: 650, maxChars: 800 },
  { heading: "움직이는 시기", minChars: 700, maxChars: 850 },
  { heading: "지금 할 일", minChars: 300, maxChars: 420 },
];

const INTRO_LETTER_ITEMS: OutlineItem[] = [
  { sectionId: "intro", heading: "한 줄로 보면", minChars: 60, maxChars: 100 },
  { sectionId: "intro", heading: "이야기", minChars: 1500, maxChars: 1850 },
  { sectionId: "letter", heading: "한 줄로 보면", minChars: 60, maxChars: 100 },
  { sectionId: "letter", heading: "이야기", minChars: 1100, maxChars: 1400 },
];

const MYEONGSIK_ITEMS: OutlineItem[] = [
  { heading: "한 줄로 보면", minChars: 60, maxChars: 100 },
  { heading: "너의 중심 글자", minChars: 900, maxChars: 1100 },
  { heading: "기운의 균형", minChars: 750, maxChars: 950 },
  { heading: "겉과 속", minChars: 750, maxChars: 950 },
  { heading: "강점", minChars: 650, maxChars: 800 },
  { heading: "약점과 주의", minChars: 650, maxChars: 800 },
  { heading: "앞으로의 과제", minChars: 500, maxChars: 650 },
];

/** 대운 목록은 코드가 장 맨 앞에 붙인다. AI는 해설만 */
const DAEWOON_ITEMS: OutlineItem[] = [
  { heading: "한 줄로 보면", minChars: 60, maxChars: 100 },
  { heading: "평생 흐름 지도", minChars: 600, maxChars: 800 },
  { heading: "지금 지나는 구간", minChars: 800, maxChars: 1000 },
  { heading: "지나온 전환점", minChars: 600, maxChars: 800 },
  { heading: "앞으로의 흐름", minChars: 700, maxChars: 900 },
  { heading: "지금 할 일", minChars: 300, maxChars: 400 },
];

/**
 * 복기·신년운은 JSON으로 받는다(three-years.ts). 아래는 글자 범위 문서·분량 경고용.
 * 코드가 붙이는 열두 달 제목·근거·두 해 목록 약 1,300자를 포함한 합계다.
 */
const THREE_YEARS_ITEMS: OutlineItem[] = [
  { heading: "한 줄로 보면", minChars: 60, maxChars: 100 },
  { heading: "복기 한 해", minChars: 450, maxChars: 600 },
  { heading: "복기에서 특히 무거운 달", minChars: 600, maxChars: 800 },
  { heading: "신년 한 해", minChars: 450, maxChars: 600 },
  { heading: "신년 열두 달", minChars: 2600, maxChars: 3100 },
  { heading: "두 해 한눈에", minChars: 450, maxChars: 650 },
];

const PEOPLE_GAEWOON_ITEMS: OutlineItem[] = [
  { sectionId: "people", heading: "한 줄로 보면", minChars: 50, maxChars: 80 },
  { sectionId: "people", heading: "사람과 인연의 흐름", minChars: 1100, maxChars: 1400 },
  { sectionId: "people", heading: "시기와 할 일", minChars: 500, maxChars: 650 },
  { sectionId: "gaewoon", heading: "한 줄로 보면", minChars: 50, maxChars: 80 },
  { sectionId: "gaewoon", heading: "색·방향·습관", minChars: 750, maxChars: 950 },
  { sectionId: "gaewoon", heading: "일상에서 지키는 법", minChars: 350, maxChars: 450 },
];

const ANSWER_LETTERS_ITEMS: OutlineItem[] = [
  { sectionId: "answer", heading: "질문에 대한 답", minChars: 1700, maxChars: 2100 },
  { sectionId: "futureLetters", heading: "아씨 말대로 산 나", minChars: 700, maxChars: 850 },
  { sectionId: "futureLetters", heading: "그냥 흘러간 나", minChars: 700, maxChars: 850 },
];

function outlineFrom(
  jobId: string,
  items: readonly OutlineItem[],
  splitSectionIds?: readonly string[],
): SectionOutline {
  const brief = getBrief(jobId);
  // 근거·한마디 줄은 소제목 밖으로 쓰므로 여유분 포함
  const evidencePad = 250;
  return {
    targetChars: brief.targetChars,
    promptChars: brief.promptChars,
    targetCharsMin: sumMin(items) + evidencePad,
    targetCharsMax: sumMax(items) + evidencePad + 80,
    items,
    splitSectionIds,
  };
}

export const SECTION_OUTLINES: Record<string, SectionOutline> = {
  intro_letter: outlineFrom("intro_letter", INTRO_LETTER_ITEMS, ["intro", "letter"]),
  myeongsik: outlineFrom("myeongsik", MYEONGSIK_ITEMS),
  daewoon: outlineFrom("daewoon", DAEWOON_ITEMS),
  threeYears: outlineFrom("threeYears", THREE_YEARS_ITEMS),
  money: outlineFrom("money", FIELD_THEME_ITEMS),
  career: outlineFrom("career", FIELD_THEME_ITEMS),
  love: outlineFrom("love", FIELD_THEME_ITEMS),
  marriage: outlineFrom("marriage", FIELD_THEME_ITEMS),
  health: outlineFrom("health", FIELD_THEME_ITEMS),
  people_gaewoon: outlineFrom("people_gaewoon", PEOPLE_GAEWOON_ITEMS, ["people", "gaewoon"]),
  answer_futureLetters: outlineFrom("answer_futureLetters", ANSWER_LETTERS_ITEMS, [
    "answer",
    "futureLetters",
  ]),
};

export function formatOutlineForPrompt(outline: SectionOutline): string {
  const splitIds = outline.splitSectionIds;
  const lines: string[] = [
    `[고정 구조 — 이 순서·글자 범위를 지켜라. 총 목표 약 ${outline.promptChars}자 (${outline.targetCharsMin}~${outline.targetCharsMax}자)]`,
  ];

  if (splitIds && splitIds.length >= 2) {
    lines.push(
      `장 구분 표식을 아래처럼 정확히 출력해 (고객에게는 지워짐). 표식 없이 한 덩어리로 쓰지 마.`,
    );
    for (const id of splitIds) {
      lines.push(`  ${sectionMarker(id)}`);
    }
    lines.push(
      "각 표식 직후에 해당 장 ## 제목 한 줄을 쓰고, 그 아래 소제목(###)만 자연어로 써라.",
    );
  }

  lines.push(
    "소제목에는 글자 수·'본문'·'직답·근거·시기·할 일'·'(약 N자)' 같은 작업 문구를 넣지 마.",
    "각 장 끝은 제목이 아니라 본문 줄로 `📜 근거:` 와 `✅ 아씨의 한마디:` 를 달아라.",
  );

  let i = 1;
  if (splitIds && splitIds.length >= 2) {
    for (const sid of splitIds) {
      lines.push(`${sectionMarker(sid)} 구간:`);
      for (const it of outline.items.filter((x) => x.sectionId === sid)) {
        lines.push(`  ${i}. ### ${it.heading} — ${it.minChars}~${it.maxChars}자`);
        i += 1;
      }
    }
  } else {
    for (const it of outline.items) {
      lines.push(`${i}. ### ${it.heading} — ${it.minChars}~${it.maxChars}자`);
      i += 1;
    }
  }

  lines.push(
    "소제목을 빼거나 순서를 바꾸지 마. 각 소제목은 범위 안에서 끝내고 다음으로 넘어가. 총량을 넘기지 마.",
  );
  return lines.join("\n");
}

/** 저장 글자 수 기준 실제 목표 ±20% */
export type LengthBudgetStatus = "ok" | "over" | "under";

export function lengthBudgetStatus(charCount: number, targetChars: number): LengthBudgetStatus {
  if (charCount > targetChars * 1.2) return "over";
  if (charCount < targetChars * 0.8) return "under";
  return "ok";
}
