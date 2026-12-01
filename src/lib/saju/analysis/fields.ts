/**
 * 분야별 운 점수 — 해마다(리포트 2년 + 이후 3년), 달마다(신년 12개월) 같은 함수로 매긴다. AI 호출 0회.
 * 분야: 돈·일·인연·결혼·자녀·건강·사람. 점수는 0~10(기준 4~5, 높을수록 좋음. 건강은 높을수록 탈이 적다).
 * 가중치와 명리 근거는 docs/PLAN-rewrite.md 9절.
 */
import type { LuckContext } from "./luck";
import type { LuckEffect, Position, Rel } from "./types";
import { groupOfGod, type Group } from "./tables";

export type FieldId = "money" | "work" | "bond" | "marriage" | "child" | "health" | "people";
export const FIELD_IDS: readonly FieldId[] = ["money", "work", "bond", "marriage", "child", "health", "people"];
/** 고객에게 말할 때 쓰는 분야 이름(미혼·선택 안 함 기준). 기혼의 인연·결혼 이름은 fieldLabel 참고 */
export const FIELD_LABEL: Record<FieldId, string> = {
  money: "돈",
  work: "일",
  bond: "인연",
  marriage: "결혼",
  child: "자녀",
  health: "건강",
  people: "사람",
};

export function fieldLabel(f: FieldId, married: boolean): string {
  if (!married) return FIELD_LABEL[f];
  if (f === "bond") return "부부 애정";
  if (f === "marriage") return "가정";
  return FIELD_LABEL[f];
}

export type FieldScore = {
  score: number;
  /** "변동" · "갈등 주의" · "감당력" · "식상생재" 같은 표시(코드용, 본문에는 쉬운 말로 푼다) */
  flags: string[];
};
export type FieldScores = Record<FieldId, FieldScore>;

/** 점수 가중치 — 근거는 PLAN-rewrite 9-1 */
export const FIELD_W = {
  base: { money: 3.5, work: 4, bond: 4, marriage: 4, child: 4.5, health: 7, people: 4 },
  tier: { money: 0.4, work: 0.4, bond: 0.3, marriage: 0.2, child: 0.3, health: 0.4, people: 0.3 },
  /** 재성 1칸(천간 2·지지 1 몫) */
  moneyStar: 1.3,
  moneyFlow: 1.5,
  moneyBear: 1.5,
  moneyNoBear: -1,
  moneyClash: -1,
  workStar: 1.0,
  workMonthHap: 1.5,
  workMonthClash: -1.5,
  workMover: 1,
  spouseStar: 1.2,
  spouseHapDayStem: 2,
  spouseHapOther: 1,
  dayBranchHap: 1.5,
  dochwa: 1,
  dayClash: -1.5,
  marriageFromBond: 0.7,
  marriageDayHap: 1,
  marriageNoClash: 1,
  childStar: 1.5,
  childHourHap: 1.5,
  childHourClash: -1,
  healthDayClash: -2.5,
  healthSamhyeong: -2.5,
  healthHyeong: -1,
  healthJahyeong: -0.5,
  healthOtherClash: -1,
  healthGisin: -2,
  healthGood: 1,
  peopleStar: 1.2,
  peopleGuiin: 2,
  peopleHap: 1.5,
  peopleClash: -0.8,
} as const;

const HAP_KINDS = new Set(["육합", "삼합", "반합", "천간합"]);
const clamp = (n: number): number => Math.round(Math.max(0, Math.min(10, n)) * 10) / 10;

/** 점수 계산에 쓰는 원국 정보(엔진 안에서 한 번 만든다) */
export type FieldCtx = {
  gender: "M" | "F";
  weak: boolean;
  married: boolean;
  positions: Position[];
  /** 배우자 별 묶음: 여성 관성, 남성 재성 */
  spouseGroup: Group;
  /** 자녀 별 묶음: 여성 식상, 남성 관성 */
  childGroup: Group;
  hasGroup: (g: Group) => boolean;
};

export function makeFieldCtx(ctx: LuckContext): FieldCtx {
  const g = ctx.input.gender;
  const positions = ctx.positions;
  const present = new Set<Group>();
  for (const p of positions) if (p.group) present.add(p.group);
  return {
    gender: g,
    weak: ctx.strength.verdict === "신약",
    married: ctx.input.married === true,
    positions,
    spouseGroup: g === "F" ? "관성" : "재성",
    childGroup: g === "F" ? "식상" : "관성",
    hasGroup: (x) => present.has(x),
  };
}

const slotOf = (r: Rel): string[] => r.items.map((i) => i.slot);
const touches = (r: Rel, slots: string[]): boolean => slotOf(r).some((s) => slots.includes(s));

export function fieldScoresOf(fc: FieldCtx, e: LuckEffect): FieldScores {
  const sg = groupOfGod(e.stemGod);
  const bg = groupOfGod(e.branchGod);
  /** 그 묶음의 몫: 천간 2 + 지지 1 (0~3) */
  const w = (g: Group): number => (sg === g ? 2 : 0) + (bg === g ? 1 : 0);
  const tierSum = e.stemTier + e.branchTier;
  const rels = e.relations;
  const has = (kind: string, slots: string[]) => rels.some((r) => r.kind === kind && touches(r, slots));
  const clashSlot = (slots: string[]) => rels.some((r) => r.kind === "육충" && touches(r, slots));
  const hapSlot = (slots: string[]) => rels.some((r) => HAP_KINDS.has(r.kind) && touches(r, slots));
  const dayClash = clashSlot(["dayBranch"]);
  const dayBranchHap = rels.some((r) => ["육합", "삼합", "반합"].includes(r.kind) && touches(r, ["dayBranch"]));
  const dayStemHap = has("천간합", ["dayStem"]);
  const samhyeong = rels.some((r) => r.kind === "삼형");
  const hyeong = rels.some((r) => r.kind === "형(일부)" || r.kind === "상형");
  const jahyeong = rels.some((r) => r.kind === "자형");
  const sin = (name: string) => e.sinsal.some((s) => s.name === name);
  const W = FIELD_W;
  const flags: Record<FieldId, string[]> = { money: [], work: [], bond: [], marriage: [], child: [], health: [], people: [] };

  // ---- 돈
  let money = W.base.money + W.moneyStar * w("재성") + W.tier.money * tierSum;
  const flow = (w("식상") > 0 && fc.hasGroup("재성")) || (w("재성") > 0 && fc.hasGroup("식상"));
  if (flow) {
    money += W.moneyFlow;
    flags.money.push("식상생재");
  }
  if (fc.weak && w("재성") > 0) {
    if (w("비겁") + w("인성") > 0) {
      money += W.moneyBear;
      flags.money.push("감당력");
    } else {
      money += W.moneyNoBear;
      flags.money.push("감당 부담");
    }
  }
  const moneySlots = fc.positions.filter((p) => p.group === "재성").map((p) => p.slot);
  if (moneySlots.length && clashSlot(moneySlots)) {
    money += W.moneyClash;
    flags.money.push("변동");
  }

  // ---- 일
  let work = W.base.work + W.workStar * Math.min(3, w("관성") + w("인성")) + W.tier.work * tierSum;
  if (rels.some((r) => ["육합", "삼합", "반합"].includes(r.kind) && touches(r, ["monthBranch"]))) work += W.workMonthHap;
  if (clashSlot(["monthBranch"])) {
    work += W.workMonthClash;
    flags.work.push("변동");
  }
  if (sin("역마")) work += W.workMover;

  // ---- 인연 (여성 정관·남성 정재가 최우선, 일간과 합하는 글자가 가장 크다)
  const primary = fc.gender === "F" ? "정관" : "정재";
  const secondary = fc.gender === "F" ? "편관" : "편재";
  const starPts = (god: string, full: number): number => (god === primary ? full : god === secondary ? full * 0.6 : 0);
  const spouseStar = starPts(e.stemGod, 2) + starPts(e.branchGod, 1);
  let bond = W.base.bond + W.spouseStar * spouseStar + W.tier.bond * tierSum;
  if (dayStemHap) bond += e.stemGod === primary ? W.spouseHapDayStem : W.spouseHapOther;
  if (dayBranchHap) bond += W.dayBranchHap;
  if (sin("도화")) bond += W.dochwa;
  if (dayClash) {
    bond += W.dayClash;
    flags.bond.push(fc.married ? "갈등 주의" : "변동");
  }

  // ---- 결혼
  const spouseSlots = fc.positions.filter((p) => p.group === fc.spouseGroup).map((p) => p.slot);
  const spouseClash = spouseSlots.length > 0 && clashSlot(spouseSlots);
  let marriage = W.base.marriage + W.marriageFromBond * (bond - W.base.bond) + W.tier.marriage * tierSum;
  if (dayBranchHap) marriage += W.marriageDayHap;
  if (!spouseClash) marriage += W.marriageNoClash;
  else flags.marriage.push("변동");
  if (dayClash) {
    marriage += W.dayClash;
    flags.marriage.push(fc.married ? "갈등 주의" : "변동");
  }

  // ---- 자녀
  let child = W.base.child + W.childStar * Math.min(2, w(fc.childGroup)) * 0.75 + W.tier.child * tierSum;
  if (hapSlot(["hourStem", "hourBranch"])) child += W.childHourHap;
  if (clashSlot(["hourBranch"])) {
    child += W.childHourClash;
    flags.child.push("변동");
  }

  // ---- 건강(높을수록 탈이 적다)
  let health = W.base.health + (tierSum >= 2 ? W.healthGood : 0);
  if (dayClash) {
    health += W.healthDayClash;
    flags.health.push("충");
  }
  if (samhyeong) {
    health += W.healthSamhyeong;
    flags.health.push("삼형");
  } else if (hyeong) {
    health += W.healthHyeong;
    flags.health.push("형");
  } else if (jahyeong) health += W.healthJahyeong;
  if (!dayClash && clashSlot(["yearBranch", "monthBranch", "hourBranch"])) health += W.healthOtherClash;
  if (tierSum <= -2) {
    health += W.healthGisin;
    flags.health.push("기신 과다");
  }

  // ---- 사람
  let people = W.base.people + W.peopleStar * w("비겁") + W.tier.people * tierSum;
  if (sin("천을귀인")) people += W.peopleGuiin;
  if (hapSlot(["yearStem", "yearBranch", "monthStem", "monthBranch"])) people += W.peopleHap;
  if (clashSlot(["yearBranch", "monthBranch"])) {
    people += W.peopleClash;
    flags.people.push("변동");
  }

  return {
    money: { score: clamp(money), flags: flags.money },
    work: { score: clamp(work), flags: flags.work },
    bond: { score: clamp(bond), flags: flags.bond },
    marriage: { score: clamp(marriage), flags: flags.marriage },
    child: { score: clamp(child), flags: flags.child },
    health: { score: clamp(health), flags: flags.health },
    people: { score: clamp(people), flags: flags.people },
  };
}

/* ---------------------------------------------------------------- 해마다 판정 */

export type YearVerdict = "기회" | "주의" | "보통";
export type YearFieldRow = {
  year: number;
  scores: FieldScores;
  /** 대표 분야 1~2개(점수 높은 순) */
  top: FieldId[];
  verdict: YearVerdict;
  /** 주의 분야(점수가 낮거나 변동·갈등 표시가 붙은 분야) */
  cautionFields: FieldId[];
  raw: number;
  moving: boolean;
};

export const TOP_MIN = 6.5;
export const TOP_GAP = 1.5;

/** 대표 분야: 가장 높은 분야 + (6.5점 이상이고 1위와 1.5점 안이면) 둘째. 6.5 미만이면 1위 하나만. */
export function pickTopFields(scores: FieldScores, exclude: readonly FieldId[] = []): FieldId[] {
  const ranked = FIELD_IDS.filter((f) => !exclude.includes(f)).sort((a, b) => scores[b].score - scores[a].score || FIELD_IDS.indexOf(a) - FIELD_IDS.indexOf(b));
  const first = ranked[0];
  if (!first) return [];
  const out = [first];
  const second = ranked[1];
  if (second && scores[second].score >= TOP_MIN && scores[first].score - scores[second].score <= TOP_GAP) out.push(second);
  return out;
}

export function yearRow(fc: FieldCtx, e: LuckEffect, year: number): YearFieldRow {
  const scores = fieldScoresOf(fc, e);
  const top = pickTopFields(scores);
  const cautionFields = FIELD_IDS.filter((f) => scores[f].score <= 3.5 || scores[f].flags.some((x) => x === "갈등 주의" || x === "삼형" || x === "충"));
  const caution = e.raw <= 7 || e.moving || scores.health.score <= 3.5;
  const verdict: YearVerdict = caution ? "주의" : e.raw >= 10 || scores[top[0]].score >= 7.5 ? "기회" : "보통";
  return { year, scores, top, verdict, cautionFields, raw: e.raw, moving: e.moving };
}

/** 월운·세운 점수 가중치 요약(문서 출력용) */
export const FIELD_SUMMARY = FIELD_W;
