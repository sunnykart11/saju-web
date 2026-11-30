/**
 * 운의 작용(1-7), 월운 점수(1-8), 과거 연도 스캔(1-9).
 * 들어오는 천간·지지 하나마다 ① 십신 ② 원국 각 자리·현재 대운과의 합충형 ③ 용신/기신 여부 ④ 영향받는 궁위를 계산한다.
 */
import type {
  AnalysisInput,
  Evidence,
  Item,
  LuckEffect,
  PastYearLabel,
  PastYearScore,
  Position,
  Rel,
  StrengthResult,
} from "./types";
import { baseItems, incomingItems, relationPlain, relationsFromIncoming } from "./relations";
import { luckSinsalOf } from "./sinsal";
import {
  EL_EASY,
  PALACE_SHORT,
  branchEl,
  mainStemOf,
  stemEl,
  tenGodOf,
  yearGanzhi,
  type ChapterId,
  type El,
  type Palace,
  type TenGod,
} from "./tables";

export type LuckContext = {
  input: AnalysisInput;
  positions: Position[];
  strength: StrengthResult;
  base: Item[];
  dayStem: string;
  dayBranch: string;
  yearBranch: string;
};

export function makeContext(input: AnalysisInput, positions: Position[], strength: StrengthResult): LuckContext {
  return {
    input,
    positions,
    strength,
    base: baseItems(positions),
    dayStem: input.pillars.day.stem,
    dayBranch: input.pillars.day.branch,
    yearBranch: input.pillars.year.branch,
  };
}

/** 사길신(정관·정인·정재·식신)은 +, 사흉신(편관·상관·겁재·편인)은 − (자평 일반 분류) */
const INTRINSIC: Record<TenGod, number> = {
  정관: 1, 정인: 1, 정재: 1, 식신: 1,
  비견: 0, 편재: 0,
  편관: -1, 상관: -1, 겁재: -1, 편인: -1,
};

/** 월운 점수 가중치 — 명리 근거는 docs/PLAN-rewrite.md 4절 */
export const W = {
  base: 9,
  stemTier: 1.2,
  branchTier: 0.8,
  stemIntrinsic: 0.4,
  branchIntrinsic: 0.2,
  chung: { day: 1.5, month: 1.2, year: 0.8, hour: 0.8, daeun: 1.0 },
  samhyeong: 1.5,
  hyeong: 0.7,
  jahyeong: 0.4,
  stemChung: 0.6,
  hap: { 육합: 0.6, 삼합: 0.9, 반합: 0.5, 방합: 0.4, 천간합: 0.4 },
  hapCap: 1.2,
} as const;

function chungWeight(r: Rel, incoming: "daeun" | "seun" | "wolun"): number {
  // 들어오는 글자가 아닌 쪽(대상)의 자리
  const hit = r.items.find((i) => i.src !== incoming);
  if (!hit) return 0;
  return hit.src === "daeun" ? W.chung.daeun : W.chung[hit.src as Palace];
}

function scoreRaw(src: "daeun" | "seun" | "wolun", stemGod: TenGod, branchGod: TenGod, stemTier: number, branchTier: number, rels: Rel[]): number {
  let raw = W.base + W.stemTier * stemTier + W.branchTier * branchTier + W.stemIntrinsic * INTRINSIC[stemGod] + W.branchIntrinsic * INTRINSIC[branchGod];
  const chungs = rels.filter((r) => r.kind === "육충").map((r) => chungWeight(r, src)).sort((a, b) => b - a);
  chungs.forEach((w, i) => {
    raw -= i === 0 ? w : w / 2;
  });
  let hap = 0;
  for (const r of rels) {
    if (r.kind === "삼형") raw -= W.samhyeong;
    else if (r.kind === "형(일부)" || r.kind === "상형") raw -= W.hyeong;
    else if (r.kind === "자형") raw -= W.jahyeong;
    else if (r.kind === "천간충") raw -= W.stemChung;
    else if (r.kind in W.hap) hap += W.hap[r.kind as keyof typeof W.hap];
  }
  raw += Math.min(hap, W.hapCap);
  return Math.max(3, Math.min(15, Math.round(raw)));
}

function tierPhrase(el: El, tier: number, where: "겉" | "속"): string | null {
  const w = where === "겉" ? "겉으로" : "속으로";
  if (tier >= 2) return `나에게 가장 필요한 ${EL_EASY[el]} 기운이 ${w} 들어와서 힘이 붙어`;
  if (tier === 1) return `필요한 기운을 거드는 ${EL_EASY[el]} 기운이 ${w} 들어와서 도움이 돼`;
  if (tier === -1) return `부담이 되는 ${EL_EASY[el]} 기운이 ${w} 들어와서 힘이 빠져`;
  if (tier <= -2) return `균형을 깨기 쉬운 ${EL_EASY[el]} 기운이 ${w} 들어와서 부담이 커`;
  return null;
}

export function effectOf(
  ctx: LuckContext,
  src: "daeun" | "seun" | "wolun",
  id: string,
  stem: string,
  branch: string,
  withDaeun?: { stem: string; branch: string } | null,
): LuckEffect {
  const stemGod = tenGodOf(ctx.dayStem, stem);
  const branchGod = tenGodOf(ctx.dayStem, mainStemOf(branch));
  const tier = ctx.strength.yongshin.tier;
  const stemTier = tier[stemEl(stem)];
  const branchTier = tier[branchEl(branch)];
  let base = ctx.base;
  if (withDaeun) base = [...base, ...incomingItems("daeun", withDaeun.stem, withDaeun.branch)];
  const relations = relationsFromIncoming(base, incomingItems(src, stem, branch)).filter((r) => r.bodyUse);
  const palaces = [
    ...new Set(relations.flatMap((r) => r.items.map((i) => i.src)).filter((s): s is Palace => s === "year" || s === "month" || s === "day" || s === "hour")),
  ];
  const sinsal = luckSinsalOf(branch, ctx.dayStem, ctx.dayBranch, ctx.yearBranch);
  const raw = scoreRaw(src, stemGod, branchGod, stemTier, branchTier, relations);
  const reasons: string[] = [];
  const a = tierPhrase(stemEl(stem), stemTier, "겉");
  const b = tierPhrase(branchEl(branch), branchTier, "속");
  if (a) reasons.push(a);
  if (b) reasons.push(b);
  for (const r of relations) reasons.push(relationPlain(r));
  return { id, src, stem, branch, stemGod, branchGod, stemTier, branchTier, relations, palaces, sinsal, raw, reasons };
}

/** 대운 목록에서 해당 연도에 걸린 대운 */
export function daeunAtYear(input: AnalysisInput, year: number): { stem: string; branch: string; startYear: number; index: number } | null {
  const list = input.daewoon ?? [];
  let found: { stem: string; branch: string; startYear: number; index: number } | null = null;
  list.forEach((d, i) => {
    if (d.startYear <= year) found = { stem: d.stem, branch: d.branch, startYear: d.startYear, index: i };
  });
  return found;
}

/* ---------------------------------------------------------------- 과거 연도 스캔 */

const PAST_WINDOW = 15;
const MIN_SCORE = 4;
const MAX_PICK = 4;

const LABEL_ORDER: PastYearLabel[] = ["이동·생활", "일", "돈", "몸", "관계"];

const LABEL_CLAUSE: Record<PastYearLabel, string> = {
  "이동·생활": "생활 터전이 바뀌거나 자리를 옮기는 변화가 컸을 수 있어",
  일: "일·직장 환경이 크게 흔들리거나 바뀌는 변화가 있었을 수 있어",
  돈: "돈이 크게 들고 나는 변화가 있었을 수 있어",
  몸: "몸을 돌봐야 할 일이 생겼을 수 있어",
  관계: "가까운 사람과의 관계 모양이 달라지는 변화가 있었을 수 있어",
};

/** 한 해의 점수. 규칙표는 docs/PLAN-rewrite.md 5절 */
export function scoreYear(ctx: LuckContext, year: number): PastYearScore {
  const gz = yearGanzhi(year);
  const dae = daeunAtYear(ctx.input, year);
  const eff = effectOf(ctx, "seun", `seun:${year}`, gz.stem, gz.branch, dae);
  const signals: PastYearScore["signals"] = [];
  const lab: Record<PastYearLabel, number> = { "이동·생활": 0, 일: 0, 돈: 0, 몸: 0, 관계: 0 };
  let goodPoints = 0;
  const sig = (code: string, points: number, note: string) => {
    signals.push({ code, points, note });
  };
  const posOf = (slot: string) => ctx.positions.find((p) => p.slot === slot);

  // A. 지지 충 — 가장 큰 하나는 만점, 나머지는 절반(같은 글자가 여러 자리를 치는 경우)
  const chungs = eff.relations
    .filter((r) => r.kind === "육충")
    .map((r) => {
      const t = r.items.find((i) => i.src !== "seun")!;
      const w = t.src === "day" ? 4 : t.src === "month" ? 3 : t.src === "daeun" ? 2 : 2;
      return { r, t, w };
    })
    .sort((a, b) => b.w - a.w);
  chungs.forEach(({ t, w }, i) => {
    const pts = i === 0 ? w : Math.floor(w / 2);
    const place = t.src === "daeun" ? "대운" : PALACE_SHORT[t.src as Palace];
    sig(`충:${t.src}`, pts, `${place}와 충${i === 0 ? "" : "(같은 글자가 겹쳐 반감)"}`);
    if (i === 0) {
      if (t.src === "day") {
        lab["이동·생활"] += 2;
        lab.관계 += 2;
      } else if (t.src === "month") lab.일 += 3;
      else if (t.src === "year") lab.관계 += 2;
      else if (t.src === "hour") lab.관계 += 1;
      else if (t.src === "daeun") lab["이동·생활"] += 2;
      const pos = posOf(t.slot);
      if (pos?.group === "관성") {
        sig("관성자리충", 2, "책임 기운이 앉은 자리가 충");
        lab.일 += 2;
      } else if (pos?.group === "재성") {
        sig("재성자리충", 2, "돈 기운이 앉은 자리가 충");
        lab.돈 += 2;
      }
    }
  });

  // B. 형
  for (const r of eff.relations) {
    if (r.kind === "삼형") {
      const withDaeun = r.items.some((i) => i.src === "daeun");
      sig("삼형완성", withDaeun ? 3 : 4, withDaeun ? "삼형이 대운과 함께 완성" : "삼형 완성");
      lab.몸 += 3;
      lab.일 += 1;
    } else if (r.kind === "형(일부)" || r.kind === "상형") {
      sig("형일부", 2, "형이 걸림");
      lab.몸 += 1;
    } else if (r.kind === "자형") {
      sig("자형", 1, "같은 글자가 겹침(자형)");
      lab.몸 += 1;
    }
  }

  // C. 합 (기쁜 변화 쪽) — 최대 +2
  let hapPts = 0;
  for (const r of eff.relations) {
    if (["육합", "삼합", "반합", "방합", "천간합"].includes(r.kind) && hapPts < 2) {
      hapPts += 1;
      goodPoints += 1;
      sig(`합:${r.kind}`, 1, `${r.kind}`);
      if (r.items.some((i) => i.slot === "dayBranch")) lab.관계 += 1;
    }
  }

  // D. 신살 글자
  const dayHits = eff.sinsal.filter((s) => s.basis === "일지");
  for (const s of dayHits) {
    if (s.name === "역마") {
      sig("역마", 2, "일지 기준 역마 글자");
      lab["이동·생활"] += 2;
    } else if (s.name === "도화") {
      sig("도화", 2, "일지 기준 도화 글자");
      lab.관계 += 2;
    } else if (s.name === "화개") sig("화개", 1, "일지 기준 화개 글자");
  }
  for (const s of eff.sinsal.filter((x) => x.basis === "년지")) {
    if (dayHits.some((d) => d.name === s.name)) continue;
    if (s.name === "역마") {
      sig("역마(년지)", 1, "년지 기준 역마 글자");
      lab["이동·생활"] += 1;
    } else if (s.name === "도화") {
      sig("도화(년지)", 1, "년지 기준 도화 글자");
      lab.관계 += 1;
    }
  }

  // E. 천간충
  if (eff.relations.some((r) => r.kind === "천간충")) sig("천간충", 1, "세운 천간이 원국 천간과 충");

  // F. 대운 교체
  if (dae && dae.startYear === year) {
    sig("대운교체", 2, "대운이 바뀌는 해");
    lab["이동·생활"] += 1;
  }

  const score = signals.reduce((s, x) => s + x.points, 0);
  const labels = LABEL_ORDER.filter((l) => lab[l] > 0)
    .sort((a, b) => lab[b] - lab[a] || LABEL_ORDER.indexOf(a) - LABEL_ORDER.indexOf(b))
    .filter((l, i) => i === 0 || lab[l] >= 2)
    .slice(0, 2);
  return { year, stem: gz.stem, branch: gz.branch, score, signals, labels, good: goodPoints > 0 && score - goodPoints < MIN_SCORE };
}

export function scanPastYears(ctx: LuckContext): PastYearScore[] {
  const from = ctx.input.reviewYear - PAST_WINDOW;
  const to = ctx.input.reviewYear - 1;
  const floor = ctx.input.birthYear != null ? ctx.input.birthYear + 8 : -Infinity;
  const out: PastYearScore[] = [];
  for (let y = from; y <= to; y++) {
    if (y < floor) continue;
    out.push(scoreYear(ctx, y));
  }
  // 점수 내림차순, 동점이면 최근 해
  return out.sort((a, b) => b.score - a.score || b.year - a.year);
}

const LABEL_CHAPTER: Record<PastYearLabel, ChapterId> = {
  "이동·생활": "daewoon",
  일: "career",
  돈: "money",
  몸: "health",
  관계: "people",
};

export function pastYearEvidence(scan: PastYearScore[]): Evidence[] {
  const picked = scan.filter((s) => s.score >= MIN_SCORE).slice(0, MAX_PICK);
  return picked.map((s, i) => {
    const [l1, l2] = s.labels;
    const label = l1 ?? "이동·생활";
    let chapter = LABEL_CHAPTER[label];
    if (label === "관계" && s.signals.some((x) => x.code.startsWith("도화") || x.code.startsWith("합:") || x.code === "충:day")) chapter = "love";
    const text = `${s.year}년 무렵 ${LABEL_CLAUSE[label]}.${l2 ? ` 같은 시기에 ${LABEL_CLAUSE[l2]}.` : ""}`;
    const chapters: ChapterId[] = i === 0 ? ["intro", chapter] : [chapter];
    return {
      key: `past:${s.year}`,
      kind: "pastYear" as const,
      where: [],
      plain: text,
      chapters,
      strength: (s.score >= 8 ? 3 : s.score >= 6 ? 2 : 1) as 1 | 2 | 3,
      keywords: [`${s.year}년`],
    };
  });
}
