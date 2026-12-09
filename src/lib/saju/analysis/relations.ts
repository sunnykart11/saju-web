/**
 * 합·충·형·파·해 계산. 원국 안의 관계와 운(대운·세운·월운)이 원국과 맺는 관계가 같은 함수를 쓴다.
 * 어느 자리끼리인지(Item.src)를 항상 기록한다. 해석 문장은 만들지 않는다(AI가 쓴다).
 */
import type { Item, Position, Rel, RelKind } from "./types";
import { PALACES, type El, type Palace } from "./tables";

const STEM_HAP: [string, string, El][] = [
  ["甲", "己", "토"],
  ["乙", "庚", "금"],
  ["丙", "辛", "수"],
  ["丁", "壬", "목"],
  ["戊", "癸", "화"],
];
const STEM_CHUNG: [string, string][] = [
  ["甲", "庚"],
  ["乙", "辛"],
  ["丙", "壬"],
  ["丁", "癸"],
];
const YUKHAP: [string, string, El][] = [
  ["子", "丑", "토"],
  ["寅", "亥", "목"],
  ["卯", "戌", "화"],
  ["辰", "酉", "금"],
  ["巳", "申", "수"],
  ["午", "未", "화"],
];
const CHUNG: [string, string][] = [
  ["子", "午"],
  ["丑", "未"],
  ["寅", "申"],
  ["卯", "酉"],
  ["辰", "戌"],
  ["巳", "亥"],
];
const PA: [string, string][] = [
  ["子", "酉"],
  ["丑", "辰"],
  ["寅", "亥"],
  ["卯", "午"],
  ["巳", "申"],
  ["未", "戌"],
];
const HAE: [string, string][] = [
  ["子", "未"],
  ["丑", "午"],
  ["寅", "巳"],
  ["卯", "辰"],
  ["申", "亥"],
  ["酉", "戌"],
];
/** [생지, 왕지, 묘지] */
const SAMHAP: { set: [string, string, string]; el: El }[] = [
  { set: ["申", "子", "辰"], el: "수" },
  { set: ["亥", "卯", "未"], el: "목" },
  { set: ["寅", "午", "戌"], el: "화" },
  { set: ["巳", "酉", "丑"], el: "금" },
];
const BANGHAP: { set: [string, string, string]; el: El }[] = [
  { set: ["寅", "卯", "辰"], el: "목" },
  { set: ["巳", "午", "未"], el: "화" },
  { set: ["申", "酉", "戌"], el: "금" },
  { set: ["亥", "子", "丑"], el: "수" },
];
const SAMHYEONG: [string, string, string][] = [
  ["寅", "巳", "申"],
  ["丑", "戌", "未"],
];
const JAHYEONG = new Set(["辰", "午", "酉", "亥"]);

const has2 = (list: readonly (readonly [string, string])[] | readonly (readonly [string, string, El])[], a: string, b: string) =>
  list.some((p) => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a));

/** 지지 두 글자 사이의 관계 이름들(일진 고르기용). 반합은 삼합 중 왕지(가운데 글자)가 낀 두 글자 */
export function branchPairKinds(a: string, b: string): Set<"육합" | "반합" | "충" | "형" | "파" | "해"> {
  const out = new Set<"육합" | "반합" | "충" | "형" | "파" | "해">();
  if (has2(YUKHAP, a, b)) out.add("육합");
  if (a !== b && SAMHAP.some(({ set }) => set.includes(a) && set.includes(b) && (a === set[1] || b === set[1]))) out.add("반합");
  if (has2(CHUNG, a, b)) out.add("충");
  if ((a !== b && SAMHYEONG.some((t) => t.includes(a) && t.includes(b))) || (a === b && JAHYEONG.has(a)) || (a === "子" && b === "卯") || (a === "卯" && b === "子")) out.add("형");
  if (has2(PA, a, b)) out.add("파");
  if (has2(HAE, a, b)) out.add("해");
  return out;
}

/** 천간 두 글자가 충인가(甲庚·乙辛·丙壬·丁癸) */
export function stemsClash(a: string, b: string): boolean {
  return has2(STEM_CHUNG, a, b);
}

const relSig = (r: Rel): string => `${r.kind}:${r.items.map((i) => i.slot).sort().join("+")}`;

/** 같은 글자가 여러 자리에 있으면 모든 조합을 만든다(운이 들어오는 자리를 놓치지 않기 위해) */
function combos(lists: Item[][]): Item[][] {
  return lists.reduce<Item[][]>((acc, l) => acc.flatMap((a) => l.map((x) => [...a, x])), [[]]);
}

const isPalace = (s: string): s is Palace => s === "year" || s === "month" || s === "day" || s === "hour";

/** 원국 안 두 자리가 떨어져 있는가(년-일, 월-시, 년-시). 붙은 자리·같은 기둥은 false */
function isFar(items: Item[]): boolean {
  const idx = items.filter((i) => isPalace(i.src)).map((i) => PALACES.indexOf(i.src as Palace));
  if (idx.length !== items.length || items.length !== 2) return false;
  return Math.abs(idx[0] - idx[1]) >= 2;
}

/** items 안의 모든 관계 */
export function findRelations(items: Item[]): Rel[] {
  const out: Rel[] = [];
  const push = (kind: RelKind, its: Item[], extra: Partial<Rel> = {}) =>
    out.push({ kind, chars: its.map((i) => i.char), items: its, complete: false, bodyUse: true, far: isFar(its), ...extra });

  const stems = items.filter((i) => i.type === "stem");
  const brs = items.filter((i) => i.type === "branch");

  for (let i = 0; i < stems.length; i++) {
    for (let j = i + 1; j < stems.length; j++) {
      const a = stems[i];
      const b = stems[j];
      const hap = STEM_HAP.find((p) => (p[0] === a.char && p[1] === b.char) || (p[0] === b.char && p[1] === a.char));
      if (hap) push("천간합", [a, b], { element: hap[2], complete: true });
      if (has2(STEM_CHUNG, a.char, b.char)) push("천간충", [a, b], { complete: true });
    }
  }

  for (let i = 0; i < brs.length; i++) {
    for (let j = i + 1; j < brs.length; j++) {
      const a = brs[i];
      const b = brs[j];
      const hap = YUKHAP.find((p) => (p[0] === a.char && p[1] === b.char) || (p[0] === b.char && p[1] === a.char));
      if (hap) push("육합", [a, b], { element: hap[2], complete: true });
      if (has2(CHUNG, a.char, b.char)) push("육충", [a, b], { complete: true });
      if (has2(PA, a.char, b.char)) push("파", [a, b], { complete: true, bodyUse: false });
      if (has2(HAE, a.char, b.char)) push("해", [a, b], { complete: true, bodyUse: false });
      if ((a.char === "子" && b.char === "卯") || (a.char === "卯" && b.char === "子")) push("상형", [a, b], { complete: true });
      if (a.char === b.char && JAHYEONG.has(a.char)) push("자형", [a, b], { complete: true });
    }
  }

  const by = (c: string) => brs.filter((i) => i.char === c);

  for (const s of SAMHAP) {
    const [a, b, c] = s.set.map(by);
    if (a.length && b.length && c.length) {
      for (const t of combos([a, b, c])) push("삼합", t, { element: s.el, complete: true });
    } else {
      if (a.length && b.length) for (const t of combos([a, b])) push("반합", t, { element: s.el });
      if (b.length && c.length) for (const t of combos([b, c])) push("반합", t, { element: s.el });
    }
  }
  for (const s of BANGHAP) {
    const [a, b, c] = s.set.map(by);
    if (a.length && b.length && c.length) for (const t of combos([a, b, c])) push("방합", t, { element: s.el, complete: true });
  }
  for (const set of SAMHYEONG) {
    const [a, b, c] = set.map(by);
    if (a.length && b.length && c.length) {
      for (const t of combos([a, b, c])) push("삼형", t, { complete: true });
    } else {
      const lists = [a, b, c].filter((l) => l.length);
      for (let i = 0; i < lists.length; i++)
        for (let j = i + 1; j < lists.length; j++) for (const t of combos([lists[i], lists[j]])) push("형(일부)", t);
    }
  }
  return out;
}

type Source2 = "daeun" | "seun" | "wolun";

/** base(원국 + 이미 들어와 있는 운)에 incoming(새로 들어오는 운)이 더해져 새로 생기는 관계만 */
export function relationsFromIncoming(base: Item[], incoming: Item[]): Rel[] {
  const baseSigs = new Set(findRelations(base).map(relSig));
  const incSlots = new Set(incoming.map((i) => i.slot));
  return findRelations([...base, ...incoming]).filter((r) => !baseSigs.has(relSig(r)) && r.items.some((i) => incSlots.has(i.slot)));
}

export function baseItems(positions: Position[]): Item[] {
  return positions.map((p) => ({ slot: p.slot, src: p.palace, char: p.char, type: p.type }));
}

export function incomingItems(src: Source2, stem: string, branch: string): Item[] {
  return [
    { slot: `${src}Stem`, src, char: stem, type: "stem" },
    { slot: `${src}Branch`, src, char: branch, type: "branch" },
  ];
}
