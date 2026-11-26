/**
 * 쓰임 기운(usefulElement) · 개운 색·방향·숫자·계절.
 * 용신: 1단계 조후 → 2단계 억부. 모든 장은 CHART.gaewoon 값만 쓴다.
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
  stage: "조후" | "억부";
  element: ElementKo;
  /** 억부 득세 기준. 조후만으로 골라도 참고용으로 같이 계산 */
  strength: "신강" | "신약";
  supportScore: number;
  drainScore: number;
  /** supportScore - drainScore (0이면 월지 득령으로 신강/신약 결정) */
  strengthScore: number;
  /** strengthScore===0일 때 월지 본기(비겁·인성→신강)로 판정 */
  strengthTieBreak?: "득령";
  categoryCounts: Record<TenGodCategory, number>;
  /** 내부 진단용 판정 근거 */
  detail: string;
  /** 고객·프롬프트용 쉬운 한 줄 (점수·동점·득령·설기·신강·신약·숫자 없음) */
  customerSummary: string;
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
  stage: "조후" | "억부";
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
  if (args.strength === "신강") {
    return `타고난 힘이 강한 편이라 그 힘을 덜어 줄 ${hanja}${p} 필요해`;
  }
  return `타고난 힘이 약한 편이라 받쳐 줄 ${hanja}${p} 필요해`;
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

const GAN = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"] as const;
const GAN_EL = ["wood", "wood", "fire", "fire", "earth", "earth", "metal", "metal", "water", "water"] as const;
const ZHI = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"] as const;
/** 지지 본기(정기) */
const ZHI_MAIN = ["癸", "己", "甲", "乙", "戊", "丙", "丁", "己", "庚", "辛", "戊", "壬"] as const;

const PRODUCES: Record<(typeof GAN_EL)[number], (typeof GAN_EL)[number]> = {
  wood: "fire",
  fire: "earth",
  earth: "metal",
  metal: "water",
  water: "wood",
};

const EL_EN_TO_KO: Record<(typeof GAN_EL)[number], ElementKo> = {
  wood: "목",
  fire: "화",
  earth: "토",
  metal: "금",
  water: "수",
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

function ganIndex(stem: string): number {
  const i = GAN.indexOf(stem as (typeof GAN)[number]);
  if (i < 0) throw new Error(`unknown stem ${stem}`);
  return i;
}

function zhiIndex(branch: string): number {
  const i = ZHI.indexOf(branch as (typeof ZHI)[number]);
  if (i < 0) throw new Error(`unknown branch ${branch}`);
  return i;
}

/** 일간 기준 십신 묶음 (비겁·식상·재성·관성·인성) */
export function tenGodCategory(dayStem: string, otherStem: string): TenGodCategory {
  const de = GAN_EL[ganIndex(dayStem)];
  const oe = GAN_EL[ganIndex(otherStem)];
  if (de === oe) return "비겁";
  if (PRODUCES[de] === oe) return "식상";
  if (PRODUCES[oe] === de) return "인성";
  if (PRODUCES[PRODUCES[de]] === oe) return "재성";
  return "관성";
}

/** 일간 오행 기준 십신 묶음 → 오행 */
export function elementForCategory(dayMasterElement: ElementKo, cat: TenGodCategory): ElementKo {
  const dmEn = (Object.keys(EL_EN_TO_KO) as (typeof GAN_EL)[number][]).find(
    (k) => EL_EN_TO_KO[k] === dayMasterElement,
  )!;
  const map: Record<TenGodCategory, (typeof GAN_EL)[number]> = {
    비겁: dmEn,
    식상: PRODUCES[dmEn],
    재성: PRODUCES[PRODUCES[dmEn]],
    관성: PRODUCES[PRODUCES[PRODUCES[dmEn]]],
    인성: (() => {
      // 나를 생하는 오행
      const entries = Object.entries(PRODUCES) as [(typeof GAN_EL)[number], (typeof GAN_EL)[number]][];
      return entries.find(([, v]) => v === dmEn)![0];
    })(),
  };
  return EL_EN_TO_KO[map[cat]];
}

function emptyCounts(): Record<TenGodCategory, number> {
  return { 비겁: 0, 인성: 0, 식상: 0, 재성: 0, 관성: 0 };
}

export type UsefulElementInput = {
  dayStem: string;
  /** [년, 월, 일, 시?] — 시 없으면 천간·지지 본기에서 제외. 일간(일주 천간)은 세지 않음 */
  pillars: { stem: string; branch: string }[];
  monthBranch: string;
  elementCount: { wood: number; fire: number; earth: number; metal: number; water: number };
};

/**
 * 천간·지지 본기(정기)만 센다. 지장간 중기·여기 제외.
 * 일간(pillars[2] 천간)은 비겁으로 넣지 않음. 월지(pillars[1] 지지 본기)만 ×2.
 */
export function scoreStrength(args: UsefulElementInput): {
  categoryCounts: Record<TenGodCategory, number>;
  supportScore: number;
  drainScore: number;
  strength: "신강" | "신약";
  strengthScore: number;
  strengthTieBreak?: "득령";
} {
  const counts = emptyCounts();
  args.pillars.forEach((p, i) => {
    const isDayPillar = i === 2;
    const isMonthPillar = i === 1;
    if (!isDayPillar) {
      counts[tenGodCategory(args.dayStem, p.stem)] += 1;
    }
    const main = ZHI_MAIN[zhiIndex(p.branch)];
    const branchCat = tenGodCategory(args.dayStem, main);
    counts[branchCat] += isMonthPillar ? 2 : 1;
  });
  const supportScore = counts.비겁 + counts.인성;
  const drainScore = counts.식상 + counts.재성 + counts.관성;
  const strengthScore = supportScore - drainScore;

  let strength: "신강" | "신약";
  let strengthTieBreak: "득령" | undefined;
  if (strengthScore > 0) {
    strength = "신강";
  } else if (strengthScore < 0) {
    strength = "신약";
  } else {
    // 동점 → 득령: 월지 본기가 비겁·인성이면 신강, 아니면 신약
    const monthBranch = args.pillars[1]?.branch ?? args.monthBranch;
    const monthMain = ZHI_MAIN[zhiIndex(monthBranch)];
    const monthCat = tenGodCategory(args.dayStem, monthMain);
    strength = monthCat === "비겁" || monthCat === "인성" ? "신강" : "신약";
    strengthTieBreak = "득령";
  }

  return {
    categoryCounts: counts,
    supportScore,
    drainScore,
    strength,
    strengthScore,
    strengthTieBreak,
  };
}

function pickEokbuElement(
  dayMasterElement: ElementKo,
  counts: Record<TenGodCategory, number>,
  strength: "신강" | "신약",
): { element: ElementKo; picked: TenGodCategory; note: string } {
  if (strength === "신강") {
    // 인성이 비겁보다 많으면 재성 우선, 그다음 기존 규칙
    if (counts.인성 > counts.비겁) {
      return {
        element: elementForCategory(dayMasterElement, "재성"),
        picked: "재성",
        note: `신강·인성(${counts.인성})>비겁(${counts.비겁}) → 재성 우선`,
      };
    }
    if (counts.관성 >= 3) {
      return {
        element: elementForCategory(dayMasterElement, "식상"),
        picked: "식상",
        note: `신강·관성 ${counts.관성}≥3 → 식상`,
      };
    }
    if (counts.재성 < counts.식상) {
      return {
        element: elementForCategory(dayMasterElement, "재성"),
        picked: "재성",
        note: `신강·재성(${counts.재성})<식상(${counts.식상}) → 재성`,
      };
    }
    return {
      element: elementForCategory(dayMasterElement, "식상"),
      picked: "식상",
      note: `신강·식상(${counts.식상})≤재성(${counts.재성}) → 식상`,
    };
  }
  if (counts.관성 >= 3) {
    return {
      element: elementForCategory(dayMasterElement, "인성"),
      picked: "인성",
      note: `신약·관성 ${counts.관성}≥3 → 인성`,
    };
  }
  if (counts.비겁 < counts.인성) {
    return {
      element: elementForCategory(dayMasterElement, "비겁"),
      picked: "비겁",
      note: `신약·비겁(${counts.비겁})<인성(${counts.인성}) → 비겁`,
    };
  }
  return {
    element: elementForCategory(dayMasterElement, "인성"),
    picked: "인성",
    note: `신약·인성(${counts.인성})≤비겁(${counts.비겁}) → 인성`,
  };
}

/**
 * 용신(쓰임 기운): 1단계 조후 → 2단계 억부.
 * - 조후: 巳午未 + (화≥3|수=0) → 수 / 亥子丑 + (화=0|수≥3) → 화
 * - 억부: 천간·지지 본기만(일간 제외), 월지 본기 ×2. 강약 0이면 월지 득령. 신강 시 인성>비겁이면 재성 우선
 */
export function pickUsefulElement(args: UsefulElementInput): UsefulElementResult {
  const scored = scoreStrength(args);
  const dayMasterElement = EL_EN_TO_KO[GAN_EL[ganIndex(args.dayStem)]];
  const fire = args.elementCount.fire;
  const water = args.elementCount.water;
  const mb = args.monthBranch;

  let stage: "조후" | "억부" = "억부";
  let element: ElementKo = dayMasterElement;
  let stageNote = "";

  if (SUMMER_MONTH.has(mb) && (fire >= 3 || water === 0)) {
    stage = "조후";
    element = "수";
    stageNote = `월지 ${mb}(여름) · 화${fire}·수${water} → 수`;
  } else if (WINTER_MONTH.has(mb) && (fire === 0 || water >= 3)) {
    stage = "조후";
    element = "화";
    stageNote = `월지 ${mb}(겨울) · 화${fire}·수${water} → 화`;
  } else {
    const eok = pickEokbuElement(dayMasterElement, scored.categoryCounts, scored.strength);
    element = eok.element;
    stageNote = eok.note;
  }

  const strengthParts = [
    `${scored.strength}(도움 ${scored.supportScore}−설기 ${scored.drainScore}=${scored.strengthScore})`,
  ];
  if (scored.strengthTieBreak === "득령") {
    strengthParts.push("동점 → 득령 기준");
  }

  const customerSummary = formatUsefulElementCustomerReason({
    stage,
    element,
    strength: scored.strength,
    monthBranch: mb,
    elementCount: args.elementCount,
  });

  const reason: UsefulElementReason = {
    stage,
    element,
    strength: scored.strength,
    supportScore: scored.supportScore,
    drainScore: scored.drainScore,
    strengthScore: scored.strengthScore,
    ...(scored.strengthTieBreak ? { strengthTieBreak: scored.strengthTieBreak } : {}),
    categoryCounts: scored.categoryCounts,
    detail: [`용신 ${element}`, `${stage}`, stageNote, ...strengthParts].join(" · "),
    customerSummary,
  };

  return { element, reason };
}
