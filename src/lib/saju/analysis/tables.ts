/**
 * 해석 엔진 기본 표 — 천간·지지·오행·지장간·십신. 순수 상수와 함수만 둔다.
 * 계산 근거: 자평명리 일반 규칙(지장간은 여기·중기·본기, 십신은 일간 기준 오행 관계 + 음양).
 */

export const STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"] as const;
export const BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"] as const;
export const STEM_KO = ["갑", "을", "병", "정", "무", "기", "경", "신", "임", "계"] as const;
export const BRANCH_KO = ["자", "축", "인", "묘", "진", "사", "오", "미", "신", "유", "술", "해"] as const;

export type El = "목" | "화" | "토" | "금" | "수";
export const EL_ORDER: readonly El[] = ["목", "화", "토", "금", "수"];
export const STEM_EL: readonly El[] = ["목", "목", "화", "화", "토", "토", "금", "금", "수", "수"];
export const BRANCH_EL: readonly El[] = ["수", "토", "목", "목", "토", "화", "화", "토", "금", "금", "토", "수"];
/** 상생 */
export const GENERATES: Record<El, El> = { 목: "화", 화: "토", 토: "금", 금: "수", 수: "목" };
/** 상극 */
export const CONTROLS: Record<El, El> = { 목: "토", 토: "수", 수: "화", 화: "금", 금: "목" };
/** 오행 쉬운 말 */
export const EL_EASY: Record<El, string> = { 목: "나무", 화: "불", 토: "흙", 금: "쇠", 수: "물" };

export type Group = "비겁" | "식상" | "재성" | "관성" | "인성";
export const GROUPS: readonly Group[] = ["비겁", "식상", "재성", "관성", "인성"];
export type TenGod = "비견" | "겁재" | "식신" | "상관" | "편재" | "정재" | "편관" | "정관" | "편인" | "정인";

/** 십성 묶음을 쉬운 말로 */
export const GROUP_EASY: Record<Group, string> = {
  비겁: "나와 같은 힘(내 편이자 경쟁자)",
  식상: "재주와 표현력",
  재성: "돈과 현실을 다루는 기운",
  관성: "책임·규칙·압박",
  인성: "도움·배움·보호",
};
/** 짧은 말 (문장 중간에 끼워 쓰기) */
export const GROUP_SHORT: Record<Group, string> = {
  비겁: "내 편 기운",
  식상: "재주 기운",
  재성: "돈 기운",
  관성: "책임 기운",
  인성: "도움 기운",
};
/** 십신 이름 → 쉬운 말 (이름은 본문에서 쉬운 말과 함께만 쓴다) */
export const TEN_GOD_EASY: Record<TenGod, string> = {
  비견: "나와 비슷한 힘",
  겁재: "내 몫을 나누는 경쟁자",
  식신: "여유롭게 내놓는 재주",
  상관: "날카롭게 터져 나오는 재주",
  편재: "크게 오가는 돈",
  정재: "꾸준히 쌓는 돈",
  편관: "무겁게 누르는 책임",
  정관: "반듯하게 지키는 책임",
  편인: "독특하게 파고드는 배움",
  정인: "안정적으로 받는 도움",
};

export function stemIdx(stem: string): number {
  const i = (STEMS as readonly string[]).indexOf(stem);
  if (i < 0) throw new Error(`unknown stem ${stem}`);
  return i;
}
export function branchIdx(branch: string): number {
  const i = (BRANCHES as readonly string[]).indexOf(branch);
  if (i < 0) throw new Error(`unknown branch ${branch}`);
  return i;
}
export const stemEl = (s: string): El => STEM_EL[stemIdx(s)];
export const branchEl = (b: string): El => BRANCH_EL[branchIdx(b)];
export const isYangStem = (s: string): boolean => stemIdx(s) % 2 === 0;

/** 천간별 간지 한글 표기 */
export function ganjiKo(stem: string, branch: string): string {
  return `${STEM_KO[stemIdx(stem)]}${BRANCH_KO[branchIdx(branch)]}`;
}

/** 일간 기준 다른 천간의 십신 */
export function tenGodOf(dayStem: string, other: string): TenGod {
  const de = stemEl(dayStem);
  const oe = stemEl(other);
  const same = stemIdx(dayStem) % 2 === stemIdx(other) % 2;
  let kind: 0 | 1 | 2 | 3 | 4;
  if (de === oe) kind = 0;
  else if (GENERATES[de] === oe) kind = 1;
  else if (GENERATES[oe] === de) kind = 4;
  else if (CONTROLS[de] === oe) kind = 2;
  else kind = 3;
  const table: [TenGod, TenGod][] = [
    ["비견", "겁재"],
    ["식신", "상관"],
    ["편재", "정재"],
    ["편관", "정관"],
    ["편인", "정인"],
  ];
  return table[kind][same ? 0 : 1];
}

export function groupOfGod(g: TenGod): Group {
  switch (g) {
    case "비견":
    case "겁재":
      return "비겁";
    case "식신":
    case "상관":
      return "식상";
    case "편재":
    case "정재":
      return "재성";
    case "편관":
    case "정관":
      return "관성";
    default:
      return "인성";
  }
}

export type HiddenRole = "여기" | "중기" | "본기";

/** 지장간 — 여기 → 중기 → 본기 순서 */
export const HIDDEN: Record<string, { stem: string; role: HiddenRole }[]> = {
  子: [{ stem: "壬", role: "여기" }, { stem: "癸", role: "본기" }],
  丑: [{ stem: "癸", role: "여기" }, { stem: "辛", role: "중기" }, { stem: "己", role: "본기" }],
  寅: [{ stem: "戊", role: "여기" }, { stem: "丙", role: "중기" }, { stem: "甲", role: "본기" }],
  卯: [{ stem: "甲", role: "여기" }, { stem: "乙", role: "본기" }],
  辰: [{ stem: "乙", role: "여기" }, { stem: "癸", role: "중기" }, { stem: "戊", role: "본기" }],
  巳: [{ stem: "戊", role: "여기" }, { stem: "庚", role: "중기" }, { stem: "丙", role: "본기" }],
  午: [{ stem: "丙", role: "여기" }, { stem: "己", role: "중기" }, { stem: "丁", role: "본기" }],
  未: [{ stem: "丁", role: "여기" }, { stem: "乙", role: "중기" }, { stem: "己", role: "본기" }],
  申: [{ stem: "戊", role: "여기" }, { stem: "壬", role: "중기" }, { stem: "庚", role: "본기" }],
  酉: [{ stem: "庚", role: "여기" }, { stem: "辛", role: "본기" }],
  戌: [{ stem: "辛", role: "여기" }, { stem: "丁", role: "중기" }, { stem: "戊", role: "본기" }],
  亥: [{ stem: "戊", role: "여기" }, { stem: "甲", role: "중기" }, { stem: "壬", role: "본기" }],
};

export const mainStemOf = (branch: string): string => {
  const list = HIDDEN[branch];
  return list[list.length - 1].stem;
};

/**
 * 지장간이 그 지지 힘에서 차지하는 몫 (합 = 1).
 * 지장간이 셋이면 본기 .6 · 중기 .25 · 여기 .15, 둘이면 본기 .7 · 여기 .3.
 */
export function hiddenShares(branch: string): { stem: string; role: HiddenRole; share: number }[] {
  const list = HIDDEN[branch];
  const three = list.length === 3;
  return list.map((h) => ({
    ...h,
    share: three ? (h.role === "본기" ? 0.6 : h.role === "중기" ? 0.25 : 0.15) : h.role === "본기" ? 0.7 : 0.3,
  }));
}

export type Palace = "year" | "month" | "day" | "hour";
export const PALACES: readonly Palace[] = ["year", "month", "day", "hour"];
export type SlotId = `${Palace}Stem` | `${Palace}Branch`;
/** 운(대운·세운·월운)이 들어오는 자리 이름 */
export type Source = Palace | "daeun" | "seun" | "wolun";

/** 궁위 의미 — 고객용 쉬운 말 */
export const PALACE_PLAIN: Record<Palace, string> = {
  year: "어린 시절·집안 자리",
  month: "사회·일터·부모 자리",
  day: "속마음·배우자 자리",
  hour: "자녀·말년·결과 자리",
};
export const PALACE_SHORT: Record<Palace, string> = {
  year: "어린 시절 자리",
  month: "일터 자리",
  day: "속마음 자리",
  hour: "말년 자리",
};
export const SOURCE_SHORT: Record<Source, string> = {
  ...PALACE_SHORT,
  daeun: "지금 지나는 대운",
  seun: "그해",
  wolun: "그 달",
};

export type ChapterId =
  | "intro"
  | "myeongsik"
  | "daewoon"
  | "threeYears"
  | "money"
  | "career"
  | "love"
  | "marriage"
  | "health"
  | "people"
  | "gaewoon"
  | "answer"
  | "futureLetters";

/** 연도(입춘 기준 연 단위)의 간지 */
export function yearGanzhi(year: number): { stem: string; branch: string } {
  const n = (((year - 4) % 60) + 60) % 60;
  return { stem: STEMS[n % 10], branch: BRANCHES[n % 12] };
}

/**
 * 달력 연·월 → 월건 간지(절입 기준 ym 표기와 같은 규칙: 1월=전해 입춘 주기의 丑월).
 * 오호둔: 甲己년 丙寅월, 乙庚 戊寅, 丙辛 庚寅, 丁壬 壬寅, 戊癸 甲寅.
 */
export function monthGanzhi(year: number, month: number): { stem: string; branch: string } {
  const cycleYear = month === 1 ? year - 1 : year;
  const ys = yearGanzhi(cycleYear).stem;
  const startStem = [2, 4, 6, 8, 0][stemIdx(ys) % 5]; // 丙 戊 庚 壬 甲
  const offset = month === 1 ? 11 : month - 2; // 寅=0 … 子=10, 丑=11
  return { stem: STEMS[(startStem + offset) % 10], branch: BRANCHES[(2 + offset) % 12] };
}
