/**
 * 합·충·형·파·해 계산. 원국 안의 관계와 운(대운·세운·월운)이 원국과 맺는 관계가 같은 함수를 쓴다.
 * 어느 자리끼리인지(Item.src)를 항상 기록한다. 파·해는 계산만 하고 본문에는 쓰지 않는다(bodyUse=false).
 */
import type { Evidence, Item, Position, Rel, RelKind } from "./types";
import { EL_EASY, PALACE_SHORT, SOURCE_SHORT, type ChapterId, type El, type Palace } from "./tables";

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

export const relSig = (r: Rel): string => `${r.kind}:${r.items.map((i) => i.slot).sort().join("+")}`;

/** items 안의 모든 관계. 앞쪽 item이 같은 글자의 우선 대표가 된다(원국을 먼저 넣을 것) */
export function findRelations(items: Item[]): Rel[] {
  const out: Rel[] = [];
  const push = (kind: RelKind, its: Item[], extra: Partial<Rel> = {}) =>
    out.push({ kind, chars: its.map((i) => i.char), items: its, complete: false, bodyUse: true, ...extra });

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

  const pick = (c: string) => brs.find((i) => i.char === c);

  for (const s of SAMHAP) {
    const [a, b, c] = s.set.map(pick);
    if (a && b && c) push("삼합", [a, b, c], { element: s.el, complete: true });
    else {
      if (a && b) push("반합", [a, b], { element: s.el, complete: false });
      if (b && c) push("반합", [b, c], { element: s.el, complete: false });
    }
  }
  for (const s of BANGHAP) {
    const [a, b, c] = s.set.map(pick);
    if (a && b && c) push("방합", [a, b, c], { element: s.el, complete: true });
  }
  for (const set of SAMHYEONG) {
    const [a, b, c] = set.map(pick);
    if (a && b && c) push("삼형", [a, b, c], { complete: true });
    else {
      const found = [a, b, c].filter((x): x is Item => Boolean(x));
      for (let i = 0; i < found.length; i++)
        for (let j = i + 1; j < found.length; j++) push("형(일부)", [found[i], found[j]], { complete: false });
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

/* ---------------------------------------------------------------- 쉬운 말 */

function phrase(it: Item): string {
  if (it.src === "daeun" || it.src === "seun" || it.src === "wolun") return `${SOURCE_SHORT[it.src]}의 기운`;
  if (it.slot === "dayStem") return "나 자신";
  const base = PALACE_SHORT[it.src as Palace];
  return it.type === "stem" ? `${base}의 겉모습` : base;
}

const josa = (w: string, a: string, b: string): string => {
  const c = w.charCodeAt(w.length - 1);
  const has = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
  return w + (has ? a : b);
};

export function relationPlain(r: Rel): string {
  const names = r.items.map(phrase);
  const [A, B] = names;
  const pair = `${josa(A, "과", "와")} ${josa(B, "이", "가")}`;
  const el = r.element ? EL_EASY[r.element] : "";
  switch (r.kind) {
    case "육충":
      return `${pair} 정면으로 부딪혀. 이 두 자리가 걸린 일은 한 번씩 크게 흔들리고 바뀌기 쉬워.`;
    case "천간충":
      return `${pair} 서로 부딪혀서, 생각과 태도가 엇갈리기 쉬워.`;
    case "삼형":
      return `${names.join(", ")} 세 자리가 서로 엉켜 마찰을 일으켜. 일이 한꺼번에 겹치며 압박이 커지고, 몸과 마음을 돌볼 일이 생기기 쉬워.`;
    case "형(일부)":
      return `${pair} 서로 맞물려 삐걱거려. 작은 마찰이 쌓이기 쉬워.`;
    case "상형":
      return `${pair} 서로 가시를 세워. 무심한 말 한마디가 서운함으로 번지기 쉬워.`;
    case "자형":
      return `${josa(A, "과", "와")} ${B}에 같은 기운이 겹쳐서, 스스로를 몰아붙이거나 같은 일을 되풀이하기 쉬워.`;
    case "육합":
      return `${pair} 서로 끌어당겨 한 몸처럼 묶여. 이 두 자리가 걸린 일이 서로 붙어 다니고 쉽게 이어져.`;
    case "천간합":
      return `${pair} 서로 끌려서 하나로 묶이려 해. 겉으로 보이는 태도가 서로에게 쉽게 물들어.`;
    case "삼합":
      return `${names.join(", ")} 세 자리가 하나로 모여 ${el} 기운이 한쪽으로 크게 쏠려.`;
    case "반합":
      return `${pair} 절반쯤 모여 ${el} 기운을 살리려 해.`;
    case "방합":
      return `${names.join(", ")} 세 자리에 같은 계절 기운이 모여 ${el} 기운이 아주 세져.`;
    default:
      return "";
  }
}

const KIND_STRENGTH = (r: Rel): 1 | 2 | 3 => {
  if (r.kind === "삼형" || r.kind === "삼합" || r.kind === "방합") return 3;
  const brs = r.items.filter((i) => i.type === "branch");
  const dayOrMonth = brs.some((i) => i.src === "day" || i.src === "month");
  if (r.kind === "육충") return dayOrMonth ? 3 : 2;
  if (r.kind === "형(일부)" || r.kind === "상형" || r.kind === "육합" || r.kind === "천간충") return dayOrMonth ? 2 : 1;
  return 1;
};

/** 원국 안 관계의 근거 항목 */
export function relationEvidence(rels: Rel[]): Evidence[] {
  const out: Evidence[] = [];
  for (const r of rels) {
    if (!r.bodyUse) continue;
    const where = [...new Set(r.items.map((i) => i.src))] as Palace[];
    const involvesDay = r.items.some((i) => i.slot === "dayBranch" || i.slot === "dayStem");
    const hard = r.kind === "육충" || r.kind === "삼형" || r.kind === "형(일부)" || r.kind === "상형" || r.kind === "자형" || r.kind === "천간충";
    let chapters: ChapterId[];
    if (hard) chapters = involvesDay && r.kind !== "천간충" ? ["marriage", "health"] : r.kind === "천간충" ? ["people"] : ["health"];
    else if (r.kind === "삼합" || r.kind === "방합") chapters = ["myeongsik"];
    else chapters = involvesDay ? ["love"] : ["people"];
    out.push({
      key: `rel:${relSig(r)}`,
      kind: "relation",
      where,
      plain: relationPlain(r),
      chapters,
      strength: KIND_STRENGTH(r),
      keywords: hard ? ["부딪", "흔들", "엉켜", "마찰", "삐걱"] : ["끌어당", "묶여", "모여", "끌려"],
      chars: r.chars,
    });
  }
  return out;
}
