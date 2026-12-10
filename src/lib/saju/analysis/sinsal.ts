/**
 * 신살 계산. 기준을 항상 기록한다.
 * - 도화·역마·화개: 일지 기준과 년지 기준을 모두 계산(삼합 그룹의 생지/왕지/묘지 규칙)
 * - 천을귀인·문창귀인·양인·홍염: 일간 기준
 * - 괴강: 일주 기준
 * - 귀문관살: 일지 기준(일지와 子酉·丑午·寅未·卯申·辰亥·巳戌 짝인 다른 지지)
 */
import type { Position, SinsalHit, SinsalName } from "./types";
import type { Palace } from "./tables";

/** 삼합 그룹의 [생지→역마, 왕지→도화, 묘지→화개] */
const GROUPS: { members: string[]; yeokma: string; dohwa: string; hwagae: string }[] = [
  { members: ["寅", "午", "戌"], yeokma: "申", dohwa: "卯", hwagae: "戌" },
  { members: ["巳", "酉", "丑"], yeokma: "亥", dohwa: "午", hwagae: "丑" },
  { members: ["申", "子", "辰"], yeokma: "寅", dohwa: "酉", hwagae: "辰" },
  { members: ["亥", "卯", "未"], yeokma: "巳", dohwa: "子", hwagae: "未" },
];

const CHEONEUL: Record<string, string[]> = {
  甲: ["丑", "未"],
  戊: ["丑", "未"],
  庚: ["丑", "未"],
  乙: ["子", "申"],
  己: ["子", "申"],
  丙: ["亥", "酉"],
  丁: ["亥", "酉"],
  壬: ["巳", "卯"],
  癸: ["巳", "卯"],
  辛: ["午", "寅"],
};
const MUNCHANG: Record<string, string> = { 甲: "巳", 乙: "午", 丙: "申", 丁: "酉", 戊: "申", 己: "酉", 庚: "亥", 辛: "子", 壬: "寅", 癸: "卯" };
/** 홍염(일간 기준 지지 한 글자. 유파마다 몇 글자 다른데 이 표를 쓴다) */
const HONGYEOM: Record<string, string> = { 甲: "午", 乙: "午", 丙: "寅", 丁: "未", 戊: "辰", 己: "辰", 庚: "戌", 辛: "酉", 壬: "子", 癸: "申" };
/** 양간만 */
const YANGIN: Record<string, string> = { 甲: "卯", 丙: "午", 戊: "午", 庚: "酉", 壬: "子" };
const GOEGANG = new Set(["庚辰", "庚戌", "壬辰", "戊戌"]);
/** 귀문관살 짝(서로 짝이다) */
const GWIMUN_PAIRS: [string, string][] = [
  ["子", "酉"],
  ["丑", "午"],
  ["寅", "未"],
  ["卯", "申"],
  ["辰", "亥"],
  ["巳", "戌"],
];

/** 일지와 귀문관살 짝이 되는 지지 */
export function gwimunPartner(dayBranch: string): string | null {
  for (const [a, b] of GWIMUN_PAIRS) {
    if (a === dayBranch) return b;
    if (b === dayBranch) return a;
  }
  return null;
}

export function sinsalTargets(basisBranch: string): { 역마: string; 도화: string; 화개: string } | null {
  const g = GROUPS.find((x) => x.members.includes(basisBranch));
  return g ? { 역마: g.yeokma, 도화: g.dohwa, 화개: g.hwagae } : null;
}

/** 운의 지지가 일지·년지 기준으로 무슨 신살 글자인가 */
export function luckSinsalOf(
  branch: string,
  stemDay: string,
  dayBranch: string,
  yearBranch: string,
): { name: SinsalName; basis: SinsalHit["basis"]; target: string }[] {
  const out: { name: SinsalName; basis: SinsalHit["basis"]; target: string }[] = [];
  for (const [basis, b] of [["일지", dayBranch], ["년지", yearBranch]] as const) {
    const t = sinsalTargets(b);
    if (!t) continue;
    for (const name of ["역마", "도화", "화개"] as const) {
      if (t[name] === branch) out.push({ name, basis, target: branch });
    }
  }
  if (CHEONEUL[stemDay]?.includes(branch)) out.push({ name: "천을귀인", basis: "일간", target: branch });
  if (MUNCHANG[stemDay] === branch) out.push({ name: "문창귀인", basis: "일간", target: branch });
  if (YANGIN[stemDay] === branch) out.push({ name: "양인", basis: "일간", target: branch });
  if (HONGYEOM[stemDay] === branch) out.push({ name: "홍염", basis: "일간", target: branch });
  if (gwimunPartner(dayBranch) === branch) out.push({ name: "귀문관살", basis: "일지", target: branch });
  return out;
}

export function findSinsal(positions: Position[]): SinsalHit[] {
  const dayStem = positions.find((p) => p.slot === "dayStem")!.char;
  const branches = positions.filter((p) => p.type === "branch");
  const dayBr = branches.find((p) => p.palace === "day")!;
  const yearBr = branches.find((p) => p.palace === "year")!;
  const hits: SinsalHit[] = [];
  const add = (name: SinsalName, basis: SinsalHit["basis"], target: string, where: Palace[], conditional = false) => {
    if (where.length) hits.push({ name, basis, target, where, conditional });
  };

  for (const [basis, base] of [["일지", dayBr], ["년지", yearBr]] as const) {
    const t = sinsalTargets(base.char);
    if (!t) continue;
    for (const name of ["역마", "도화", "화개"] as const) {
      // 기준 지지 자신은 제외하고 나머지 자리에서 찾는다
      const where = branches.filter((p) => p !== base && p.char === t[name]).map((p) => p.palace);
      add(name, basis, t[name], where);
    }
  }
  const ce = CHEONEUL[dayStem] ?? [];
  for (const c of ce) add("천을귀인", "일간", c, branches.filter((p) => p.char === c).map((p) => p.palace));
  const mc = MUNCHANG[dayStem];
  add("문창귀인", "일간", mc, branches.filter((p) => p.char === mc).map((p) => p.palace));
  const hy = HONGYEOM[dayStem];
  add("홍염", "일간", hy, branches.filter((p) => p.char === hy).map((p) => p.palace));
  const yi = YANGIN[dayStem];
  if (yi) add("양인", "일간", yi, branches.filter((p) => p.char === yi).map((p) => p.palace), true);
  const dayPillar = `${dayStem}${dayBr.char}`;
  if (GOEGANG.has(dayPillar)) add("괴강", "일주", dayPillar, ["day"], true);
  const gm = gwimunPartner(dayBr.char);
  if (gm) add("귀문관살", "일지", gm, branches.filter((p) => p !== dayBr && p.char === gm).map((p) => p.palace));
  return hits;
}
