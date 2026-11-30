/**
 * 자리별 십신(지장간 포함) · 강약(득령·득지·득세) · 용신/희신/기신 · 격.
 * 순수 함수. AI 호출 없음.
 */
import type { AnalysisInput, Evidence, GyeokResult, Position, PositionHidden, StrengthResult, Yongshin } from "./types";
import {
  CONTROLS,
  EL_EASY,
  EL_ORDER,
  GENERATES,
  GROUP_EASY,
  GROUP_SHORT,
  GROUPS,
  HIDDEN,
  PALACES,
  PALACE_PLAIN,
  TEN_GOD_EASY,
  branchEl,
  groupOfGod,
  hiddenShares,
  mainStemOf,
  stemEl,
  tenGodOf,
  type El,
  type Group,
  type Palace,
  type TenGod,
} from "./tables";

export function pillarList(input: AnalysisInput): { palace: Palace; stem: string; branch: string }[] {
  const out: { palace: Palace; stem: string; branch: string }[] = [];
  for (const p of PALACES) {
    const pil = input.pillars[p];
    if (pil) out.push({ palace: p, stem: pil.stem, branch: pil.branch });
  }
  return out;
}

/* ---------------------------------------------------------------- 1-1 자리별 십신 */

export function buildPositions(input: AnalysisInput): Position[] {
  const dayStem = input.pillars.day.stem;
  const pillars = pillarList(input);
  // 투출 판정: 일간을 뺀 천간(년·월·시)에 같은 글자가 있는가
  const revealedStems = new Set(pillars.filter((p) => p.palace !== "day").map((p) => p.stem));
  const out: Position[] = [];
  for (const p of pillars) {
    const isDay = p.palace === "day";
    out.push({
      slot: `${p.palace}Stem`,
      palace: p.palace,
      type: "stem",
      char: p.stem,
      element: stemEl(p.stem),
      tenGod: isDay ? null : tenGodOf(dayStem, p.stem),
      group: isDay ? null : groupOfGod(tenGodOf(dayStem, p.stem)),
      isDayMaster: isDay,
      hidden: [],
    });
    const hidden: PositionHidden[] = HIDDEN[p.branch].map((h) => {
      const tg = tenGodOf(dayStem, h.stem);
      return { stem: h.stem, role: h.role, tenGod: tg, group: groupOfGod(tg), revealed: revealedStems.has(h.stem) };
    });
    const main = hidden[hidden.length - 1];
    out.push({
      slot: `${p.palace}Branch`,
      palace: p.palace,
      type: "branch",
      char: p.branch,
      element: branchEl(p.branch),
      tenGod: main.tenGod,
      group: main.group,
      isDayMaster: false,
      hidden,
    });
  }
  return out;
}

/* ---------------------------------------------------------------- 1-2 강약 */

/** 지지 자리의 힘 비중: 월령이 가장 크고 일지가 다음 (월지 3 · 일지 2 · 년지 1 · 시지 1) */
const BRANCH_POWER: Record<Palace, number> = { month: 3, day: 2, year: 1, hour: 1 };

function emptyGroups(): Record<Group, number> {
  return { 비겁: 0, 식상: 0, 재성: 0, 관성: 0, 인성: 0 };
}

/** 십성 묶음별 가중 합. 천간(일간 제외)은 자리당 1, 지지는 자리 힘을 지장간 몫으로 나눈다 */
export function groupWeights(positions: Position[]): Record<Group, number> {
  const w = emptyGroups();
  for (const p of positions) {
    if (p.isDayMaster) continue;
    if (p.type === "stem") {
      w[p.group as Group] += 1;
      continue;
    }
    const shares = hiddenShares(p.char);
    p.hidden.forEach((h, i) => {
      w[h.group] += BRANCH_POWER[p.palace] * shares[i].share;
    });
  }
  return w;
}

/** 천간(일간 제외) + 지지 본기 개수 */
export function groupCounts(positions: Position[]): Record<Group, number> {
  const c = emptyGroups();
  for (const p of positions) {
    if (p.isDayMaster || !p.group) continue;
    c[p.group] += 1;
  }
  return c;
}

const isHelp = (g: Group) => g === "비겁" || g === "인성";

function branchHelpShare(p: Position): number {
  const shares = hiddenShares(p.char);
  return p.hidden.reduce((s, h, i) => s + (isHelp(h.group) ? shares[i].share : 0), 0);
}

/** 오행별 가중 합(일간 포함). 천간은 자리당 1, 지지는 자리 힘을 지장간 몫으로 나눠 그 지장간 오행에 더한다 */
export function elementWeights(positions: Position[]): Record<El, number> {
  const w: Record<El, number> = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
  for (const p of positions) {
    if (p.type === "stem") {
      w[p.element] += 1;
      continue;
    }
    const shares = hiddenShares(p.char);
    p.hidden.forEach((h, i) => {
      w[stemEl(h.stem)] += BRANCH_POWER[p.palace] * shares[i].share;
    });
  }
  return w;
}

export function elementCounts(input: AnalysisInput): Record<El, number> {
  const c: Record<El, number> = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
  for (const p of pillarList(input)) {
    c[stemEl(p.stem)] += 1;
    c[branchEl(p.branch)] += 1;
  }
  return c;
}

/** 십성 묶음 → 오행 (일간 오행 기준) */
export function groupElement(dayMaster: El, g: Group): El {
  switch (g) {
    case "비겁":
      return dayMaster;
    case "식상":
      return GENERATES[dayMaster];
    case "재성":
      return CONTROLS[dayMaster];
    case "관성":
      return EL_ORDER.find((e) => CONTROLS[e] === dayMaster)!;
    default:
      return EL_ORDER.find((e) => GENERATES[e] === dayMaster)!;
  }
}

const SUMMER = new Set(["巳", "午", "未"]);
const WINTER = new Set(["亥", "子", "丑"]);

type Tier = -2 | -1 | 0 | 1 | 2;

function pickYongshin(
  input: AnalysisInput,
  verdict: "신강" | "신약",
  weights: Record<Group, number>,
  counts: Record<Group, number>,
): Yongshin {
  const dayEl = stemEl(input.pillars.day.stem);
  const ec = elementCounts(input);
  const mb = input.pillars.month.branch;
  const tier: Record<El, Tier> = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };

  // 1단계 조후 (여름은 식히고 겨울은 데운다 — 궁통보감의 기본 원리)
  if (SUMMER.has(mb) && (ec.화 >= 3 || ec.수 === 0)) {
    tier.수 = 2;
    tier.금 = 1;
    tier.토 = -1;
    tier.화 = -2;
    return { element: "수", stage: "조후", group: null, tier, hee: ["금"], gi: ["화"], note: `여름 달(${mb}) · 불 ${ec.화}·물 ${ec.수} → 물로 식힘` };
  }
  if (WINTER.has(mb) && (ec.화 === 0 || ec.수 >= 3)) {
    tier.화 = 2;
    tier.목 = 1;
    tier.금 = -1;
    tier.수 = -2;
    return { element: "화", stage: "조후", group: null, tier, hee: ["목"], gi: ["수"], note: `겨울 달(${mb}) · 불 ${ec.화}·물 ${ec.수} → 불로 데움` };
  }

  // 2단계 억부 (기존 PRD 7-3 분기 규칙과 같은 순서, 강약만 새 기준)
  const groupTier: Record<Group, Tier> = { 비겁: 0, 식상: 0, 재성: 0, 관성: 0, 인성: 0 };
  let yong: Group;
  let note: string;
  const biggestDrain = weights.관성 >= weights.식상 && weights.관성 >= weights.재성;
  if (verdict === "신약") {
    // 일간을 누르는 가장 큰 힘이 관성이면(월지 가중 포함) 인성으로 풀어 준다(살인상생·관인상생 원리)
    if (weights.관성 >= 1.5 && biggestDrain) {
      yong = "인성";
      note = `신약 · 책임 기운이 가장 큰 압박(가중 ${weights.관성.toFixed(1)}) → 도움 기운`;
    } else if (counts.비겁 < counts.인성) {
      yong = "비겁";
      note = `신약 · 내 편(${counts.비겁}) < 도움(${counts.인성}) → 내 편 기운`;
    } else {
      yong = "인성";
      note = `신약 · 도움 기운(${counts.인성})이 내 편(${counts.비겁})보다 같거나 적음 → 도움 기운`;
    }
    const other: Group = yong === "인성" ? "비겁" : "인성";
    groupTier[yong] = 2;
    groupTier[other] = 1;
    groupTier.재성 = -2;
    groupTier.식상 = -1;
    groupTier.관성 = weights.관성 >= 1.5 && biggestDrain ? -2 : -1;
  } else {
    if (counts.인성 > counts.비겁) {
      yong = "재성";
      note = `신강 · 도움(${counts.인성}) > 내 편(${counts.비겁}) → 돈 기운으로 눌러 줌`;
    } else if (weights.관성 >= 3) {
      yong = "식상";
      note = `신강 · 책임 기운 가중 ${weights.관성.toFixed(1)} → 재주 기운으로 풀어 줌`;
    } else if (counts.재성 < counts.식상) {
      yong = "재성";
      note = `신강 · 돈 기운(${counts.재성}) < 재주(${counts.식상}) → 돈 기운`;
    } else {
      yong = "식상";
      note = `신강 · 재주(${counts.식상}) ≤ 돈 기운(${counts.재성}) → 재주 기운`;
    }
    const chain: Record<string, Group> = { 식상: "재성", 재성: "식상", 관성: "재성" };
    groupTier[yong] = 2;
    groupTier[chain[yong]] = 1;
    groupTier.인성 = -2;
    groupTier.비겁 = -2;
  }
  for (const g of GROUPS) tier[groupElement(dayEl, g)] = groupTier[g];
  const hee = EL_ORDER.filter((e) => tier[e] === 1);
  const gi = EL_ORDER.filter((e) => tier[e] === -2);
  return { element: groupElement(dayEl, yong), stage: "억부", group: yong, tier, hee, gi, note };
}

export function analyzeStrength(input: AnalysisInput, positions: Position[]): StrengthResult {
  const weights = groupWeights(positions);
  const counts = groupCounts(positions);
  const help = weights.비겁 + weights.인성;
  const drain = weights.식상 + weights.재성 + weights.관성;
  const balance = help - drain;

  const monthBr = positions.find((p) => p.slot === "monthBranch")!;
  const dayBr = positions.find((p) => p.slot === "dayBranch")!;
  const deukryeong = branchHelpShare(monthBr) >= 0.5;
  const deukji = branchHelpShare(dayBr) >= 0.5;
  // 득세: 월지·일지를 뺀 나머지 천간·지지의 도움 ≥ 소모
  let sh = 0;
  let sd = 0;
  for (const p of positions) {
    if (p.isDayMaster || p.slot === "monthBranch" || p.slot === "dayBranch") continue;
    if (p.type === "stem") {
      if (isHelp(p.group as Group)) sh += 1;
      else sd += 1;
    } else {
      const shares = hiddenShares(p.char);
      p.hidden.forEach((h, i) => {
        const v = BRANCH_POWER[p.palace] * shares[i].share;
        if (isHelp(h.group)) sh += v;
        else sd += v;
      });
    }
  }
  const deukse = sh >= sd;
  const points = (deukryeong ? 2 : 0) + (deukji ? 1 : 0) + (deukse ? 1 : 0);
  let verdict: "신강" | "신약";
  if (points >= 3) verdict = "신강";
  else if (points <= 1) verdict = "신약";
  else verdict = balance >= 0 ? "신강" : "신약";
  const yongshin = pickYongshin(input, verdict, weights, counts);
  return { verdict, deukryeong, deukji, deukse, points, balance, weights, counts, neutralish: points === 2, yongshin };
}

/* ---------------------------------------------------------------- 1-3 격 */

const GYEOK_PLAIN: Record<string, string> = {
  정관격: "반듯함과 책임 안에서 인정받으려는 틀이야. 규칙을 지키는 쪽이 편하고, 흐트러진 모습을 스스로 못 견뎌.",
  편관격: "압박 속에서 힘이 나는 틀이야. 몰아붙여지는 상황에서 오히려 존재감이 커져.",
  정인격: "도움과 배움을 받아 크는 틀이야. 믿고 기댈 곳이 있을 때 실력이 제대로 나와.",
  편인격: "남들과 다른 길로 파고드는 틀이야. 한 분야를 독특하게 깊이 파는 쪽에 힘이 실려.",
  식신격: "여유롭게 내놓는 재주로 사는 틀이야. 마음이 편할 때 결과물이 가장 좋아.",
  상관격: "날카롭게 표현하는 재주로 사는 틀이야. 틀에 갇히면 답답해하고, 말과 아이디어가 거침없어.",
  정재격: "꾸준히 쌓아 올리는 틀이야. 안정된 수입과 계획이 있어야 마음이 놓여.",
  편재격: "크게 굴리고 움직이는 틀이야. 사람과 돈이 오가는 판에서 감각이 살아나.",
  건록격: "스스로 서는 힘이 바탕인 틀이야. 남에게 맡기기보다 내 손으로 해야 직성이 풀려.",
  월겁격: "내 몫을 지키는 힘이 바탕인 틀이야. 남에게 맡기기보다 내 손으로 해야 직성이 풀려.",
  양인격: "밀어붙이는 힘이 바탕인 틀이야. 한번 마음먹으면 물러서지 않는 날 선 끈기가 있어.",
};

const GYEOK_BY_GOD: Record<TenGod, string> = {
  정관: "정관격",
  편관: "편관격",
  정인: "정인격",
  편인: "편인격",
  식신: "식신격",
  상관: "상관격",
  정재: "정재격",
  편재: "편재격",
  비견: "건록격",
  겁재: "월겁격",
};

/**
 * 격: 월지 지장간 중 천간에 투출한 것(본기 → 중기 → 여기 순), 없으면 월지 본기.
 * 비견은 건록격, 겁재는 양간이면 양인격·음간이면 월겁격.
 */
export function analyzeGyeok(input: AnalysisInput, positions: Position[]): GyeokResult {
  const monthBr = positions.find((p) => p.slot === "monthBranch")!;
  const order = [...monthBr.hidden].reverse(); // 본기 → 중기 → 여기
  const picked = order.find((h) => h.revealed) ?? order[0];
  let name = GYEOK_BY_GOD[picked.tenGod];
  if (picked.tenGod === "겁재" && "甲丙戊庚壬".includes(input.pillars.day.stem)) name = "양인격";
  const evidence: Evidence = {
    key: "gyeok",
    kind: "gyeok",
    where: ["month"],
    plain: `${PALACE_PLAIN.month}에서 ${TEN_GOD_EASY[picked.tenGod]}이 바탕을 이뤄. ${GYEOK_PLAIN[name]}`,
    chapters: ["myeongsik"],
    strength: 3,
    keywords: [TEN_GOD_EASY[picked.tenGod]],
    chars: [monthBr.char, picked.stem],
  };
  return { name, basis: { stem: picked.stem, tenGod: picked.tenGod, role: picked.role, revealed: picked.revealed }, evidence };
}

export { EL_EASY, GROUP_EASY, GROUP_SHORT, mainStemOf };
