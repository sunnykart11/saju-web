/**
 * 장별 브리프 — 장마다 다룰 주제, 써도 되는 사실, 금지 항목, 문구 담당, 분량을 한 곳에서 정한다.
 * 프롬프트의 "장별 브리프" 부분(공유 부분 뒤)이 이 값을 읽는다.
 * 분량(targetChars)은 코드가 쓰는 블록(대운 목록·개운 목록·열두 달 제목/근거·두 해 표)을 포함한 저장 글자 수 목표다.
 */
export type SectionBrief = {
  jobId: string;
  /** 저장 글자 수 목표 (±20% 경고) */
  targetChars: number;
  /** 프롬프트에 적는 총 목표(모델이 짧게 쓰는 경향 반영, 대략 1.2배) */
  promptChars: number;
  /** 안전선. 이어쓰기·잘림이 없도록 목표 토큰의 약 1.35배 */
  maxTokens: number;
  /** 이 장이 다룰 주제 (소제목과 1:1에 가깝게) */
  topics: string[];
  /** 써도 되는 사실 (프롬프트 데이터 필드 이름) */
  allowedFacts: string[];
  /** true면 고객 질문의 구체 시기(질문 시기 결론)를 이 장에서 쓸 수 있다 */
  questionTimingDates: boolean;
  /** 이 장에서 다시 풀지 않는 주제 — 다른 장 담당. 장 이름 언급은 최대 1번 */
  otherChapterTopics: string[];
  /** 이 장만 원문 그대로 써도 되는 미리보기 문구 종류 (filterPreviewForJob 분류와 같은 이름) */
  phraseOwner: string[];
  /** 코드가 붙이는 블록 — AI는 이 내용을 다시 쓰지 않는다 */
  codeBlocks: string[];
};

const COMMON_OTHER = [
  "명식 전체 해설(오행 개수·일주 성격 개요)은 '사주명식풀이'",
  "연도별 큰 흐름과 열두 달 나열은 '복기·신년운'",
  "대운 구간 해설은 '평생 대운 흐름'",
  "개운 색·방향·숫자·계절 목록은 '개운법'",
];

export const SECTION_BRIEFS: Record<string, SectionBrief> = {
  intro_letter: {
    jobId: "intro_letter",
    targetChars: 3000,
    promptChars: 3600,
    maxTokens: 4800,
    topics: ["첫인상과 핵심 키워드 3개", "마지막 당부(편지)"],
    allowedFacts: ["oneLine", "keywords", "questionTiming", "concern", "추천 달·조심할 달"],
    questionTimingDates: true,
    otherChapterTopics: ["월별 상세는 '복기·신년운'", "개운 목록은 '개운법'"],
    phraseOwner: ["첫 문장 hook"],
    codeBlocks: [],
  },
  myeongsik: {
    jobId: "myeongsik",
    targetChars: 4600,
    promptChars: 5500,
    maxTokens: 6700,
    topics: ["중심 글자와 타고난 성격", "기운의 균형", "겉과 속", "강점", "약점과 주의", "앞으로의 과제"],
    allowedFacts: ["pillars", "elementCount", "usefulElementReason(쉬운 말)", "birthSeason"],
    questionTimingDates: false,
    otherChapterTopics: ["대운 구간은 '평생 대운 흐름'", "월별·연도별 흐름은 '복기·신년운'", "개운 목록은 '개운법'"],
    phraseOwner: ["약점"],
    codeBlocks: [],
  },
  daewoon: {
    jobId: "daewoon",
    targetChars: 3800,
    promptChars: 4000,
    maxTokens: 5000,
    topics: ["평생 흐름 지도", "지금 지나는 구간", "지나온 전환점", "앞으로의 흐름", "지금 할 일"],
    allowedFacts: ["daewoon", "currentDaewoonIndex", "nextDaewoonDate", "nextUsefulElementDaewoon"],
    questionTimingDates: false,
    otherChapterTopics: ["월별 흐름은 '복기·신년운'", "개운 목록은 '개운법'", "이직·결정 조언('8월에 결정하지 마' 등)은 '아씨에게 물은 한 가지'"],
    phraseOwner: ["살 무렵 적중 문구", "물길이 바뀌는 시기"],
    codeBlocks: ["대운 한눈에(시작 나이·시작일·간지·기운 목록)"],
  },
  threeYears: {
    jobId: "threeYears",
    targetChars: 5000,
    promptChars: 5000,
    maxTokens: 6500,
    topics: ["복기 한 해", "복기에서 특히 무거운 달", "신년 한 해", "신년 열두 달", "두 해 한눈에"],
    allowedFacts: ["yearly", "monthly", "yearRoles", "months(달 이름·별점은 코드)", "questionTiming"],
    questionTimingDates: true,
    otherChapterTopics: ["명식 전체 해설은 '사주명식풀이'", "대운 구간 해설은 '평생 대운 흐름'", "개운 목록은 '개운법'"],
    phraseOwner: ["연도 테마", "복기 가장 낮은 달", "월별 운세 달력"],
    codeBlocks: ["열두 달 제목(달 이름·별점)", "열두 달 근거 줄", "두 해 한눈에 보기 목록"],
  },
  money: {
    jobId: "money",
    targetChars: 3000,
    promptChars: 3600,
    maxTokens: 4500,
    topics: ["돈 그릇과 새는 구멍", "기회와 강점", "주의할 점", "돈이 움직이는 시기", "지금 할 일"],
    allowedFacts: ["peakMoneyYm", "재물 달", "elementCount(한 번만)"],
    questionTimingDates: false,
    otherChapterTopics: COMMON_OTHER,
    phraseOwner: ["재물이 가장 크게 움직이는 시기"],
    codeBlocks: [],
  },
  career: {
    jobId: "career",
    targetChars: 3300,
    promptChars: 3900,
    maxTokens: 4800,
    topics: ["일하는 스타일", "기회와 강점", "주의할 점", "이직·성취 시기", "지금 할 일"],
    allowedFacts: ["questionTiming", "추천 달·조심할 달", "concern"],
    questionTimingDates: true,
    otherChapterTopics: COMMON_OTHER,
    phraseOwner: [],
    codeBlocks: [],
  },
  love: {
    jobId: "love",
    targetChars: 3100,
    promptChars: 3700,
    maxTokens: 4600,
    topics: ["관계 패턴", "기회와 강점", "주의할 점", "인연이 움직이는 시기", "지금 할 일"],
    allowedFacts: ["maritalStatus", "연애 태그 달", "age"],
    questionTimingDates: false,
    otherChapterTopics: COMMON_OTHER,
    phraseOwner: [],
    codeBlocks: [],
  },
  marriage: {
    jobId: "marriage",
    targetChars: 3000,
    promptChars: 3600,
    maxTokens: 4500,
    topics: ["가정을 꾸리는 방식", "기회와 강점", "주의할 점", "인연·가정 시기", "지금 할 일"],
    allowedFacts: ["maritalStatus", "age", "birthTimeKnown"],
    questionTimingDates: false,
    otherChapterTopics: [...COMMON_OTHER, "연애 패턴은 '연애운'"],
    phraseOwner: [],
    codeBlocks: [],
  },
  health: {
    jobId: "health",
    targetChars: 3000,
    promptChars: 3600,
    maxTokens: 4500,
    topics: ["컨디션 습관", "기회와 강점", "주의할 점", "조심할 시기", "지금 할 일"],
    allowedFacts: ["cautionYms(고객용 달 이름)", "elementCount(한 번만)"],
    questionTimingDates: false,
    otherChapterTopics: COMMON_OTHER,
    phraseOwner: [],
    codeBlocks: [],
  },
  people_gaewoon: {
    jobId: "people_gaewoon",
    targetChars: 3450,
    promptChars: 4000,
    maxTokens: 4800,
    topics: ["사람과 인연의 흐름", "시기와 할 일", "개운 습관", "일상에서 지키는 법"],
    allowedFacts: ["gaewoon(표는 코드)", "usefulElement"],
    questionTimingDates: false,
    otherChapterTopics: ["명식 개요는 '사주명식풀이'", "월별 나열은 '복기·신년운'"],
    phraseOwner: [],
    codeBlocks: ["개운 한눈에(색·방향·숫자·계절 목록)"],
  },
  answer_futureLetters: {
    jobId: "answer_futureLetters",
    targetChars: 3300,
    promptChars: 3900,
    maxTokens: 4800,
    topics: ["질문에 대한 직답", "아씨 말대로 산 나의 편지", "그냥 흘러간 나의 편지"],
    allowedFacts: ["question", "questionTiming", "기회·조심할 달", "concern"],
    questionTimingDates: true,
    otherChapterTopics: ["명식 해설은 '사주명식풀이'", "월별 나열은 '복기·신년운'", "개운 목록은 '개운법'"],
    phraseOwner: ["질문 인용"],
    codeBlocks: [],
  },
};

export function getBrief(jobId: string): SectionBrief {
  const b = SECTION_BRIEFS[jobId];
  if (!b) throw new Error(`missing brief: ${jobId}`);
  return b;
}

export const QUESTION_TIMING_JOB_IDS: ReadonlySet<string> = new Set(
  Object.values(SECTION_BRIEFS)
    .filter((b) => b.questionTimingDates)
    .map((b) => b.jobId),
);

/** 브리프를 프롬프트 문장으로 */
export function formatBriefForPrompt(jobId: string): string {
  const b = getBrief(jobId);
  const lines = [
    "[장별 브리프]",
    `이 장이 다룰 주제: ${b.topics.join(" · ")}`,
    `써도 되는 사실: ${b.allowedFacts.join(", ")}`,
    `이 장에서 다시 풀지 않는 주제(다른 장 담당): ${b.otherChapterTopics.join(" / ")}. 장 이름은 최대 1번만 언급한다.`,
  ];
  if (b.codeBlocks.length) {
    lines.push(`코드가 장에 직접 붙이는 블록: ${b.codeBlocks.join(", ")}. 이 내용을 목록처럼 되풀이하지 말고 해설·의미만 써라.`);
  }
  return lines.join("\n");
}
