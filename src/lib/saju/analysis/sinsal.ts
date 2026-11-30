/**
 * 신살 계산. 기준을 항상 기록한다.
 * - 도화·역마·화개: 일지 기준과 년지 기준을 모두 계산(삼합 그룹의 생지/왕지/묘지 규칙)
 * - 천을귀인·문창귀인·양인: 일간 기준
 * - 괴강: 일주 기준
 * 백호·공망은 본문 금지라 계산하지 않는다.
 */
import type { Evidence, Position, SinsalHit, SinsalName } from "./types";
import { PALACE_SHORT, type Palace } from "./tables";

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
/** 양간만 */
const YANGIN: Record<string, string> = { 甲: "卯", 丙: "午", 戊: "午", 庚: "酉", 壬: "子" };
const GOEGANG = new Set(["庚辰", "庚戌", "壬辰", "戊戌"]);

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
  return out;
}

const EASY: Record<SinsalName, string> = {
  도화: "사람의 눈길을 끄는 매력(도화)",
  역마: "움직이고 옮겨 다니는 기운(역마)",
  화개: "혼자 깊이 파고드는 예술·정신 기운(화개)",
  천을귀인: "어려울 때 도와주는 사람(천을귀인)",
  문창귀인: "글·공부·시험에 유리한 기운(문창귀인)",
  양인: "날이 선 채 밀어붙이는 기운(양인)",
  괴강: "극단까지 가는 강한 기질(괴강)",
};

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
  const yi = YANGIN[dayStem];
  if (yi) add("양인", "일간", yi, branches.filter((p) => p.char === yi).map((p) => p.palace), true);
  const dayPillar = `${dayStem}${dayBr.char}`;
  if (GOEGANG.has(dayPillar)) add("괴강", "일주", dayPillar, ["day"], true);
  return hits;
}

export function sinsalEvidence(hits: SinsalHit[]): Evidence[] {
  // 이름별로 묶어 하나의 근거로
  const names = [...new Set(hits.map((h) => h.name))];
  return names.map((name) => {
    const hs = hits.filter((h) => h.name === name);
    const where = [...new Set(hs.flatMap((h) => h.where))];
    const bases = [...new Set(hs.map((h) => h.basis))];
    const both = bases.includes("일지") && bases.includes("년지");
    const placeText = where.map((w) => PALACE_SHORT[w]).join("과 ");
    let plain: string;
    let chapters: Evidence["chapters"];
    switch (name) {
      case "도화":
        plain = `${placeText}에 ${EASY[name]}이 있어. 처음 보는 사람도 한 번 더 돌아보게 만드는 쪽이야.`;
        chapters = ["love"];
        break;
      case "역마":
        plain = `${placeText}에 ${EASY[name]}이 있어. 한자리에 오래 머물면 답답하고, 이동·변화가 삶에 자주 끼어들어.`;
        chapters = ["career"];
        break;
      case "화개":
        plain = `${placeText}에 ${EASY[name]}이 있어. 혼자 있는 시간이 필요하고, 한 가지에 깊이 빠지는 면이 있어.`;
        chapters = ["myeongsik"];
        break;
      case "천을귀인":
        plain = `${placeText}에 ${EASY[name]}이 있어. 막힐 때 의외의 사람이 길을 열어 주는 편이야.`;
        chapters = ["people"];
        break;
      case "문창귀인":
        plain = `${placeText}에 ${EASY[name]}이 있어. 글·말·공부로 인정받는 길이 열려 있어.`;
        chapters = ["career"];
        break;
      case "양인":
        plain = `${placeText}에 ${EASY[name]}이 있어. 마음먹으면 끝까지 밀어붙이는 힘이 있어서, 부드럽게 쓰면 추진력이 돼.`;
        chapters = ["myeongsik"];
        break;
      default:
        plain = `일주에 ${EASY[name]}이 있어. 평범하게 묻히기보다 한쪽으로 크게 가는 기질이야.`;
        chapters = ["myeongsik"];
    }
    return {
      key: `sinsal:${name}`,
      kind: "sinsal" as const,
      where,
      plain,
      chapters,
      strength: (both ? 3 : hs.length > 1 ? 2 : 1) as 1 | 2 | 3,
      keywords: [name],
      chars: hs.map((h) => h.target),
    };
  });
}
