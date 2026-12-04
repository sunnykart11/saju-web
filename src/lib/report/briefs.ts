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

/** 📜 근거 줄을 쓰지 않는 장(목차 id). 코드가 조립 단계에서도 지운다. 명식·대운·복기·신년운·개운법·첫마디·질문 답은 유지. */
export const NO_EVIDENCE_SECTION_IDS: ReadonlySet<string> = new Set([
  "money",
  "career",
  "love",
  "marriage",
  "health",
  "people",
  // 첫마디·두 통의 편지는 글 하나로 이어지므로 근거 줄·한마디 줄을 달지 않는다
  "intro",
  "futureLetters",
]);

/** ✅ 아씨의 한마디 줄을 쓰지 않는 장 */
export const NO_ADVICE_SECTION_IDS: ReadonlySet<string> = new Set(["intro", "futureLetters"]);

/** 소제목(###) 없이 글 하나로 쓰는 장 */
export const NO_SUBHEADING_SECTION_IDS: ReadonlySet<string> = new Set(["intro"]);

/** 장 전체가 근거 줄 없는 잡(단일 장 잡) */
export const NO_EVIDENCE_JOB_IDS: ReadonlySet<string> = new Set(["intro_letter", "money", "career", "love", "marriage", "health"]);

/** 오행 균형 설명("쇠·불 기운이 많고 물이 없다")과 약점 설명을 전담하는 장 */
export const BALANCE_OWNER_SECTION_ID = "myeongsik";
/** 오행 균형을 이유로 딱 한 문장만 허용하는 장 */
export const BALANCE_ONE_SENTENCE_SECTION_ID = "gaewoon";

const COMMON_OTHER = [
  "명식 전체 해설(오행 개수·일주 성격 개요)은 '사주명식풀이'",
  "연도별 큰 흐름과 열두 달 나열은 '복기·신년운'",
  "대운 구간 해설은 '평생 대운 흐름'",
  "개운 색·방향·숫자·계절 목록은 '개운법'",
  "오행 균형·부족한 기운 설명과 타고난 약점 설명은 '사주명식풀이'",
];

export const SECTION_BRIEFS: Record<string, SectionBrief> = {
  intro_letter: {
    jobId: "intro_letter",
    targetChars: 1800,
    promptChars: 2200,
    maxTokens: 2900,
    // 첫마디는 요약과 질문 연결만 한다. 성향을 자세히 풀거나 장면 예시(약속 시간·회의 …)를 드는 일은 사주명식풀이만 한다
    topics: ["성향은 한 줄 요약만(풀이·장면 예시 없음)", "핵심 키워드 3개", "고민과 두 해의 큰 그림 + 질문 연결"],
    allowedFacts: ["근거 재료(가장 강한 근거 3개 + 과거 연도 1개)", "questionTiming", "concern", "[시기 배정]에 적힌 달"],
    questionTimingDates: true,
    otherChapterTopics: ["월별 상세는 '복기·신년운'", "개운 목록은 '개운법'", "오행 균형·약점 설명은 '사주명식풀이'"],
    phraseOwner: ["첫 문장 hook"],
    codeBlocks: [],
  },
  myeongsik: {
    jobId: "myeongsik",
    targetChars: 4500,
    promptChars: 5300,
    maxTokens: 6600,
    topics: ["중심 글자와 타고난 성격", "기운의 균형(오행 많고 적음 설명은 이 장 전담)", "겉과 속", "강점", "약점과 주의(약점 설명은 이 장 전담)", "앞으로의 과제"],
    allowedFacts: ["pillars", "근거 재료(중심 글자·격·십신 구조·궁위·강약)", "birthSeason"],
    questionTimingDates: false,
    otherChapterTopics: ["대운 구간은 '평생 대운 흐름'", "월별·연도별 흐름은 '복기·신년운'", "개운 목록은 '개운법'"],
    phraseOwner: ["약점"],
    codeBlocks: [],
  },
  daewoon: {
    jobId: "daewoon",
    targetChars: 3400,
    promptChars: 3600,
    maxTokens: 4500,
    topics: ["평생 흐름 지도", "지금 지나는 구간", "지나온 전환점", "앞으로의 흐름", "네 명식만의 포인트"],
    allowedFacts: ["daewoon", "nextDaewoonDate", "nextUsefulElementDaewoon", "근거 재료(대운별 작용·이동·생활 라벨 연도)"],
    questionTimingDates: false,
    otherChapterTopics: ["월별 흐름은 '복기·신년운'", "개운 목록은 '개운법'", "이직·결정 조언은 '아씨에게 물은 한 가지'"],
    phraseOwner: ["살 무렵 적중 문구", "물길이 바뀌는 시기"],
    codeBlocks: ["대운 한눈에(시작 나이·시작일·간지·기운 목록)"],
  },
  threeYears: {
    jobId: "threeYears",
    targetChars: 4400,
    promptChars: 4400,
    maxTokens: 5800,
    topics: ["복기 한 해", "복기에서 특히 무거운 달", "신년 한 해", "신년 열두 달", "두 해 한눈에"],
    allowedFacts: ["yearly", "monthly", "yearRoles", "months(달 이름·별점은 코드)", "근거 재료(두 해 세운·열두 달 이유)", "questionTiming"],
    questionTimingDates: true,
    otherChapterTopics: ["명식 전체 해설은 '사주명식풀이'", "대운 구간 해설은 '평생 대운 흐름'", "개운 목록은 '개운법'"],
    phraseOwner: ["연도 테마", "복기 가장 낮은 달", "월별 운세 달력"],
    codeBlocks: ["열두 달 제목(달 이름·별점)", "열두 달 근거 줄", "두 해 한눈에 보기 목록"],
  },
  money: {
    jobId: "money",
    targetChars: 2300,
    promptChars: 2650,
    maxTokens: 3400,
    topics: ["돈을 버는 방식", "돈이 되는 해와 달(해·달마다 이유 한 문장)", "기회가 오는 모습(월급·사업·투자·부수입 중 이 사주에 맞는 것)", "돈이 새는 길(새는 순서대로)", "네 명식만의 포인트(이 분야에서 이 명식만 가진 특징 해석. 행동 조언·할 일 목록은 쓰지 않는다)"],
    allowedFacts: ["[시기 배정]에 적힌 달·연도", "근거 재료(재성 위치·구조·돈 라벨 연도)"],
    questionTimingDates: false,
    otherChapterTopics: COMMON_OTHER,
    phraseOwner: ["재물이 가장 크게 움직이는 시기"],
    codeBlocks: [],
  },
  career: {
    jobId: "career",
    targetChars: 2500,
    promptChars: 2900,
    maxTokens: 3700,
    topics: ["일하는 스타일", "기회와 강점", "주의할 점", "이직·성취 시기", "네 명식만의 포인트"],
    allowedFacts: ["questionTiming", "[시기 배정]에 적힌 달", "concern", "근거 재료(관성·인성·식상·역마·문창·일 라벨 연도)"],
    questionTimingDates: true,
    otherChapterTopics: COMMON_OTHER,
    phraseOwner: [],
    codeBlocks: [],
  },
  love: {
    jobId: "love",
    targetChars: 2500,
    promptChars: 2900,
    maxTokens: 3700,
    topics: ["끌리는 사람", "만나는 방식", "연애할 때의 패턴", "인연이 들어오는 시기", "네 명식만의 포인트"],
    allowedFacts: ["maritalStatus", "age", "근거 재료(일지·도화·일지와 합하는 글자·끌리는 사람)"],
    questionTimingDates: false,
    otherChapterTopics: [
      "배우자 상·결혼 시기·결혼 후 생활·가족·집과 살림은 '결혼·가정운'",
      ...COMMON_OTHER,
    ],
    phraseOwner: [],
    codeBlocks: [],
  },
  marriage: {
    jobId: "marriage",
    targetChars: 2800,
    promptChars: 3200,
    maxTokens: 4000,
    topics: ["배우자 상", "결혼 상대를 만나는 해", "결혼으로 이어지는 해", "결혼 후 생활", "자녀", "가족 관계와 집·살림", "네 명식만의 포인트"],
    allowedFacts: ["maritalStatus", "age", "birthTimeKnown", "근거 재료(배우자 별·일지 충형·년월주·시주)"],
    questionTimingDates: false,
    otherChapterTopics: [
      "끌리는 사람·만나는 방식·연애할 때의 패턴·인연이 들어오는 시기는 '연애운'",
      ...COMMON_OTHER,
    ],
    phraseOwner: [],
    codeBlocks: [],
  },
  health: {
    jobId: "health",
    targetChars: 2100,
    promptChars: 2450,
    maxTokens: 3100,
    topics: ["컨디션 습관", "기회와 강점", "주의할 점", "조심할 시기", "네 명식만의 포인트"],
    allowedFacts: ["[시기 배정]에 적힌 달·연도", "근거 재료(가장 약한 기운·충형 걸린 자리·몸 라벨 연도)"],
    questionTimingDates: false,
    otherChapterTopics: COMMON_OTHER,
    phraseOwner: [],
    codeBlocks: [],
  },
  people_gaewoon: {
    jobId: "people_gaewoon",
    targetChars: 3000,
    promptChars: 3300,
    maxTokens: 4200,
    topics: ["사람과 인연의 흐름", "시기와 할 일", "개운 습관(오행 부족 이유는 한 문장만)", "일상에서 지키는 법"],
    allowedFacts: ["gaewoon(표는 코드)", "usefulElement", "근거 재료(비겁·년월주·귀인, 용신·희신·기신)"],
    questionTimingDates: false,
    otherChapterTopics: ["명식 개요는 '사주명식풀이'", "월별 나열은 '복기·신년운'"],
    phraseOwner: [],
    codeBlocks: ["개운 한눈에(색·방향·숫자·계절 목록)"],
  },
  answer_futureLetters: {
    jobId: "answer_futureLetters",
    targetChars: 3000,
    promptChars: 3500,
    maxTokens: 4400,
    topics: ["질문에 대한 직답", "아씨 말대로 산 한 해를 돌아보는 편지 한 통(고마움과 응원)"],
    allowedFacts: ["question", "questionTiming", "기회·조심할 달", "concern", "근거 재료(질문 분류에 맞는 근거·두 해 세운)"],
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
export function formatBriefForPrompt(jobId: string, married = false): string {
  const b = getBrief(jobId);
  const topics =
    married && jobId === "love"
      ? ["부부 사이의 설렘", "설렘을 되찾는 방법", "서로 멀어지는 해와 달", "함께할 일", "네 명식만의 포인트"]
      : married && jobId === "marriage"
        ? ["부부 관계의 모습", "갈등 주의 해", "가정 재정과 살림", "자녀", "가족 관계", "네 명식만의 포인트"]
        : b.topics;
  const lines = [
    "[장별 브리프]",
    `이 장이 다룰 주제: ${topics.join(" · ")}`,
    `써도 되는 사실: ${b.allowedFacts.join(", ")}`,
    `이 장에서 다시 풀지 않는 주제(다른 장 담당): ${b.otherChapterTopics.join(" / ")}. 장 이름은 최대 1번만 언급한다.`,
  ];
  if (jobId === "myeongsik") {
    lines.push(
      "하늘·땅 글자의 오행 구성은 사주 데이터 pillarFacts 문장을 그대로 써라(예: '하늘 글자 네 개 모두 쇠'). 기둥 수나 글자 수를 직접 세어 '세 기둥' 같은 숫자를 만들지 마.",
    );
    lines.push(
      "오행의 많고 적음(예: '쇠·불 기운이 많고 물이 없다')과 타고난 약점(예: 의견 차이를 대립으로 받아들임, 사과가 늦음)은 이 장이 전담한다. 다른 장이 다시 풀지 않으니 여기서 충분히 설명하라.",
    );
  } else if (jobId === "people_gaewoon") {
    lines.push(
      "오행의 많고 적음 설명과 타고난 약점 설명은 '사주명식풀이'가 전담한다. 인간관계 부분에서는 쓰지 말고, 개운법 부분에서만 부족한 기운을 채우는 이유를 딱 한 문장으로 쓸 수 있다. 약점은 다시 설명하지 말고 이 장 상황에 맞는 조언만 써라.",
    );
  } else if (jobId === "health") {
    lines.push(
      "오행 개수·균형 설명(예: '쇠·불 기운이 많고 물이 없다')은 '사주명식풀이'가 전담한다. 건강운은 근거 재료에 적힌 '가장 약한 기운'(지장간까지 따진 값)과 그 컨디션 습관만 한두 문장으로 쓰고, 오행 개수를 나열하지 마.",
    );
  } else {
    lines.push(
      "오행의 많고 적음(예: '쇠·불 기운이 많고 물이 없다')과 타고난 약점(예: 의견 차이를 대립으로 받아들임, 사과가 늦음)은 '사주명식풀이'가 전담한다. 이 장에서는 그런 문장을 아예 쓰지 말고, 이 장 상황에 맞는 조언만 써라.",
    );
  }
  if (jobId === "love" || jobId === "marriage") {
    if (jobId === "love") {
      lines.push(
        married
          ? "이 장은 '부부 애정운'이다. 연애 시작이 아니라 부부 사이 설렘을 되찾는 이야기만 쓴다: 부부 사이의 설렘 · 설렘을 되찾는 방법 · 서로 멀어지는 해와 달 · 함께할 일. 새 상대를 만나는 이야기·결혼 시기·자녀는 쓰지 마(가정운 담당). 시기는 [시기 배정]에 적힌 해·달로만 말한다."
          : "연애운은 끌리는 사람 · 만나는 방식 · 연애할 때의 패턴 · 인연이 들어오는 시기만 다룬다. 배우자 상·결혼 시기·결혼 후 생활·가족·집과 살림·자녀는 쓰지 마(결혼·가정운 담당). 시기는 [시기 배정]에 적힌 해·달로만 말하고, 달은 배정받은 1~2개만, '2027년 5월'처럼 연도와 함께 정확한 한 달로 쓴다('무렵·쯤'을 붙이지 않는다).",
      );
    } else {
      lines.push(
        married
          ? "이 장은 '부부·가정운'이다. 기혼 전제로 쓴다: 부부 관계의 모습 · 서로 부딪히는 갈등 주의 해 · 가정 재정과 살림 · 자녀 · 가족 관계. '자녀' 소제목을 반드시 쓰고 자녀 인연의 모습과 그 흐름이 선명해지는 해를 조건으로 말한다(‘자녀가 있다면·앞으로 아이 인연이 닿는다면’; 자녀가 있다·생긴다고 단정하지 않는다). 끌리는 사람·만나는 방식은 쓰지 마(부부 애정운 담당)."
          : "결혼·가정운은 배우자 상 · 결혼 상대를 만나는 해(1~2개) · 결혼으로 이어지는 해(1~2개) · 결혼 후 생활 · 자녀 · 가족 관계와 집·살림만 다룬다. '자녀' 소제목을 반드시 쓰고 자녀 인연의 모습과 그 흐름이 선명해지는 해를 조건으로 말한다(‘자녀가 있다면·앞으로 아이 인연이 닿는다면’; 자녀가 있다·생긴다고 단정하지 않는다). 끌리는 사람·만나는 방식·연애 패턴은 쓰지 마(연애운 담당). 시기는 [시기 배정]의 해·달만 쓰고, 달은 배정받은 1~2개만, '2027년 5월'처럼 연도와 함께 정확한 한 달로 쓴다('무렵·쯤'을 붙이지 않는다).",
      );
    }
  }
  if (jobId === "answer_futureLetters") {
    lines.push("편지 부분에는 📜 근거 줄과 ✅ 아씨의 한마디 줄을 쓰지 마라. 편지 본문만 쓴다(질문 답 부분은 그대로). 편지는 한 통이다.");
  }
  if (jobId === "people_gaewoon") {
    lines.push("인간관계 부분에는 📜 근거 줄을 쓰지 마라(✅ 아씨의 한마디만). 개운법 부분의 근거 줄은 유지한다.");
  } else if (NO_EVIDENCE_JOB_IDS.has(jobId)) {
    lines.push(
      jobId === "intro_letter"
        ? "이 장에는 소제목(###)·📜 근거 줄·✅ 아씨의 한마디 줄을 모두 쓰지 마라. 제목 아래 소제목 없이 이어지는 글 하나로 쓴다."
        : "이 장에는 📜 근거 줄을 쓰지 마라. ✅ 아씨의 한마디만 단다.",
    );
  }
  if (b.codeBlocks.length) {
    lines.push(`코드가 장에 직접 붙이는 블록: ${b.codeBlocks.join(", ")}. 이 내용을 목록처럼 되풀이하지 말고 해설·의미만 써라.`);
  }
  return lines.join("\n");
}
