/**
 * 쓰임 기운(usefulElement) · 개운 색·방향·숫자·계절.
 * 용신 판정은 src/lib/saju/analysis(새 해석 엔진)가 한다. 여기는 표와 고객용 문장만 둔다. 모든 장은 CHART.gaewoon 값만 쓴다.
 */

export type ElementKo = "목" | "화" | "토" | "금" | "수";

export type GaewoonFacts = {
  element: ElementKo;
  /** 추천 색 */
  colors: readonly string[];
  /** 추천 방위 */
  directions: readonly string[];
  /** 추천 숫자 (일정·날짜와 엮지 말 것) */
  numbers: readonly number[];
  /** 추천 계절 */
  season: string;
};

export type TenGodCategory = "비겁" | "식상" | "재성" | "관성" | "인성";

export type UsefulElementReason = {
  stage: "조후" | "억부" | "종강";
  element: ElementKo;
  /** 억부 득세 기준. 조후만으로 골라도 참고용으로 같이 계산 */
  strength: "신강" | "신약";
  supportScore: number;
  drainScore: number;
  /** supportScore - drainScore */
  strengthScore: number;
  /** 득령·득지·득세 점수(0~4)가 2점(중화)이라 도움−소모 부호로 정했으면 true */
  neutralish?: boolean;
  categoryCounts: Record<TenGodCategory, number>;
  /** 내부 진단용 판정 근거 */
  detail: string;
  /** 고객·프롬프트용 쉬운 한 줄 (점수·동점·득령·설기·신강·신약·숫자 없음) */
  customerSummary: string;
  /** 판정 단계(조후·억부·전왕)에서 만든 쉬운 한국어 이유 — 개운 장 재료·프롬프트가 쓴다 */
  plainReason: string;
};

const ELEMENT_HANJA_LABEL: Record<ElementKo, string> = {
  목: "木",
  화: "火",
  토: "土",
  금: "金",
  수: "水",
};

/** 오행 한자 뒤 주격 조사 (목·금은 받침 있어 '이', 화·토·수는 '가') */
function elementSubjectParticle(el: ElementKo): "이" | "가" {
  return el === "목" || el === "금" ? "이" : "가";
}

/**
 * 고객·리포트용 용신 근거 문장.
 * 점수, 동점, 득령, 설기, 신강·신약 같은 판정 용어와 숫자를 쓰지 않는다.
 */
export function formatUsefulElementCustomerReason(args: {
  stage: "조후" | "억부" | "종강";
  element: ElementKo;
  strength: "신강" | "신약";
  monthBranch: string;
  elementCount: { wood: number; fire: number; earth: number; metal: number; water: number };
}): string {
  const hanja = ELEMENT_HANJA_LABEL[args.element];
  const p = elementSubjectParticle(args.element);
  if (args.stage === "조후") {
    if (SUMMER_MONTH.has(args.monthBranch)) {
      if (args.elementCount.water === 0) {
        return `여름(${args.monthBranch}월)에 태어났는데 물이 없어, 열을 식혀 줄 ${hanja}${p} 필요해`;
      }
      return `여름(${args.monthBranch}월)에 태어나 불 기운이 강해, 열을 식혀 줄 ${hanja}${p} 필요해`;
    }
    if (WINTER_MONTH.has(args.monthBranch)) {
      if (args.elementCount.fire === 0) {
        return `겨울(${args.monthBranch}월)에 태어났는데 불이 없어, 차가움을 녹여 줄 ${hanja}${p} 필요해`;
      }
      return `겨울(${args.monthBranch}월)에 태어나 물 기운이 강해, 차가움을 녹여 줄 ${hanja}${p} 필요해`;
    }
  }
  if (args.stage === "종강") {
    return `타고난 기운이 한쪽으로 크게 쏠려 있어 그 흐름을 따라 줄 ${hanja}${p} 필요해`;
  }
  if (args.strength === "신강") {
    return `타고난 힘이 강한 편이라 그 힘을 덜어 줄 ${hanja}${p} 필요해`;
  }
  return `타고난 힘이 약한 편이라 받쳐 줄 ${hanja}${p} 필요해`;
}

const EL_PLAIN: Record<ElementKo, string> = { 목: "나무", 화: "불", 토: "흙", 금: "쇠", 수: "물" };

/**
 * 용신을 정한 판정 단계(조후·억부·전왕)에서 이유 문장을 만든다. 주어는 언제나 "내 힘"이나 "계절"이다.
 * 용신 오행이 약하다는 말이 아니라, 내 힘의 균형 때문에 그 기운이 필요하다는 말이다.
 * 억부의 group은 용신이 어느 십성 묶음인지(인성·비겁·식상·재성·관성).
 */
export function yongshinReasonPlain(args: {
  stage: "조후" | "억부" | "종강";
  element: ElementKo;
  strength: "신강" | "신약";
  group: TenGodCategory | null;
  special?: "전왕" | "종강";
}): string {
  const el = `${EL_PLAIN[args.element]} 기운`;
  if (args.stage === "조후") {
    return args.element === "수"
      ? `태어난 계절의 열기가 세서, 열을 식혀 줄 ${el}이 필요해.`
      : `태어난 계절의 찬 기운이 세서, 차가움을 녹여 줄 ${el}이 필요해.`;
  }
  if (args.stage === "종강") {
    return `타고난 기운이 한쪽으로 크게 쏠려 있어서, 그 흐름을 이어 줄 ${el}이 필요해.`;
  }
  if (args.strength === "신약") {
    return args.group === "비겁"
      ? `내 힘이 약해서, 같은 편이 되어 나를 거들어 줄 ${el}이 필요해.`
      : `내 힘이 약해서, 나를 받쳐 주고 채워 줄 ${el}이 필요해.`;
  }
  return args.group === "재성"
    ? `내 힘이 넘쳐서, 그 힘을 현실의 결과로 바꿔 줄 ${el}이 필요해.`
    : `내 힘이 넘쳐서, 그 힘을 덜어 내고 다듬어 줄 ${el}이 필요해.`;
}

export type UsefulElementResult = {
  element: ElementKo;
  reason: UsefulElementReason;
};

/** 오행별 개운 대응표 */
export const GAEWOON_BY_ELEMENT: Record<ElementKo, Omit<GaewoonFacts, "element">> = {
  목: {
    colors: ["초록", "연두"],
    directions: ["동쪽"],
    numbers: [3, 8],
    season: "봄",
  },
  화: {
    colors: ["빨강", "주황"],
    directions: ["남쪽"],
    numbers: [2, 7],
    season: "여름",
  },
  토: {
    colors: ["노랑", "베이지"],
    directions: ["중앙", "남서", "북동"],
    numbers: [5, 10],
    season: "환절기",
  },
  금: {
    colors: ["흰색", "은색"],
    directions: ["서쪽"],
    numbers: [4, 9],
    season: "가을",
  },
  수: {
    colors: ["검정", "남색"],
    directions: ["북쪽"],
    numbers: [1, 6],
    season: "겨울",
  },
};

const EL_ALIASES: Record<string, ElementKo> = {
  목: "목",
  나무: "목",
  wood: "목",
  화: "화",
  불: "화",
  fire: "화",
  토: "토",
  흙: "토",
  earth: "토",
  금: "금",
  쇠: "금",
  metal: "금",
  수: "수",
  물: "수",
  water: "수",
};

const SUMMER_MONTH = new Set(["巳", "午", "未"]);
const WINTER_MONTH = new Set(["亥", "子", "丑"]);

export function normalizeElementKo(raw: string): ElementKo | null {
  const key = raw.trim().toLowerCase();
  if (EL_ALIASES[key]) return EL_ALIASES[key];
  if (EL_ALIASES[raw.trim()]) return EL_ALIASES[raw.trim()];
  if (/목|木|wood/i.test(raw)) return "목";
  if (/화|火|fire/i.test(raw)) return "화";
  if (/토|土|earth/i.test(raw)) return "토";
  if (/금|金|metal/i.test(raw)) return "금";
  if (/수|水|water/i.test(raw)) return "수";
  return null;
}

export function buildGaewoon(usefulElement: string): GaewoonFacts {
  const el = normalizeElementKo(usefulElement) ?? "토";
  const row = GAEWOON_BY_ELEMENT[el];
  return { element: el, ...row };
}
