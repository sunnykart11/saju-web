/**
 * 쓰임 기운(usefulElement) → 개운 색·방향·숫자·계절.
 * 모든 장은 CHART.gaewoon 값만 쓰고, 다른 색·방향·숫자를 지어내지 않는다.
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

export function normalizeElementKo(raw: string): ElementKo | null {
  const key = raw.trim().toLowerCase();
  if (EL_ALIASES[key]) return EL_ALIASES[key];
  if (EL_ALIASES[raw.trim()]) return EL_ALIASES[raw.trim()];
  // "수(水)" / "水" 등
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

/** 부족 오행 우선, 없으면 일간이 생하는 오행(목→화→토→금→수→목) */
export function pickUsefulElement(args: {
  missingElements: string[];
  dayMasterElement: string;
}): ElementKo {
  for (const m of args.missingElements) {
    const n = normalizeElementKo(m);
    if (n) return n;
  }
  const dm = normalizeElementKo(args.dayMasterElement) ?? "토";
  const next: Record<ElementKo, ElementKo> = {
    목: "화",
    화: "토",
    토: "금",
    금: "수",
    수: "목",
  };
  return next[dm];
}
