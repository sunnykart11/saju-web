/**
 * 운의 작용(1-7), 월운 점수(1-8), 과거 연도 스캔(1-9).
 * 들어오는 천간·지지 하나마다 ① 십신 ② 원국 각 자리·현재 대운과의 합충형(희기 포함) ③ 용신/기신 여부 ④ 영향받는 궁위를 계산한다.
 * 대운·세운·월운은 모두 같은 관계 판정(relationsFromIncoming)을 쓴다.
 *   - 월운은 원국 + 그 해의 대운만 상대한다(세운은 상대하지 않는다: 세운↔월운은 같은 해 안의 흐름이라 별도 축으로 두지 않았다).
 * 점수는 길흉(raw)과 변동 강도(volatility) 두 축이다.
 */
import type { AnalysisInput, Evidence, Item, LuckEffect, PastYearLabel, PastYearScore, Position, Rel, StrengthResult } from "./types";
import {
  annotateRels,
  baseItems,
  incomingItems,
  relationPlain,
  relationPower,
  relationsFromIncoming,
  type RelCtx,
} from "./relations";
import { withJosa } from "./josa";
import { luckSinsalOf } from "./sinsal";
import {
  EL_EASY,
  PALACE_SHORT,
  TEN_GOD_EASY,
  branchEl,
  groupOfGod,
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

export const relCtxOf = (ctx: LuckContext, daeunName?: string): RelCtx => ({
  dayStem: ctx.dayStem,
  tier: ctx.strength.yongshin.tier,
  neutral: ctx.strength.borderline || ctx.strength.jonggyeokCandidate,
  daeunName,
});

/** 사길신(정관·정인·정재·식신)은 +, 사흉신(편관·상관·겁재·편인)은 − (자평 일반 분류) */
const INTRINSIC: Record<TenGod, number> = {
  정관: 1, 정인: 1, 정재: 1, 식신: 1,
  비견: 0, 편재: 0,
  편관: -1, 상관: -1, 겁재: -1, 편인: -1,
};

/** 월운 점수 가중치 — 명리 근거는 docs/PLAN-rewrite.md 2-7 */
export const W = {
  base: 9,
  stemTier: 1.2,
  branchTier: 0.8,
  stemIntrinsic: 0.4,
  branchIntrinsic: 0.2,
  chung: { day: 1.5, month: 1.2, year: 0.8, hour: 0.8, daeun: 1.0 },
  /** 충의 희기 계수: 이로운 충은 감점 없음, 해로운 충은 전액, 중립·복합은 70% */
  chungFactor: { 이로움: 0, 해로움: 1, 중립: 0.7, 복합: 0.7 },
  samhyeong: 1.5,
  hyeong: 0.7,
  jahyeong: 0.4,
  stemChung: 0.6,
  hap: { 육합: 0.6, 삼합: 0.9, 반합: 0.5, 방합: 0.4, 천간합: 0.4 },
  hapCap: 1.2,
  /** 합거(필요한 기운이 합에 묶임) 감점. 용신 묶임 > 희신 묶임. 합 가점을 대신한다. 근거는 docs/PLAN-rewrite.md 20 */
  hapgeo: { 용신: 2.0, 희신: 1.0 },
  /** 기신이 합에 묶이면 부담이 한풀 꺾이는 가점(합 가점에 더한다) */
  hapgeoGi: 0.6,
} as const;

/** 변동 강도 가중치(길흉과 별개) */
export const VOL = {
  chung: { day: 3, month: 2, year: 1, hour: 1, daeun: 2 },
  samhyeong: 3,
  hyeong: 1,
  jahyeong: 0.5,
  /** 이 이상이면 "움직임 큰 달" */
  moving: 3,
} as const;

type Src = "daeun" | "seun" | "wolun";

function targetOf(r: Rel, incoming: Src): Item | undefined {
  return r.items.find((i) => i.src !== incoming);
}

function chungWeight(r: Rel, incoming: Src): number {
  const hit = targetOf(r, incoming);
  if (!hit) return 0;
  const base = hit.src === "daeun" ? W.chung.daeun : W.chung[hit.src as Palace];
  return base * W.chungFactor[r.judge?.verdict ?? "중립"];
}

function scoreRaw(src: Src, stemGod: TenGod, branchGod: TenGod, stemTier: number, branchTier: number, rels: Rel[]): number {
  let raw = W.base + W.stemTier * stemTier + W.branchTier * branchTier + W.stemIntrinsic * INTRINSIC[stemGod] + W.branchIntrinsic * INTRINSIC[branchGod];
  // 같은 글자가 여러 자리를 치면 가장 큰 것만 온전히(일불충이), 나머지는 절반
  const chungs = rels.filter((r) => r.kind === "육충").map((r) => chungWeight(r, src)).sort((a, b) => b - a);
  chungs.forEach((w, i) => {
    raw -= i === 0 ? w : w / 2;
  });
  let hap = 0;
  let stemChung = 0;
  const hyeongCount = rels.filter((x) => x.kind === "형(일부)" || x.kind === "상형").length;
  for (const r of rels) {
    if (r.kind === "삼형") raw -= W.samhyeong;
    else if (r.kind === "형(일부)" || r.kind === "상형") raw -= W.hyeong / (hyeongCount > 1 ? 2 : 1);
    else if (r.kind === "자형") raw -= W.jahyeong;
    else if (r.kind === "천간충") stemChung = Math.max(stemChung, W.stemChung * W.chungFactor[r.judge?.verdict ?? "중립"]);
    else if (r.kind in W.hap) {
      const b = (r.kind === "육합" || r.kind === "천간합") && !r.far ? r.judge?.bound : undefined;
      if (b === "용신" || b === "희신") raw -= W.hapgeo[b];
      else hap += W.hap[r.kind as keyof typeof W.hap] + (b === "기신" ? W.hapgeoGi : 0);
    }
  }
  raw -= stemChung;
  raw += Math.min(hap, W.hapCap);
  return Math.max(3, Math.min(15, Math.round(raw)));
}

function volatilityOf(src: Src, rels: Rel[]): number {
  const chungs = rels
    .filter((r) => r.kind === "육충")
    .map((r) => {
      const hit = targetOf(r, src);
      return hit ? (hit.src === "daeun" ? VOL.chung.daeun : VOL.chung[hit.src as Palace]) : 0;
    })
    .sort((a, b) => b - a);
  let v = chungs.reduce<number>((s, w, i) => s + (i === 0 ? w : w / 2), 0);
  if (rels.some((r) => r.kind === "삼형")) v += VOL.samhyeong;
  else if (rels.some((r) => r.kind === "형(일부)" || r.kind === "상형")) v += VOL.hyeong;
  else if (rels.some((r) => r.kind === "자형")) v += VOL.jahyeong;
  return v;
}

/**
 * 등급(용신 기준 -2~2)을 문장으로 바꾸는 표. 등급만 보면 나쁜 쪽은 무엇이든 "힘이 빠져"가 되는 오류가 있어서,
 * (등급 × 기운 종류 × 힘의 세기)로 정한다.
 * - 기운 종류: 받쳐 주는 쪽(인성·비겁) / 힘을 쓰는 쪽(식상·재성·관성)
 * - 힘이 센 사주(신강)에 받쳐 주는 기운이 더 들어와 나쁜 경우는 힘이 빠지는 게 아니라 "이미 넘치는 기운이 더 쌓여 무거워진다".
 * - 힘이 센 사주에 힘을 쓰는 기운이 들어와 좋은 경우는 "힘을 받는" 게 아니라 "넘치는 힘을 쓸 곳이 생긴다".
 * - 힘이 약한 사주(신약)는 받쳐 주는 기운이 좋으면 "힘을 받고", 힘을 쓰는 기운이 나쁘면 "부담이 되어 힘이 빠진다".
 * 각 문장은 [이어지는 꼴(~고), 끝나는 꼴(~어)]이다.
 */
export type EffectKind = "support" | "use";
export function effectKindOf(god: TenGod): EffectKind {
  const g = groupOfGod(god);
  return g === "인성" || g === "비겁" ? "support" : "use";
}
export function effectPhrase(tier: number, kind: EffectKind, strong: boolean): [string, string] {
  if (tier === 0) return ["큰 영향은 없고", "큰 영향은 없어"];
  const good = tier > 0;
  const big = Math.abs(tier) >= 2;
  if (strong) {
    if (kind === "support") {
      return good
        ? big
          ? ["받쳐 주는 기운이 힘을 실어 주고", "받쳐 주는 기운이 힘을 실어 줘"]
          : ["받쳐 주는 기운이 거들어 도움이 되고", "받쳐 주는 기운이 거들어 도움이 돼"]
        : big
          ? ["이미 넘치는 기운이 크게 쌓여 고집과 답답함이 한꺼번에 커지고", "이미 넘치는 기운이 크게 쌓여 고집과 답답함이 한꺼번에 커져"]
          : ["이미 넘치는 기운이 더 쌓여 무거워지고 고집과 답답함이 커지고", "이미 넘치는 기운이 더 쌓여 무거워지고 고집과 답답함이 커져"];
    }
    return good
      ? big
        ? ["넘치는 힘을 쓸 곳이 크게 생겨 기운이 시원하게 풀리고", "넘치는 힘을 쓸 곳이 크게 생겨 기운이 시원하게 풀려"]
        : ["넘치는 힘을 쓸 곳이 생겨 도움이 되고", "넘치는 힘을 쓸 곳이 생겨 도움이 돼"]
      : big
        ? ["힘을 지나치게 쏟게 되어 크게 지치고", "힘을 지나치게 쏟게 되어 크게 지쳐"]
        : ["힘을 쏟을 일이 겹쳐 부담이 되고", "힘을 쏟을 일이 겹쳐 부담이 돼"];
  }
  // 힘이 약한 사주
  if (kind === "support") {
    return good
      ? big
        ? ["나에게 꼭 필요한 받쳐 주는 기운이라 힘을 받고", "나에게 꼭 필요한 받쳐 주는 기운이라 힘을 받아"]
        : ["필요한 기운을 거들어 도움이 되고", "필요한 기운을 거들어 도움이 돼"]
      : big
        ? ["받쳐 주는 기운이 어긋나게 들어와 크게 부담이 되고", "받쳐 주는 기운이 어긋나게 들어와 크게 부담이 돼"]
        : ["받쳐 주는 기운이 어긋나게 들어와 부담이 되고", "받쳐 주는 기운이 어긋나게 들어와 부담이 돼"];
  }
  return good
    ? big
      ? ["나에게 필요한 쪽으로 힘을 쓰게 되어 일이 풀리고", "나에게 필요한 쪽으로 힘을 쓰게 되어 일이 풀려"]
      : ["힘을 쓸 일이 맞게 들어와 도움이 되고", "힘을 쓸 일이 맞게 들어와 도움이 돼"]
    : big
      ? ["힘을 쓰게 하는 부담을 크게 더해 지치고", "힘을 쓰게 하는 부담을 크게 더해 지쳐"]
      : ["힘을 쓰게 하는 기운이라 부담이 되어 힘이 빠지고", "힘을 쓰게 하는 기운이라 부담이 되어 힘이 빠져"];
}

export function tierSentence(stemGod: TenGod, branchGod: TenGod, stemEle: El, branchEle: El, st: number, bt: number, strong = false): string {
  const ef = (tier: number, god: TenGod): [string, string] => effectPhrase(tier, effectKindOf(god), strong);
  const a = `'${TEN_GOD_EASY[stemGod]}'`;
  const b = `'${TEN_GOD_EASY[branchGod]}'`;
  if (stemEle === branchEle && st === bt) {
    // 겉과 속이 같은 오행·같은 등급이면 한 번에 말한다
    return stemGod === branchGod
      ? `겉과 속 모두 ${withJosa(a, "로")} ${EL_EASY[stemEle]} 기운이 들어와 ${ef(st, stemGod)[1]}.`
      : `겉으로는 ${withJosa(a, "로")}, 속으로는 ${withJosa(b, "로")} 같은 ${EL_EASY[stemEle]} 기운이 들어와 ${ef(st, stemGod)[1]}.`;
  }
  return `겉으로는 ${withJosa(a, "로")} ${EL_EASY[stemEle]} 기운이 들어와 ${ef(st, stemGod)[0]}, 속으로는 ${withJosa(b, "로")} ${EL_EASY[branchEle]} 기운이 들어와 ${ef(bt, branchGod)[1]}.`;
}

export function effectOf(
  ctx: LuckContext,
  src: Src,
  id: string,
  stem: string,
  branch: string,
  withDaeun?: { stem: string; branch: string; index?: number } | null,
): LuckEffect {
  const stemGod = tenGodOf(ctx.dayStem, stem);
  const branchGod = tenGodOf(ctx.dayStem, mainStemOf(branch));
  const tier = ctx.strength.yongshin.tier;
  const stemTier = tier[stemEl(stem)];
  const branchTier = tier[branchEl(branch)];
  let base = ctx.base;
  if (withDaeun) base = [...base, ...incomingItems("daeun", withDaeun.stem, withDaeun.branch)];
  const current = withDaeun != null && withDaeun.index != null && withDaeun.index === (ctx.input.currentDaewoonIndex ?? -2);
  const rc = relCtxOf(ctx, current ? "지금 지나는 대운" : "그 대운");
  const relations = annotateRels(relationsFromIncoming(base, incomingItems(src, stem, branch)).filter((r) => r.bodyUse), rc);
  const palaces = [
    ...new Set(relations.flatMap((r) => r.items.map((i) => i.src)).filter((s): s is Palace => s === "year" || s === "month" || s === "day" || s === "hour")),
  ];
  const sinsal = luckSinsalOf(branch, ctx.dayStem, ctx.dayBranch, ctx.yearBranch);
  const raw = scoreRaw(src, stemGod, branchGod, stemTier, branchTier, relations);
  const volatility = volatilityOf(src, relations);

  // 이유 선택. 우선순위: ① 일간·일지가 걸린 관계 ② 용신이 합·충으로 묶이거나 깨짐 ③ 삼합·방합 완성 ④ 나머지 관계 ⑤ 겉/속 오행 줄.
  // 관계가 하나라도 있으면 오행 줄보다 관계 줄을 먼저 고른다. 세운은 최대 4개, 월운·대운은 2개.
  const maxReasons = src === "seun" ? 4 : 2;
  const cands: { cls: number; power: number; text: string }[] = [];
  const tierPower = Math.max(W.stemTier * Math.abs(stemTier), W.branchTier * Math.abs(branchTier));
  if (tierPower >= 0.8) cands.push({ cls: 5, power: tierPower, text: tierSentence(stemGod, branchGod, stemEl(stem), branchEl(branch), stemTier, branchTier, ctx.strength.verdict === "신강") });
  for (const r of relations) {
    const core = r.items.some((i) => i.slot === "dayStem" || i.slot === "dayBranch");
    const breaksYong = ["천간합", "육합", "육충", "천간충"].includes(r.kind) && r.items.some((i) => tier[i.type === "stem" ? stemEl(i.char) : branchEl(i.char)] === 2);
    const cls = core ? 1 : breaksYong ? 2 : r.kind === "삼합" || r.kind === "방합" ? 3 : 4;
    cands.push({ cls, power: relationPower(r, src), text: relationPlain(r, rc) });
  }
  const reasons = cands
    .sort((a, b) => a.cls - b.cls || b.power - a.power)
    .slice(0, maxReasons)
    .map((c) => c.text);
  return {
    id,
    src,
    stem,
    branch,
    stemGod,
    branchGod,
    stemTier,
    branchTier,
    relations,
    palaces,
    sinsal,
    raw,
    volatility,
    moving: volatility >= VOL.moving,
    reasons,
  };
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
/** 만 22세 미만이면 일·돈 라벨을 학업·집안 말로 바꾼다 */
const ADULT_AGE = 22;

const LABEL_ORDER: PastYearLabel[] = ["이동·생활", "일", "돈", "몸", "관계"];

/** 지난 해 회고는 사건을 단정하지 않고 "그런 일이 있었다면" 조건으로만 쓴다(2026-12-04). 몸·건강 과거 사건은 만들지 않는다. */
const CLAUSE_ADULT: Record<PastYearLabel, string> = {
  "이동·생활": "생활 터전이 바뀌거나 자리를 옮긴 일",
  일: "일·직장 환경이 크게 흔들리거나 바뀐 일",
  돈: "돈이 크게 들고 난 일",
  몸: "삶의 흐름이 한 번 바뀐 일",
  관계: "가까운 사람과의 관계 모양이 달라진 일",
};
const CLAUSE_YOUNG: Record<PastYearLabel, string> = {
  "이동·생활": "이사나 전학처럼 생활 터전이 바뀐 일",
  일: "학업이나 진로의 방향이 흔들리거나 바뀐 일",
  돈: "집안 형편이 크게 달라진 일",
  몸: "삶의 흐름이 한 번 바뀐 일",
  관계: "가족이나 친구 관계의 모양이 달라진 일",
};

export function pastClause(label: PastYearLabel, age: number | null): string {
  return (age != null && age < ADULT_AGE ? CLAUSE_YOUNG : CLAUSE_ADULT)[label];
}

/** 한 해의 점수. 규칙표는 docs/PLAN-rewrite.md 2-8 */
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

  // A. 지지 충 — 가장 큰 하나는 만점, 나머지는 절반(일불충이: 한 글자가 같은 글자 둘을 온전히 치지 못한다)
  const chungs = eff.relations
    .filter((r) => r.kind === "육충")
    .map((r) => {
      const t = r.items.find((i) => i.src !== "seun")!;
      const w = t.src === "day" ? 4 : t.src === "month" ? 3 : 2;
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

  // B. 형 — 가장 센 하나만
  const sam = eff.relations.find((r) => r.kind === "삼형");
  if (sam) {
    const withDaeun = sam.items.some((i) => i.src === "daeun");
    sig("삼형완성", withDaeun ? 3 : 4, withDaeun ? "삼형이 대운과 함께 완성" : "삼형 완성");
    lab.몸 += 3;
    lab.일 += 1;
  } else if (eff.relations.some((r) => r.kind === "형(일부)" || r.kind === "상형")) {
    sig("형일부", 2, "형이 걸림");
    lab.몸 += 1;
  } else if (eff.relations.some((r) => r.kind === "자형")) {
    sig("자형", 1, "같은 글자가 겹침(자형)");
    lab.몸 += 1;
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
  const maxSignal = signals.reduce((m, x) => Math.max(m, x.points), 0);
  const labels = LABEL_ORDER.filter((l) => lab[l] > 0)
    .sort((a, b) => lab[b] - lab[a] || LABEL_ORDER.indexOf(a) - LABEL_ORDER.indexOf(b))
    .filter((l, i) => i === 0 || lab[l] >= 2)
    .slice(0, 2);
  const age = ctx.input.birthYear != null ? year - ctx.input.birthYear : null;
  return { year, stem: gz.stem, branch: gz.branch, score, signals, labels, good: goodPoints > 0 && score - goodPoints < MIN_SCORE, age, maxSignal };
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
  // 점수 내림차순 → 가장 센 단일 신호 → 최근 해
  return out.sort((a, b) => b.score - a.score || b.maxSignal - a.maxSignal || b.year - a.year);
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
    const [l1, l2] = s.labels.filter((l) => l !== "몸");
    const label = l1 ?? "이동·생활";
    let chapter = LABEL_CHAPTER[label];
    if (label === "관계" && s.signals.some((x) => x.code.startsWith("도화") || x.code.startsWith("합:") || x.code === "충:day")) chapter = "love";
    const text = `${s.year}년 무렵 ${pastClause(label, s.age)}${l2 ? `이나 ${pastClause(l2, s.age)}` : ""}이 있었다면, 그건 그해 흐름이 그런 해였기 때문이야.`;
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

/** 대운 한 칸의 핵심 문장: 용신 등급 문장 + 가장 센 관계 하나 */
export function daeunSentences(ctx: LuckContext, e: LuckEffect, current: boolean): string[] {
  const rc = relCtxOf(ctx, current ? "지금 지나는 대운" : "그 대운");
  const out = [tierSentence(e.stemGod, e.branchGod, stemEl(e.stem), branchEl(e.branch), e.stemTier, e.branchTier, ctx.strength.verdict === "신강")];
  const top = [...e.relations].sort((a, b) => relationPower(b, "daeun") - relationPower(a, "daeun"))[0];
  if (top) out.push(relationPlain(top, rc));
  return out;
}
