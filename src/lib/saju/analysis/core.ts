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

/**
 * 조후 필요도 J의 기준 상수. 근거와 "5건 테스트 후 조정" 메모는 docs/PLAN-rewrite.md 20.
 * 여름 달: 물 비율이 JOHU.otherMax 미만일 때 J = clamp((불+흙 비율 − JOHU.heat) / JOHU.span, 0, 1). 겨울 달은 불·물 반대.
 * 구간: J ≥ strong → 강(조후가 용신), J ≥ mid → 중(억부 용신 유지, 조후 용신을 희신으로), 그 아래 → 약(억부만).
 */
export const JOHU = { heat: 0.4, span: 0.2, otherMax: 0.15, strong: 0.6, mid: 0.3 } as const;
export type JohuBand = "강" | "중" | "약";
export type JohuInfo = { season: "여름" | "겨울" | null; pct: Record<El, number>; J: number; band: JohuBand; yong: El | null; tier: Record<El, number> };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** 월지가 여름·겨울일 때 지장간 가중 오행 비율로 조후 필요도 J와 구간을 계산한다 */
export function johuOf(positions: Position[], monthBranch: string): JohuInfo {
  const w = elementWeights(positions);
  const tot = EL_ORDER.reduce((n, e) => n + w[e], 0) || 1;
  const pct = Object.fromEntries(EL_ORDER.map((e) => [e, w[e] / tot])) as Record<El, number>;
  const bandOf = (J: number): JohuBand => (J >= JOHU.strong ? "강" : J >= JOHU.mid ? "중" : "약");
  if (SUMMER.has(monthBranch)) {
    const J = pct.수 < JOHU.otherMax ? clamp01((pct.화 + pct.토 - JOHU.heat) / JOHU.span) : 0;
    return { season: "여름", pct, J, band: bandOf(J), yong: "수", tier: { 수: 2, 금: 1, 토: -1, 화: -2, 목: 0 } };
  }
  if (WINTER.has(monthBranch)) {
    const J = pct.화 < JOHU.otherMax ? clamp01((pct.수 + pct.금 - JOHU.heat) / JOHU.span) : 0;
    return { season: "겨울", pct, J, band: bandOf(J), yong: "화", tier: { 화: 2, 목: 1, 금: -1, 수: -2, 토: 0 } };
  }
  return { season: null, pct, J: 0, band: "약", yong: null, tier: { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 } };
}

/** 억부 등급과 조후 등급을 구간(강·중·약)으로 합친다 */
export function mergeJohu(base: Record<El, number>, j: JohuInfo): Record<El, number> {
  if (j.band === "약" || !j.yong) return { ...base };
  const out = { ...base };
  if (j.band === "강") {
    const dev = EL_ORDER.find((e) => base[e] === 2);
    for (const e of EL_ORDER) out[e] = j.tier[e];
    // 억부 용신은 최소 희신(+1)으로 남긴다
    if (dev && dev !== j.yong) out[dev] = Math.max(out[dev], 1);
    return out;
  }
  for (const e of EL_ORDER) {
    const jt = j.tier[e];
    // 억부 용신(+2)은 그대로. 조후와 부호가 반대인 나머지 오행은 한신(0)으로 낮춘다
    if (base[e] !== 2 && jt !== 0 && base[e] !== 0 && Math.sign(jt) !== Math.sign(base[e])) out[e] = 0;
  }
  out[j.yong] = Math.max(out[j.yong], 1);
  return out;
}

type Tier = -2 | -1 | 0 | 1 | 2;

/** 전왕(비겁만)·종강(인성 포함): 일간 오행과 그를 낳는 오행이 가중 85% 이상(또는 겉 글자 전부+가중 70% 이상)이고 극하는 오행의 뿌리가 없다 */
function detectSpecial(positions: Position[], dayEl: El): { kind: "전왕" | "종강"; yong: El; other: El | null } | null {
  const inEl = groupElement(dayEl, "인성");
  const gwanEl = groupElement(dayEl, "관성");
  const ew = elementWeights(positions);
  const total = EL_ORDER.reduce((s, e) => s + ew[e], 0);
  const weighted = (ew[dayEl] + ew[inEl]) / total;
  const outer = positions.filter((p) => p.element === dayEl || p.element === inEl).length / positions.length;
  const rooted = positions.some((p) => (p.type === "stem" ? p.element === gwanEl : p.hidden.some((h) => h.role !== "여기" && stemEl(h.stem) === gwanEl)));
  // 가중 85% 이상이거나, 겉 글자(천간·지지 본기)가 전부 그 두 오행이고 가중 70% 이상(巳 속 庚·戊 같은 잡기운 때문에 가중만으론 85%에 못 미치는 경우)
  if (rooted || !(weighted >= 0.85 || (outer === 1 && weighted >= 0.7))) return null;
  const inPresent = ew[inEl] >= 1;
  const yong = inPresent && ew[inEl] > ew[dayEl] ? inEl : dayEl;
  const other = yong === dayEl ? (inPresent ? inEl : null) : dayEl;
  return { kind: inPresent ? "종강" : "전왕", yong, other };
}

function pickYongshin(
  input: AnalysisInput,
  verdict: "신강" | "신약",
  weights: Record<Group, number>,
  counts: Record<Group, number>,
  positions: Position[],
): Yongshin {
  const dayEl = stemEl(input.pillars.day.stem);
  const mb = input.pillars.month.branch;
  const tier: Record<El, Tier> = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };

  // 0단계 전왕·종강: 한쪽으로 크게 쏠리면 그 흐름을 따른다(식상으로 설기해 흘려보냄)
  const special = detectSpecial(positions, dayEl);
  if (special) {
    const sikEl = groupElement(dayEl, "식상");
    tier[special.yong] = 2;
    if (special.other) tier[special.other] = 1;
    tier[sikEl] = 1;
    tier[groupElement(dayEl, "재성")] = -1;
    tier[groupElement(dayEl, "관성")] = -2;
    return {
      element: special.yong,
      stage: "종강",
      group: null,
      tier,
      hee: EL_ORDER.filter((e) => tier[e] === 1),
      gi: [groupElement(dayEl, "관성")],
      note: `${special.kind}: 일간 오행과 그를 낳는 오행이 한쪽으로 크게 쏠리고 극하는 기운의 뿌리가 없음 → 그 흐름(${special.yong})을 따름`,
    };
  }

  // 1단계 조후 필요도 J (여름은 식히고 겨울은 데운다 — 궁통보감의 기본 원리). 강 구간이면 조후가 용신, 중 구간이면 억부 위에 조후 용신을 희신으로 더한다
  const johu = johuOf(positions, mb);
  const seasonWord = johu.season === "여름" ? "물로 식힘" : "불로 데움";
  const johuNote = `${johu.season} 달(${mb}) · 조후 필요도 ${johu.J.toFixed(2)}(${johu.band}) · ${seasonWord}`;
  if (johu.band === "강" && johu.yong) {
    const base = yongshinByEokbu(dayEl, verdict, weights, counts);
    const merged = mergeJohu(base.tier, johu) as Record<El, Tier>;
    return finalizeTier({ element: johu.yong, stage: "조후", group: null, tier: merged, note: johuNote }, weights, counts, dayEl);
  }

  // 2단계 억부 (기존 PRD 7-3 분기 규칙과 같은 순서, 강약만 새 기준)
  const eokbu = yongshinByEokbu(dayEl, verdict, weights, counts);
  if (johu.band === "중" && johu.yong) {
    const merged = mergeJohu(eokbu.tier, johu) as Record<El, Tier>;
    return finalizeTier({ element: eokbu.element, stage: "억부", group: eokbu.group, tier: merged, note: `${eokbu.note} / ${johuNote} (억부 용신 유지, 조후 용신을 희신으로)` }, weights, counts, dayEl);
  }
  return finalizeTier(eokbu, weights, counts, dayEl);
}

type YongBase = { element: El; stage: "억부" | "조후" | "종강"; group: Group | null; tier: Record<El, Tier>; note: string };

/** 억부 용신과 등급표(조후 없이) */
function yongshinByEokbu(dayEl: El, verdict: "신강" | "신약", weights: Record<Group, number>, counts: Record<Group, number>): YongBase {
  const tier: Record<El, Tier> = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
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
    // 지나친 쪽에 따라: 인성 과다 → 재성(재극인), 비겁 과다 → 식상 또는 관성(군겁쟁재라 재성은 쓰지 않는다)
    if (weights.인성 > weights.비겁) {
      yong = "재성";
      note = `신강 · 도움 기운 과다(가중 ${weights.인성.toFixed(1)} > 내 편 ${weights.비겁.toFixed(1)}) → 돈 기운으로 눌러 줌`;
    } else if (weights.관성 < weights.식상) {
      yong = "관성";
      note = `신강 · 내 편 기운 과다 · 책임 기운(${weights.관성.toFixed(1)})이 재주(${weights.식상.toFixed(1)})보다 약함 → 책임 기운으로 다스림`;
    } else {
      yong = "식상";
      note = `신강 · 내 편 기운 과다 · 재주(${weights.식상.toFixed(1)}) ≤ 책임(${weights.관성.toFixed(1)}) → 재주 기운으로 풀어 줌`;
    }
    const chain: Record<string, Group> = { 식상: "재성", 재성: "식상", 관성: "재성" };
    groupTier[yong] = 2;
    groupTier[chain[yong]] = 1;
    groupTier.인성 = -2;
    groupTier.비겁 = -2;
  }
  for (const g of GROUPS) tier[groupElement(dayEl, g)] = groupTier[g];
  return { element: groupElement(dayEl, yong), stage: "억부", group: yong, tier, note };
}

/** 넘치는 기운은 희신이 될 수 없다: 구조 판정에서 '과다'인 십성의 오행은 희신(+1)이면 한신(0)으로 낮춘다(용신·기신은 그대로) */
export function overGroups(weights: Record<Group, number>, counts: Record<Group, number>): Group[] {
  return GROUPS.filter((g) => counts[g] >= 3 || (g === "인성" && weights.인성 >= 3.5));
}

function finalizeTier(b: YongBase, weights: Record<Group, number>, counts: Record<Group, number>, dayEl: El): Yongshin {
  const tier = { ...b.tier } as Record<El, Tier>;
  for (const g of overGroups(weights, counts)) {
    const e = groupElement(dayEl, g);
    if (tier[e] === 1) tier[e] = 0;
  }
  const hee = EL_ORDER.filter((e) => tier[e] === 1);
  const gi = EL_ORDER.filter((e) => tier[e] === -2);
  return { element: b.element, stage: b.stage, group: b.group, tier, hee, gi, note: b.note };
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
  const yongshin = pickYongshin(input, verdict, weights, counts, positions);
  const total = help + drain;
  const hasRoot = positions.some((p) => p.type === "branch" && p.hidden.some((h) => h.role !== "여기" && (h.group === "비겁" || h.group === "인성")));
  const special = yongshin.stage === "종강" ? (weights.인성 >= 1 ? "종강" : "전왕") : undefined;
  return {
    verdict,
    deukryeong,
    deukji,
    deukse,
    points,
    balance,
    weights,
    counts,
    neutralish: points === 2,
    borderline: points === 2 || Math.abs(balance) < 0.8,
    jonggyeokCandidate: !special && total > 0 && help / total < 0.12 && !hasRoot,
    ...(special ? { special: special as "전왕" | "종강" } : {}),
    yongshin,
  };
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
