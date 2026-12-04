/**
 * 결제 직전 화면의 장 안내 — **노출 문장과 잠금 범위는 전부 여기서 정한다.**
 * 장 제목은 sectionTitle()이 정한다(혼인 상태·질문 여부 반영). 여기에는
 *  - what: 장이 무엇을 알려 주는지 두 줄 안내
 *  - open(facts): 그 고객의 코드 사실 1~2개(흐림 없이 보여 줌, 코드 판정 그대로)
 *  - locked: 잠그는 것들의 이름(무엇이 들어 있는지는 읽히고, 내용은 결제 뒤에 열림)
 * 만 둔다. 사실은 서버(`saju/pre-pay.ts`)가 chart에서 뽑아 `PrePayFacts`(순수 값)로 넘기고, 이 파일은 그 값만 문장으로 바꾼다.
 * 건강·결혼·인연처럼 확정 예측이 금지된 분야는 "방향"만 말한다(결정 기록: 확정 예측 금지, "반드시·100%" 금지).
 */

/** 서버가 chart에서 뽑은 순수 사실 값 (이름·생일·질문 원문은 들어 있지 않다) */
export type PrePayFacts = {
  mainYear: number;
  reviewYear: number;
  ilju: string;
  /** 일간 오행 한글(나무·불·흙·쇠·물) */
  dayElement: string;
  powerSentence: string;
  concern: string;
  hasQuestion: boolean;
  /** 질문이 속한 분야 이름(돈·일·인연·결혼·건강·사람 등). 없으면 null */
  questionField: string | null;
  married: boolean;
  /** 신년의 오르는 분야 이름들(year-tone) */
  yearUp: string[];
  /** 공통 사실표의 돈 감각 문장(재물 장 첫 사실) */
  moneySentence: string;
  /** 대운: 현재 대운이 있으면 라벨과 시작 연도, 첫 대운 전이면 label=null·첫 대운 시작 연도 */
  daewoon: { label: string | null; startYear: number } | null;
  /** 분야 장별 신년 방향(year-tone의 fieldPolarity) */
  polarity: Partial<Record<"money" | "career" | "love" | "marriage" | "health" | "people", "good" | "caution" | "steady">>;
  usefulElement: string;
};

export type ChapterGuide = {
  /** 장이 알려 주는 것(두 줄 안내) */
  what: string;
  /** 질문이 없을 때의 안내(질문 장만) */
  whatNoQuestion?: string;
  /** 사실 0~2개(흐림 없음) */
  open: (f: PrePayFacts) => string[];
  /** 잠그는 것들의 이름 */
  locked: string[];
};

/** 받침 있으면 "이야", 없으면 "야" */
function isA(noun: string): string {
  const c = noun.slice(-1).charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? "이야" : "야";
}

const POLARITY_LINE = {
  good: (y: number, what: string) => `${y}년 ${what} 쪽은 열리는 해야.`,
  caution: (y: number, what: string) => `${y}년 ${what} 쪽은 조심하며 다지는 해야.`,
  steady: (y: number, what: string) => `${y}년 ${what} 쪽은 큰 변화 없이 이어지는 해야.`,
} as const;

/** 인연·결혼은 확정 예측 금지라 "흐름"으로만 말한다 */
const FLOW_LINE = {
  good: (y: number, what: string) => `${y}년 ${what} 흐름은 열려 있는 편이야.`,
  caution: (y: number, what: string) => `${y}년 ${what} 흐름은 천천히 다지며 가는 편이야.`,
  steady: (y: number, what: string) => `${y}년 ${what} 흐름은 큰 변화 없이 이어지는 편이야.`,
} as const;

function fieldPolarity(f: PrePayFacts, id: keyof PrePayFacts["polarity"], what: string): string[] {
  const p = f.polarity[id];
  if (p && (id === "love" || id === "marriage")) return [FLOW_LINE[p](f.mainYear, what)];
  return p ? [POLARITY_LINE[p](f.mainYear, what)] : [];
}

export const CHAPTER_GUIDE: Record<string, ChapterGuide> = {
  intro: {
    what: "아씨가 네 사주를 처음 보고 건네는 첫마디와 핵심 한 줄이야. 위 첫마디가 그 앞부분이야.",
    open: (f) => [`네 일주는 ${f.ilju}일주, 중심 기운은 ${f.dayElement}${isA(f.dayElement)}.`],
    locked: ["첫마디 이어지는 부분", "핵심 한 줄"],
  },
  myeongsik: {
    what: "여덟 글자가 뜻하는 타고난 성향·강점·약점과 앞으로의 과제를 쉬운 말로 풀어.",
    open: (f) => [`${f.powerSentence}.`],
    locked: ["강점·약점 풀이", "앞으로의 과제", "핵심 조언"],
  },
  daewoon: {
    what: "10년 단위 큰 흐름(대운)을 나이별로 쭉 보여 주고, 지금이 어느 구간인지 짚어.",
    open: (f) =>
      f.daewoon == null
        ? []
        : f.daewoon.label
          ? [`지금은 ${f.daewoon.startYear}년에 시작된 ${f.daewoon.label} 구간이야.`]
          : [`첫 대운은 ${f.daewoon.startYear}년에 열려.`],
    locked: ["구간별 평가", "연도 흐름", "대운이 바뀌는 때"],
  },
  threeYears: {
    what: "지난해를 돌아보고, 올해와 내년의 분야별 흐름과 열두 달을 한눈에 비교해.",
    open: (f) => [
      f.yearUp.length ? `${f.mainYear}년은 ${f.yearUp.join("·")} 쪽은 열리는 해야.` : `${f.mainYear}년은 크게 흔들리기보다 다져 가는 쪽의 해야.`,
    ],
    locked: ["조심할 분야", "지난해 복기", "열두 달 풀이", "핵심 조언"],
  },
  money: {
    what: "돈이 들어오는 길, 새는 길, 올해 재물 흐름이 좋은 달과 조심할 달.",
    open: (f) => [`${f.moneySentence}.`, ...fieldPolarity(f, "money", "돈")],
    locked: ["달 이름", "돈이 새는 길", "핵심 결론", "조언"],
  },
  career: {
    what: "맞는 일의 결, 성취가 붙는 시기, 직업에서 조심할 점.",
    open: (f) => fieldPolarity(f, "career", "일"),
    locked: ["맞는 일의 결", "성취가 붙는 달", "핵심 결론", "조언"],
  },
  love: {
    what: "사람을 대하는 방식과 인연의 흐름, 올해 마음이 움직이는 달.",
    open: (f) => fieldPolarity(f, "love", f.married ? "부부 애정" : "인연"),
    locked: ["마음이 움직이는 달", "관계 패턴", "핵심 결론", "조언"],
  },
  marriage: {
    what: "함께 사는 삶에서 중요한 기준과 가정의 흐름, 올해 달별 표식.",
    open: (f) => fieldPolarity(f, "marriage", f.married ? "가정" : "결혼"),
    locked: ["달별 표식", "중요한 기준", "핵심 결론", "조언"],
  },
  health: {
    what: "컨디션이 오르내리는 결과 관리하기 좋은 시기(건강 예언이 아니라 생활 리듬 풀이야).",
    open: (f) => fieldPolarity(f, "health", "컨디션"),
    locked: ["관리하기 좋은 달", "무리하기 쉬운 때", "핵심 결론", "조언"],
  },
  people: {
    what: "귀인이 되는 사람, 부딪히기 쉬운 관계, 사람 때문에 지치지 않는 법.",
    open: (f) => fieldPolarity(f, "people", "사람"),
    locked: ["귀인 유형", "부딪히기 쉬운 관계", "핵심 결론", "조언"],
  },
  gaewoon: {
    what: "운을 북돋는 색·방향·계절·습관. 오늘부터 할 수 있는 작은 것들로.",
    open: (f) => [`네게 채워야 할 기운은 ${f.usefulElement}${isA(f.usefulElement)}.`],
    locked: ["색·방향·계절", "습관 처방", "조언"],
  },
  answer: {
    what: "네가 적은 질문 하나에, 해와 달을 짚어 구체적으로 답해.",
    whatNoQuestion: "고른 고민 분야에서 올해 꼭 짚어 둘 한 가지를, 해와 달을 짚어 구체적으로 알려 줘.",
    open: (f) =>
      f.hasQuestion
        ? [f.questionField ? `네 질문은 ${f.questionField} 쪽 이야기로 읽었어.` : "네 질문에 답할 해와 달을 골라 뒀어."]
        : [`고른 고민(${f.concern})을 중심으로 ${f.mainYear}년에 짚을 한 가지를 정했어.`],
    locked: ["답이 되는 해와 달", "핵심 결론", "조언"],
  },
  futureLetters: {
    what: "그해 마지막 날의 내가 지금의 나에게 보내는 편지. 한 해를 마무리한 마음으로 써.",
    open: (f) => [`${f.mainYear}년 12월 31일의 나에게서 오는 편지야.`],
    locked: ["편지 본문"],
  },
};

/** 결제 직전 화면 장 카드가 쓰는 보기 값(서버가 만들어 내려 준다) */
export type ChapterCardData = { id: string; what: string; open: string[]; locked: string[] };

export function chapterCardOf(id: string, facts: PrePayFacts): ChapterCardData | null {
  const g = CHAPTER_GUIDE[id];
  if (!g) return null;
  return { id, what: !facts.hasQuestion && g.whatNoQuestion ? g.whatNoQuestion : g.what, open: g.open(facts).slice(0, 2), locked: g.locked };
}

/** 결제 후 받는 것(장 말고) */
export const DELIVERABLES = [
  { key: "months", title: "열두 달 운세 표", what: "달마다 기운의 방향·별점·한 줄 조언" },
  { key: "letter", title: "미래의 나에게서 온 편지", what: "한 해의 마지막 날에서 건너오는 편지" },
  { key: "wallpaper", title: "1년 배경화면 달력", what: "폰 잠금화면에 두는 열두 달 이미지" },
  { key: "ics", title: "캘린더 일정 파일", what: "좋은 달·조심할 달을 내 캘린더에 한 번에 추가(.ics)" },
  { key: "keep", title: "30일 열람", what: "메일 링크로 30일 동안 다시 열어 볼 수 있어" },
] as const;
