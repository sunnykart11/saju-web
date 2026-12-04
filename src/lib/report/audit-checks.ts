/**
 * 리포트 감사용 검사 모음 (E2: postprocess 런타임에서 옮겨 옴).
 * 대운 간지·나이, 개운 색·방향, 추천 달과 주의 달 충돌을 본문에서 찾는다.
 * 런타임 후처리는 더 이상 호출하지 않고 `npm run audit`(scripts/audit.ts)와 dev 화면 진단만 쓴다.
 */
import type { StyleIssue } from "../ai/forbidden-phrases";
import type { DaewoonPillar } from "../ai/postprocess";
import { GAEWOON_BY_ELEMENT, type ElementKo, type GaewoonFacts } from "../saju/gaewoon";

const STEM_KO = ["갑", "을", "병", "정", "무", "기", "경", "신", "임", "계"] as const;
const STEM_HANJA = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"] as const;
const BRANCH_KO = ["자", "축", "인", "묘", "진", "사", "오", "미", "신", "유", "술", "해"] as const;
const BRANCH_HANJA = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"] as const;

const STEM_TO_HANJA: Record<string, string> = Object.fromEntries([
  ...STEM_KO.map((k, i) => [k, STEM_HANJA[i]]),
  ...STEM_HANJA.map((h) => [h, h]),
]);
const BRANCH_TO_HANJA: Record<string, string> = Object.fromEntries([
  ...BRANCH_KO.map((k, i) => [k, BRANCH_HANJA[i]]),
  ...BRANCH_HANJA.map((h) => [h, h]),
]);


function normalizeStem(raw: string): string | null {
  return STEM_TO_HANJA[raw] ?? null;
}

function normalizeBranch(raw: string): string | null {
  return BRANCH_TO_HANJA[raw] ?? null;
}

function daewoonKey(stem: string, branch: string): string {
  return `${stem}${branch}`;
}

/**
 * 본문의 대운 간지·「대운이 X로 바뀌」가 ChartFacts.daewoon 순서와 맞는지 검사.
 * - 간지 표기(甲申·을유 등)가 목록에 없으면 mismatch
 * - 「대운이 {천간}으로 바뀌」는 다음(또는 언급 가능한) 대운 천간과 다르면 mismatch
 */
export function inspectDaewoonMismatches(
  body: string,
  daewoon: readonly DaewoonPillar[],
  opts?: { currentDaewoonIndex?: number },
): StyleIssue[] {
  if (!daewoon.length) return [];
  const issues: StyleIssue[] = [];
  const allowed = new Set(
    daewoon.map((d) => daewoonKey(normalizeStem(d.stem) ?? d.stem, normalizeBranch(d.branch) ?? d.branch)),
  );
  const allowedStems = new Set(daewoon.map((d) => normalizeStem(d.stem) ?? d.stem));
  const idx = opts?.currentDaewoonIndex ?? -1;
  const next =
    idx >= 0 && idx + 1 < daewoon.length
      ? daewoon[idx + 1]
      : idx < 0 && daewoon[0]
        ? daewoon[0]
        : null;
  const nextStem = next ? (normalizeStem(next.stem) ?? next.stem) : null;

  const lines = body.split("\n");
  /** "甲申 대운" / "을유대운" / "대운 乙酉" 만 — 십신(정인)·월간지 오탐 방지 */
  const labeledDaewoonRe =
    /([甲乙丙丁戊己庚辛壬癸갑을병정무기경신임계])\s*([子丑寅卯辰巳午未申酉戌亥자축인묘진사오미신유술해])\s*대운|대운\s*([甲乙丙丁戊己庚辛壬癸갑을병정무기경신임계])\s*([子丑寅卯辰巳午未申酉戌亥자축인묘진사오미신유술해])/g;
  const changeRe =
    /대운이\s*([甲乙丙丁戊己庚辛壬癸갑을병정무기경신임계])(?:\s*([子丑寅卯辰巳午未申酉戌亥자축인묘진사오미신유술해]))?\s*(?:으로|로)\s*바뀌/g;

  lines.forEach((line, i) => {
    const lineNo = i + 1;
    labeledDaewoonRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = labeledDaewoonRe.exec(line)) !== null) {
      const stemRaw = m[1] ?? m[3];
      const branchRaw = m[2] ?? m[4];
      const stem = normalizeStem(stemRaw);
      const branch = normalizeBranch(branchRaw);
      if (!stem || !branch) continue;
      const key = daewoonKey(stem, branch);
      if (!allowed.has(key)) {
        issues.push({ kind: "daewoon_mismatch", match: m[0], line: lineNo });
      }
    }

    changeRe.lastIndex = 0;
    let cm: RegExpExecArray | null;
    while ((cm = changeRe.exec(line)) !== null) {
      const stem = normalizeStem(cm[1]);
      if (!stem) continue;
      const branch = cm[2] ? normalizeBranch(cm[2]) : null;
      if (branch) {
        const key = daewoonKey(stem, branch);
        if (!allowed.has(key) || (nextStem && stem !== nextStem)) {
          issues.push({ kind: "daewoon_mismatch", match: cm[0], line: lineNo });
        }
      } else if (nextStem && stem !== nextStem) {
        issues.push({ kind: "daewoon_mismatch", match: cm[0], line: lineNo });
      } else if (!nextStem && !allowedStems.has(stem)) {
        issues.push({ kind: "daewoon_mismatch", match: cm[0], line: lineNo });
      }
    }
  });

  return issues;
}

/**
 * 개운 추천 문장·개운법 장에서만 색·방위·계절 불일치를 본다.
 * "2027년 봄에 이동", "한여름에는 열이 올라" 같은 시기 서술은 통과.
 * (숫자는 본문에 흔해서 제외)
 */
const GAEWOON_RECO_CUE =
  /개운|(?:맞는\s*)?색|방향|숫자|계절|곁에\s*두|가까이|추천|입는|입고|쓰면|소품|옷/;

const COLOR_COMPOUNDS = ["붉은색", "푸른색", "검은색", "하얀색", "노란색", "초록색", "남색"] as const;
const SEASON_COMPOUNDS = [
  "한여름",
  "초여름",
  "늦여름",
  "한겨울",
  "초겨울",
  "늦겨울",
  "올봄",
  "이른봄",
  "초봄",
  "늦봄",
  "한가을",
  "초가을",
  "늦가을",
] as const;
const SEASON_TERMS = new Set(["봄", "여름", "가을", "겨울", "환절기"]);

export function lineHasGaewoonRecoCue(line: string): boolean {
  return GAEWOON_RECO_CUE.test(line);
}

function isEmbeddedInCompound(
  line: string,
  term: string,
  i: number,
  compounds: readonly string[],
): boolean {
  return compounds.some((c) => {
    if (c === term || !c.includes(term)) return false;
    const start = i - c.indexOf(term);
    return start >= 0 && line.slice(start, start + c.length) === c;
  });
}

export function lineHasStandaloneTerm(line: string, term: string): boolean {
  const compounds: readonly string[] = SEASON_TERMS.has(term)
    ? [...COLOR_COMPOUNDS, ...SEASON_COMPOUNDS]
    : COLOR_COMPOUNDS;
  let from = 0;
  while (from <= line.length) {
    const i = line.indexOf(term, from);
    if (i < 0) return false;
    // "북동쪽·남서쪽" 안의 "동쪽·서쪽"은 단독 방향이 아니다(2026-12-04 거짓 양성)
    if (/^[동서남북]쪽$/.test(term) && i > 0 && /[동서남북]/.test(line[i - 1])) {
      from = i + term.length;
      continue;
    }
    if (isEmbeddedInCompound(line, term, i, compounds)) {
      from = i + term.length;
      continue;
    }
    if (SEASON_TERMS.has(term)) {
      // 계절 추천으로 명시된 경우만 (계절은 겨울 / 겨울의 결을 곁에)
      const asReco =
        new RegExp(`계절은\\s*${term}`).test(line) ||
        new RegExp(`${term}\\s*(?:의\\s*)?결을\\s*곁`).test(line) ||
        ( /개운/.test(line) &&
          new RegExp(`(?:맞는|추천|곁에).{0,12}${term}|${term}.{0,12}(?:곁에|추천)`).test(line) );
      if (!asReco) {
        from = i + term.length;
        continue;
      }
    }
    return true;
  }
  return false;
}

const GAEWOON_AVOID_RE = /줄여|줄이|피해|피하|멀리|부담|지쳐|지치|적당히|삼가|조심|과하면|많이\s*접하면|오래\s*머물|한\s*번에\s*많이|[가-힣]+기보다|포인트로만|조금만\s*쓰|가볍게만/;

export function inspectGaewoonMismatches(
  body: string,
  gaewoon: GaewoonFacts,
  /** 희신 오행(거들어 주는 기운): 그 색·방향도 개운 권유로 허용한다. 계절은 용신 것만 */
  heeElements: readonly ElementKo[] = [],
): StyleIssue[] {
  const allowed = new Set<string>([
    ...gaewoon.colors,
    ...gaewoon.directions,
    gaewoon.season,
  ]);
  for (const el of heeElements) {
    for (const c of GAEWOON_BY_ELEMENT[el].colors) allowed.add(c);
    for (const d of GAEWOON_BY_ELEMENT[el].directions) allowed.add(d);
  }
  const foreign: string[] = [];
  for (const el of Object.keys(GAEWOON_BY_ELEMENT) as ElementKo[]) {
    if (el === gaewoon.element) continue;
    const row = GAEWOON_BY_ELEMENT[el];
    for (const c of row.colors) {
      if (!allowed.has(c) && !foreign.includes(c)) foreign.push(c);
    }
    for (const d of row.directions) {
      if (!allowed.has(d) && !foreign.includes(d)) foreign.push(d);
    }
    if (!allowed.has(row.season) && !foreign.includes(row.season)) {
      foreign.push(row.season);
    }
  }
  const issues: StyleIssue[] = [];
  const lines = body.split("\n");
  let inGaewoonSection = false;
  lines.forEach((line, idx) => {
    if (/<<<SAJU:gaewoon>>>/i.test(line) || /^#{1,3}\s*개운법/.test(line)) {
      inGaewoonSection = true;
    } else if (/<<<SAJU:[a-zA-Z]+>>>/.test(line) || /^##\s+\S/.test(line)) {
      if (!/^#{1,3}\s*개운법/.test(line)) inGaewoonSection = false;
    }
    // 개운법 장 전체, 또는 다른 장의 개운 추천 문장만
    if (!inGaewoonSection && !lineHasGaewoonRecoCue(line)) return;
    // "초록빛 공간은 줄여"처럼 피하라는 문장 속 다른 오행 색은 권유가 아니라 건너뛴다
    const recoText = line.split(/(?<=[.!?])\s+/).filter((sent) => !GAEWOON_AVOID_RE.test(sent)).join(" ");
    for (const term of foreign) {
      if (lineHasStandaloneTerm(recoText, term)) {
        issues.push({ kind: "gaewoon_mismatch", match: term, line: idx + 1 });
      }
    }
  });
  return issues;
}


/** 대운 장의 'N세' 표현이 대운 시작 나이나 현재 나이와 다르면 daewoon_age_mismatch 경고 */
/**
 * 나이 구간의 끝 나이 판정: 바로 앞이 "A~", "A세에서"처럼 구간 시작 A이고 A가 대운 시작 나이면, A+9(구간 끝 나이)는 맞는 나이다.
 * ("24~33세 구간"의 33은 시작 나이가 아니라 구간의 끝이다.)
 */
export function isDaewoonRangeEnd(text: string, idx: number, n: number, startAges: ReadonlySet<number>): boolean {
  const m = /(\d{1,3})\s*(?:세|살)?\s*(?:~|∼|-|에서)\s*$/.exec(text.slice(0, idx));
  if (!m) return false;
  const start = Number(m[1]);
  return startAges.has(start) && n === start + 9;
}

/** 본문의 "YYYY년 … N세" 쌍이 코드 나이(연도 차)와 맞는지: 대운 장의 연도별 나이 줄은 대운 나이가 아니다 */
function isYearAgePair(text: string, idx: number, n: number, birthYear?: number): boolean {
  if (birthYear == null) return false;
  const m = /(20\d{2})\s*년[^0-9]{0,8}$/.exec(text.slice(Math.max(0, idx - 14), idx));
  return !!m && n === Number(m[1]) - birthYear;
}

export function inspectDaewoonAgeMismatches(
  body: string,
  daewoon: readonly DaewoonPillar[],
  currentAge?: number,
  /** 과거 연도 근거에 코드가 붙인 그해 만 나이(대운 장에서도 쓸 수 있다) */
  extraAges: readonly number[] = [],
  /** 출생 연도(연도별 나이 쌍 "2028년, 63세"를 연도 − 출생 연도와 대조한다. saju/age.ts) */
  birthYear?: number,
): StyleIssue[] {
  const startSet = new Set(daewoon.filter((d) => typeof d.startAge === "number").map((d) => d.startAge as number));
  const allowedAges = new Set<number>(extraAges);
  if (typeof currentAge === "number") allowedAges.add(currentAge);
  for (const d of daewoon) {
    if (typeof d.startAge === "number") {
      allowedAges.add(d.startAge);
      // 코드가 주는 구간 문자열("12~21세")의 끝 나이 = 다음 대운 시작 나이 − 1
      allowedAges.add(d.startAge - 1);
      allowedAges.add(d.startAge + 9);
    }
  }
  if (allowedAges.size === 0) return [];

  const issues: StyleIssue[] = [];
  const ageRe = /(\d{1,2})\s*세/g;
  body.split("\n").forEach((line, i) => {
    ageRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = ageRe.exec(line)) !== null) {
      const age = Number(m[1]);
      if (!allowedAges.has(age) && !isDaewoonRangeEnd(line, m.index ?? 0, age, startSet) && !isYearAgePair(line, m.index ?? 0, age, birthYear)) {
        issues.push({ kind: "daewoon_age_mismatch", match: m[0], line: i + 1 });
      }
    }
  });
  return issues;
}

/**
 * 모든 장 검사: "N세 대운" 또는 "N세 구간"에서 N이 대운 시작 나이가 아니면 daewoon_age_mismatch 경고.
 */
export function inspectDaewoonLabelAgeMismatches(
  body: string,
  daewoon: readonly DaewoonPillar[],
): StyleIssue[] {
  const startAges = new Set<number>();
  for (const d of daewoon) {
    if (typeof d.startAge === "number") startAges.add(d.startAge);
  }
  if (startAges.size === 0) return [];

  const issues: StyleIssue[] = [];
  const re = /(\d{1,2})\s*세\s*(?:대운|구간)/g;
  body.split("\n").forEach((line, i) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      const age = Number(m[1]);
      if (!startAges.has(age) && !isDaewoonRangeEnd(line, m.index ?? 0, age, startAges)) {
        issues.push({ kind: "daewoon_age_mismatch", match: m[0], line: i + 1 });
      }
    }
  });
  return issues;
}

/** 문장 조각 나누기: 쉼표는 "10월, 11월"처럼 달 목록 사이면 자르지 않는다 */
const MONTH_SEG_SPLIT_RE = /[.!?。]|(?<=(?<!월),|지만|는데)\s+/;

const CAUTION_CUE_RE = /피해|피하|조심|주의|금지|보류|미루|미뤄|삼가|늦추|멈추|서두르지|흔들리|부담|피로|지치|채우지\s*않|엇갈|부딪/;
const RECOMMEND_CUE_RE = /차선|추천|좋아|좋은\s*달|움직여|최적/;

/** "3월의 긴장이 풀리며"처럼 지나간 부담을 가리키는 달 언급은 그 달을 추천하는 말이 아니다 */
const PAST_STRAIN_REF_RE =
  /\d{1,2}\s*월의\s*(?:긴장|부담|여파|무게|피로|압박|갈등|후유증|불안|충돌|여운)|\d{1,2}\s*월\s*까지(?:는|도)?/g;

function extractMonthNumbersInSegment(seg0: string): number[] {
  const seg = seg0.replace(PAST_STRAIN_REF_RE, "");
  const out = new Set<number>();
  for (const m of seg.matchAll(/(\d{1,2})\s*~\s*(\d{1,2})\s*월/g)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a >= 1 && b <= 12 && a <= b) {
      for (let x = a; x <= b; x++) out.add(x);
    }
  }
  for (const m of seg.matchAll(/(?<!\d)(\d{1,2})\s*월/g)) {
    const x = Number(m[1]);
    if (x >= 1 && x <= 12) out.add(x);
  }
  return [...out];
}

/**
 * 단일 장 안에서 주의 달(cautionYms)을 추천·차선·좋아·움직여와 함께 쓰면 month_conflict 경고.
 */
export function inspectSectionMonthConflicts(
  markdown: string,
  cautionYms: readonly string[],
): StyleIssue[] {
  if (cautionYms.length === 0) return [];
  const cautionMonths = new Set(cautionYms.map((ym) => Number(ym.slice(5, 7))));
  const issues: StyleIssue[] = [];
  const lines = markdown.split("\n");

  lines.forEach((rawLine, idx) => {
    const scrollIdx = rawLine.indexOf("📜");
    const line = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
    if (!line.trim() || /^\s*#{1,6}\s/.test(line)) return;
    for (const seg of line.split(MONTH_SEG_SPLIT_RE)) {
      if (!RECOMMEND_CUE_RE.test(seg) || CAUTION_CUE_RE.test(seg)) continue;
      for (const mo of extractMonthNumbersInSegment(seg)) {
        if (cautionMonths.has(mo)) {
          issues.push({ kind: "month_conflict", match: `${mo}월`, line: idx + 1 });
        }
      }
    }
  });
  return issues;
}

/**
 * 리포트 전체 검사: 한 장에서 '피해/조심/주의/금지'라고 한 달이
 * 다른 장에서 '차선/추천/좋아/움직여'와 함께 나오면 month_conflict 경고를 낸다.
 */
export function inspectReportMonthConflicts(
  sections: Record<string, string>,
): { sectionId: string; issue: StyleIssue }[] {
  const cautionedBySection = new Map<number, Set<string>>();

  for (const [secId, md] of Object.entries(sections)) {
    for (const rawLine of md.split("\n")) {
      const scrollIdx = rawLine.indexOf("📜");
      const line = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
      if (!line.trim() || /^\s*#{1,6}\s/.test(line)) continue;
      for (const seg of line.split(MONTH_SEG_SPLIT_RE)) {
        if (!CAUTION_CUE_RE.test(seg)) continue;
        for (const mo of extractMonthNumbersInSegment(seg)) {
          const set = cautionedBySection.get(mo) ?? new Set<string>();
          set.add(secId);
          cautionedBySection.set(mo, set);
        }
      }
    }
  }

  const conflicts: { sectionId: string; issue: StyleIssue }[] = [];
  for (const [secId, md] of Object.entries(sections)) {
    const lines = md.split("\n");
    lines.forEach((rawLine, idx) => {
      const scrollIdx = rawLine.indexOf("📜");
      const line = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
      if (!line.trim() || /^\s*#{1,6}\s/.test(line)) return;
      for (const seg of line.split(MONTH_SEG_SPLIT_RE)) {
        if (!RECOMMEND_CUE_RE.test(seg) || CAUTION_CUE_RE.test(seg)) continue;
        for (const mo of extractMonthNumbersInSegment(seg)) {
          const sources = cautionedBySection.get(mo);
          if (!sources) continue;
          const otherSectionHasCaution = [...sources].some((s) => s !== secId);
          if (otherSectionHasCaution) {
            conflicts.push({
              sectionId: secId,
              issue: { kind: "month_conflict", match: `${mo}월`, line: idx + 1 },
            });
          }
        }
      }
    });
  }
  return conflicts;
}

export { isBalanceSentence } from "./balance";

/** "2027년인 2027년", "2026년(2026년)", "2027년 2027년"처럼 같은 연도가 바로 이어지는 비문 */
export const SAME_YEAR_RUN_RE = /(\d{4})년(?:은|는|이|가|의|인|이란|이라는|이라고)?\s*\(?\s*\1년/g;

/** 물음표·느낌표·마침표와 닫는 따옴표 사이의 빈칸(「…될까? 」, “…될까? ”, "아직이야? "라는) */
export const QUOTE_GAP_RES: RegExp[] = [
  /[?!.…][ \t]+[”’」』]/g,
  /[?!.…][ \t]+(?=["'](?:라는|라고|라며|이라|이란))/g,
];

/**
 * 한 문장 안에서 "달 이름을 붙인 달 목록"(예: "11월인 지금과 12월은 다지기 달")의 달들을 모두 찾는다.
 * 달 사이에 과·와·및·랑·하고·쉼표·가운뎃점이 있고, 달 뒤에 짧은 수식(인 지금)이 올 수 있다.
 */
export const MONTH_RUN_BEFORE_LABEL_RE =
  /((?:\d{1,2}\s*월(?:은|는|이|가|도|을|를|인\s*[가-힣]{1,4})?\s*(?:과|와|및|랑|하고|,|·)?\s*)+)[^\d월,]{0,16}$/;

export { bestMonthClaim } from "./timing";

const EL_KO: Record<string, string> = { 甲: "나무", 乙: "나무", 丙: "불", 丁: "불", 戊: "흙", 己: "흙", 庚: "쇠", 辛: "쇠", 壬: "물", 癸: "물" };
const BR_EL: Record<string, string> = { 寅: "나무", 卯: "나무", 巳: "불", 午: "불", 辰: "흙", 戌: "흙", 丑: "흙", 未: "흙", 申: "쇠", 酉: "쇠", 亥: "물", 子: "물" };
const COUNT_WORD: Record<string, number> = { 두: 2, 세: 3, 네: 4, 2: 2, 3: 3, 4: 4 };

/**
 * "세 기둥의 위쪽 글자가 모두 쇠" 같은 문장의 기둥 수가 실제와 같은지 본다.
 * 위쪽·하늘 글자는 천간, 아래쪽·땅 글자는 지지 기준. 실제로 그 오행인 기둥 수와 다르면 불일치.
 */
export function inspectPillarCounts(
  sentence: string,
  pillars: { stem: string; branch: string }[],
): { claimed: number; actual: number; element: string; part: "sky" | "earth" } | null {
  const el = /(?:모두|전부|다)\s*(쇠|불|물|흙|나무)|(쇠|불|물|흙|나무)(?:로|뿐|가)\s*(?:가득|전부|모두)/.exec(sentence);
  const element = el?.[1] ?? el?.[2];
  if (!element) return null;
  // 원소 표현 앞에서 가장 가까운 "N 기둥"이 이 문장의 주장이다("네 기둥 가운데 세 기둥의 … 모두 쇠" → 세)
  const m = [...sentence.matchAll(/(두|세|네|[2-4])\s*(?:개\s*)?기둥/g)].filter((x) => (x.index ?? 0) < (el?.index ?? 0)).pop();
  if (!m) return null;
  const part: "sky" | "earth" | null = /위쪽|하늘|천간/.test(sentence) ? "sky" : /아래쪽|땅|지지/.test(sentence) ? "earth" : null;
  if (!part) return null;
  const actual = pillars.filter((p) => (part === "sky" ? EL_KO[p.stem] : BR_EL[p.branch]) === element).length;
  const claimed = COUNT_WORD[m[1]] ?? Number(m[1]);
  return claimed === actual ? null : { claimed, actual, element, part };
}

const COUNT_WORDS: Record<string, number> = { 하나: 1, 한: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 넷: 4, 네: 4, 다섯: 5 };

/**
 * "조심해야 할 달이 하나 있어" 뒤에 두 달을 나열하는 식의 숫자 모순을 찾는다.
 * 선언한 개수와, 같은 줄 나머지·바로 다음 줄에 나열된 서로 다른 달의 수가 다르면 불일치.
 */
export function inspectMonthCountContradictions(
  lines: readonly string[],
): { line: number; declared: number; listed: number; text: string }[] {
  const out: { line: number; declared: number; listed: number; text: string }[] = [];
  const decl = /(?:달|월)[이가은는]?\s*(하나|한\s*개|둘|두\s*개|셋|세\s*개|넷|네\s*개|다섯)\s*(?:있|야|이야|정도|뿐)/;
  lines.forEach((line, i) => {
    if (/^\s*(?:#{1,6}\s|📜|✅|\*\*)/.test(line)) return;
    const parts = line.match(/[^.!?。…]+[.!?。…]*/g) ?? [];
    parts.forEach((part, pi) => {
      const m = decl.exec(part);
      if (!m || !/조심|좋은|쉬어|다지기|기회|결정|움직/.test(part)) return;
      const declared = COUNT_WORDS[m[1].replace(/\s*개/, "")] ?? 0;
      if (!declared) return;
      // 같은 줄의 뒤 문장 + 바로 다음 비어 있지 않은 줄에서 나열된 달
      let rest = parts.slice(pi + 1).join(" ");
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      if (!rest.trim() && j < lines.length && !/^\s*(?:#{1,6}\s|📜|✅|\*\*)/.test(lines[j])) rest = lines[j];
      const listed = new Set<string>();
      for (const mm of rest.matchAll(/(?<!\d)(\d{1,2})\s*월/g)) listed.add(mm[1]);
      // 첫 문장(개수를 말한 바로 뒤 한 문장)에 나열된 달만 본다
      const firstSentence = (rest.match(/[^.!?。…]+[.!?。…]*/) ?? [""])[0];
      const firstListed = new Set<string>();
      for (const mm of firstSentence.matchAll(/(?<!\d)(\d{1,2})\s*월/g)) firstListed.add(mm[1]);
      if (firstListed.size > 0 && firstListed.size !== declared) {
        out.push({ line: i + 1, declared, listed: firstListed.size, text: `${part.trim()} ${firstSentence.trim()}` });
      }
      void listed;
    });
  });
  return out;
}

/** 대운 간지(한자 또는 한글)가 한 문장에 나올 때, 해당 대운의 effectLabel과 반대로 풀었는지(과열·과다 대운을 좋게 풂) */
export const POSITIVE_DAEWOON_WORDS = /따뜻하고\s*안정|따뜻하고\s*편안|편안하게\s*풀|안정되는\s*쪽|순탄|훨씬\s*편해|부드럽게\s*풀/;
export const CAUTION_DAEWOON_WORDS = /과열|과다|넘치|주의|조심|지나치|치우|식혀|경계/;
