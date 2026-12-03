/**
 * 합·충·형·파·해 계산과 풀이. 원국 안의 관계와 운(대운·세운·월운)이 원국과 맺는 관계가 같은 함수를 쓴다.
 * - 어느 자리끼리인지(Item.src)를 항상 기록한다.
 * - 파·해는 계산만 하고 본문에는 쓰지 않는다(bodyUse=false).
 * - 관계마다 희기(이로움·해로움)를 판정한다: 용신 쪽 글자가 기신 쪽 글자를 누르면 나쁜 충이 아니다.
 * - 문장은 (관계 종류 × 두 자리의 궁위 × 두 글자의 십신 × 희기)로 조립해 근거마다 고유하게 만든다.
 */
import type { Evidence, Item, Judgement, Position, Rel, RelKind } from "./types";
import { withJosa } from "./josa";
import {
  CONTROLS,
  EL_EASY,
  PALACES,
  PALACE_SHORT,
  TEN_GOD_EASY,
  branchEl,
  groupOfGod,
  mainStemOf,
  stemEl,
  tenGodOf,
  type ChapterId,
  type El,
  type Group,
  type Palace,
  type TenGod,
} from "./tables";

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

/* ---------------------------------------------------------------- 희기 판정 */

export type RelCtx = {
  dayStem: string;
  /** 오행별 용신 등급(+2 용신 … −2 기신) */
  tier: Record<El, number>;
  /** 신강/신약 경계이거나 종격 후보면 true — 희기를 단정하지 않고 중립으로 둔다 */
  neutral?: boolean;
  /** 대운 글자를 부르는 말. 지금 지나는 대운이면 "지금 지나는 대운", 아니면 "그 대운" */
  daeunName?: string;
};

const itemEl = (it: Item): El => (it.type === "stem" ? stemEl(it.char) : branchEl(it.char));
const itemGod = (it: Item, dayStem: string): TenGod | null =>
  it.slot === "dayStem" ? null : tenGodOf(dayStem, it.type === "stem" ? it.char : mainStemOf(it.char));
const itemGroup = (it: Item, dayStem: string): Group | null => {
  const g = itemGod(it, dayStem);
  return g ? groupOfGod(g) : null;
};

/** 대표 형태(희신 쪽이 기신 쪽을 누를 때만 붙는 쉬운 풀이) */
const TAGS: Record<string, { name: string; plain: string }> = {
  "인성>식상": { name: "식상패인", plain: "말과 재주를 거칠게 쏟기보다 도움 기운이 눌러 다듬어 내놓게 하는 힘이야." },
  "관성>비겁": { name: "관제비겁", plain: "내 몫을 앞세우는 고집과 경쟁심을 책임 기운이 눌러 다스려 줘." },
  "식상>관성": { name: "식상제관", plain: "압박과 규칙을 재주로 풀어 넘기는 힘이야." },
  "재성>인성": { name: "재극인", plain: "머릿속에만 머물던 생각을 현실로 끌어내려 쓰게 하는 힘이야." },
  "비겁>재성": { name: "비겁제재", plain: "내 힘이 돈 기운을 눌러 감당하게 해 주는 힘이야." },
};

/** 충에서 상극으로 누르는 쪽과 눌리는 쪽(같은 오행끼리면 null) */
function attackerVictim(rel: Rel): [Item, Item] | null {
  const [a, b] = rel.items;
  const ea = itemEl(a);
  const eb = itemEl(b);
  if (CONTROLS[ea] === eb) return [a, b];
  if (CONTROLS[eb] === ea) return [b, a];
  return null;
}

export function judgeRel(rel: Rel, ctx: RelCtx): Judgement {
  if (ctx.neutral) return { verdict: "중립", good: [], bad: [] };
  const its = rel.items;
  const tiers = its.map((i) => ctx.tier[itemEl(i)]);
  const none: Judgement = { verdict: "중립", good: [], bad: [] };
  switch (rel.kind) {
    case "육충":
    case "천간충": {
      const [a, b] = its;
      const ea = itemEl(a);
      const eb = itemEl(b);
      let att: Item | null = null;
      let vic: Item | null = null;
      if (CONTROLS[ea] === eb) [att, vic] = [a, b];
      else if (CONTROLS[eb] === ea) [att, vic] = [b, a];
      if (!att || !vic) {
        // 같은 오행끼리 맞서는 충(辰戌·丑未)은 누르는 쪽이 없다
        const t = tiers[0];
        return t >= 1 ? { verdict: "해로움", good: [], bad: its.map((i) => i.slot) } : { ...none };
      }
      const ta = ctx.tier[itemEl(att)];
      const tv = ctx.tier[itemEl(vic)];
      if (ta > tv) {
        const ga = itemGroup(att, ctx.dayStem);
        const gv = itemGroup(vic, ctx.dayStem);
        const tag = ga && gv ? TAGS[`${ga}>${gv}`]?.name : undefined;
        return { verdict: "이로움", good: [att.slot], bad: [vic.slot], ...(tag ? { tag } : {}) };
      }
      if (ta < tv) return { verdict: "해로움", good: [vic.slot], bad: [att.slot] };
      return { ...none };
    }
    case "육합":
    case "천간합": {
      // 합거: 필요한 기운(용신·희신)이 합에 묶이면 제 힘을 못 쓰고, 부담 기운(기신)이 묶이면 오히려 잠잠해진다
      const yongBound = tiers.filter((t) => t === 2).length === 1 && !(tiers.every((t) => t >= 0) && tiers.some((t) => t > 0));
      const heeBound = !tiers.includes(2) && tiers.filter((t) => t === 1).length === 1 && tiers.some((t) => t < 0);
      const giBound = !tiers.some((t) => t > 0) && tiers.includes(-2) && tiers.some((t) => t >= -1);
      const bound: Judgement["bound"] = yongBound ? "용신" : heeBound ? "희신" : giBound ? "기신" : undefined;
      const flag = bound ? { bound } : {};
      if (tiers.every((t) => t >= 0) && tiers.some((t) => t > 0)) return { verdict: "이로움", good: its.map((i) => i.slot), bad: [] };
      if (tiers.every((t) => t <= 0) && tiers.some((t) => t < 0)) return { verdict: "해로움", good: [], bad: its.map((i) => i.slot), ...flag };
      if (tiers.some((t) => t > 0) && tiers.some((t) => t < 0)) {
        return { verdict: "복합", good: its.filter((_, k) => tiers[k] > 0).map((i) => i.slot), bad: its.filter((_, k) => tiers[k] < 0).map((i) => i.slot), ...flag };
      }
      return { ...none };
    }
    case "삼합":
    case "반합":
    case "방합": {
      const t = rel.element ? ctx.tier[rel.element] : 0;
      return t > 0 ? { verdict: "이로움", good: its.map((i) => i.slot), bad: [] } : t < 0 ? { verdict: "해로움", good: [], bad: its.map((i) => i.slot) } : { ...none };
    }
    default:
      // 형: 해로운 기운끼리 맞물릴 때만 중립(소모), 그 밖에는 마찰
      return tiers.every((t) => t < 0) ? { ...none } : { verdict: "해로움", good: [], bad: its.map((i) => i.slot) };
  }
}

export function annotateRels(rels: Rel[], ctx: RelCtx): Rel[] {
  return rels.map((r) => ({ ...r, judge: judgeRel(r, ctx) }));
}

/* ---------------------------------------------------------------- 쉬운 말 조립 */

const GM: Record<Group, string> = {
  재성: "현실 문제",
  인성: "기대",
  관성: "책임",
  식상: "재주",
  비겁: "내 몫",
};

const DOMAIN_ONE: Record<Palace, string> = {
  year: "집안과 어린 시절 쪽에서",
  month: "일터와 사회 쪽에서",
  day: "가까운 사이와 속마음 쪽에서",
  hour: "자녀와 말년 쪽에서",
};
const DOMAIN_PAIR: Record<string, string> = {
  "year+month": "집안과 일터 사이에서",
  "year+day": "어린 시절의 기억과 가까운 사이에서",
  "year+hour": "집안과 말년 사이에서",
  "month+day": "일과 가까운 관계 사이에서",
  "month+hour": "일과 자녀·말년 쪽에서",
  "day+hour": "가까운 사이와 자녀·말년 쪽에서",
};

function godLabel(it: Item, ctx: RelCtx): string {
  if (it.slot === "dayStem") return "나 자신";
  const g = itemGod(it, ctx.dayStem) as TenGod;
  if (it.src === "daeun") return `${ctx.daeunName ?? "그 대운"}의 '${TEN_GOD_EASY[g]}'`;
  if (it.src === "seun") return `그해의 '${TEN_GOD_EASY[g]}'`;
  if (it.src === "wolun") return `그 달의 '${TEN_GOD_EASY[g]}'`;
  return `${PALACE_SHORT[it.src as Palace]}${it.type === "stem" ? " 겉" : ""}의 '${TEN_GOD_EASY[g]}'`;
}

function gmOf(it: Item, ctx: RelCtx): string {
  const g = itemGroup(it, ctx.dayStem);
  return g ? GM[g] : "나 자신";
}

function domainOf(items: Item[]): string {
  const ps = [...new Set(items.filter((i) => isPalace(i.src)).map((i) => i.src as Palace))].sort((a, b) => PALACES.indexOf(a) - PALACES.indexOf(b));
  if (ps.length === 0) return "삶 전반에서";
  if (ps.length === 1) return items.length > 1 && items.every((i) => isPalace(i.src)) ? "같은 기둥 안에서" : DOMAIN_ONE[ps[0]];
  return DOMAIN_PAIR[`${ps[0]}+${ps[1]}`] ?? DOMAIN_ONE[ps[0]];
}

/** 운이 들어오는 관계는 원국 쪽(대상) 궁위를 영역으로 삼는다 */
function domainOfIncoming(items: Item[]): string {
  const target = items.find((i) => isPalace(i.src));
  return target ? DOMAIN_ONE[target.src as Palace] : "삶 전반에서";
}

const isLuckSrc = (s: string) => s === "daeun" || s === "seun" || s === "wolun";

/** 관계 하나를 두 문장(관계 + 영향)으로 */
export function relationPlain(r: Rel, ctx: RelCtx): string {
  const j = r.judge ?? judgeRel(r, ctx);
  const [a, b] = r.items;
  const A = godLabel(a, ctx);
  const B = godLabel(b, ctx);
  const names = r.items.map((i) => godLabel(i, ctx));
  const el = r.element ? EL_EASY[r.element] : "";
  const slotItem = (slot: string) => r.items.find((i) => i.slot === slot)!;
  const incoming = r.items.some((i) => isLuckSrc(i.src));
  const domain = incoming ? domainOfIncoming(r.items) : domainOf(r.items);
  const gA = gmOf(a, ctx);
  const gB = gmOf(b, ctx);
  const gmPair = gA === gB ? `${withJosa(gA, "이")} 두 갈래로` : `${withJosa(gA, "과")} ${withJosa(gB, "이")}`;

  let s1: string;
  let s2: string;
  switch (r.kind) {
    case "육충":
    case "천간충": {
      const directional = j.good.length > 0 && j.bad.length > 0;
      const core = r.items.some((i) => i.slot === "dayStem" || i.slot === "dayBranch");
      const av = attackerVictim(r);
      let extra = "";
      if (av) {
        const ga = itemGroup(av[0], ctx.dayStem);
        const gv = itemGroup(av[1], ctx.dayStem);
        if (av[0].slot === "dayStem" && gv === "재성") extra = " 내가 직접 감당하느라 지치는 쪽이기도 해.";
        else if (ga === "비겁" && gv === "재성") extra = " 돈이 나가거나 나눠야 할 일도 따라와.";
      }
      const goodL = directional ? godLabel(slotItem(j.good[0]), ctx) : "";
      const badL = directional ? godLabel(slotItem(j.bad[0]), ctx) : "";
      if (core) {
        // 일간·일지가 걸린 충은 희기와 상관없이 '흔들림'이 먼저다. 희기는 방향만 정한다
        s1 = `${withJosa(A, "과")} ${withJosa(B, "이")} 정면으로 부딪혀 크게 흔들려.`;
        if (j.verdict === "이로움" && directional) s2 = `${domain} ${gmPair} 흔들린 끝에 ${withJosa(goodL, "이")} ${withJosa(badL, "을")} 눌러 정리되는 쪽이야.`;
        else if (j.verdict === "해로움" && directional) s2 = `${domain} ${gmPair} 흔들리고 부담이 남는 쪽이야. ${withJosa(badL, "이")} ${withJosa(goodL, "을")} 흔들어 놓아.`;
        else s2 = `${domain} ${gmPair} 밀고 당기며 크게 흔들려.`;
      } else if (j.verdict === "이로움" && directional) {
        s1 = `${withJosa(goodL, "이")} ${withJosa(badL, "을")} 눌러 줘.`;
        s2 = `${domain} ${gmPair} 부딪히며 정리되는 쪽이야.`;
      } else if (j.verdict === "해로움" && directional) {
        s1 = `${withJosa(badL, "이")} ${withJosa(goodL, "을")} 정면으로 흔들어 놓아.`;
        s2 = `${domain} ${gmPair} 부딪혀서, 바뀌고 흔들려.`;
      } else {
        s1 = `${withJosa(A, "과")} ${withJosa(B, "이")} 정면으로 맞서.`;
        s2 = `${domain} ${gmPair} 밀고 당기며 ${j.verdict === "해로움" ? "필요한 기운이 흔들려 부담이 돼" : "흔들려"}.`;
      }
      const tag = j.tag && directional && j.verdict === "이로움" && !incoming ? TAGS[`${itemGroup(slotItem(j.good[0]), ctx.dayStem)}>${itemGroup(slotItem(j.bad[0]), ctx.dayStem)}`] : undefined;
      return `${s1} ${s2}${extra}${tag ? ` ${tag.plain}` : ""}`;
    }
    case "삼형":
      s1 = `${names.join(", ")}이 서로 엉켜 마찰을 일으켜.`;
      s2 = `${domain} 일이 한꺼번에 겹치며 압박이 커지고, 몸과 마음을 돌볼 일이 생겨.`;
      break;
    case "형(일부)":
      s1 = `${withJosa(A, "과")} ${withJosa(B, "이")} 서로 맞물려 삐걱거려.`;
      s2 = `${domain} ${gmPair} 서로 얽혀 작은 마찰이 쌓여.`;
      break;
    case "상형":
      s1 = `${withJosa(A, "과")} ${withJosa(B, "이")} 서로 가시를 세워.`;
      s2 = `${domain} 무심한 말 한마디가 서운함으로 번져.`;
      break;
    case "자형":
      s1 = `${withJosa(A, "과")} ${withJosa(B, "이")} 같은 기운으로 겹쳐.`;
      s2 = `${domain} ${withJosa(gA, "을")} 스스로 몰아붙이거나 되풀이해.`;
      break;
    case "육합":
    case "천간합": {
      // 필요한 기운(용신)이 합으로 묶이고 짝은 용신이 아니면 합거: 제 힘을 못 쓴다
      if (j.bound === "용신" && !ctx.neutral) {
        const yb = r.items.filter((i) => ctx.tier[itemEl(i)] === 2);
        s1 = `${withJosa(A, "과")} ${withJosa(B, "이")} 서로 끌려 묶이는데, 나에게 꼭 필요한 기운인 ${withJosa(godLabel(yb[0], ctx), "이")} 묶여 힘을 제대로 못 써.`;
        s2 = `${domain} ${gmPair} 얽혀서 필요한 힘이 잠깐 가려져.`;
        break;
      }
      if (j.bound === "희신" && !ctx.neutral) {
        const hb = r.items.filter((i) => ctx.tier[itemEl(i)] === 1);
        s1 = `${withJosa(A, "과")} ${withJosa(B, "이")} 서로 끌려 묶이는데, 나를 거들어 주던 ${withJosa(godLabel(hb[0], ctx), "이")} 묶여 도움이 줄어.`;
        s2 = `${domain} ${gmPair} 얽혀서 거들던 힘이 약해져.`;
        break;
      }
      if (j.bound === "기신" && !ctx.neutral) {
        const gb = r.items.filter((i) => ctx.tier[itemEl(i)] === -2);
        s1 = `${withJosa(A, "과")} ${withJosa(B, "이")} 서로 끌려 묶이는데, 부담을 크게 주던 ${withJosa(godLabel(gb[0], ctx), "이")} 묶여 힘이 줄어.`;
        s2 = `${domain} ${gmPair} 얽혀서 부담이 한풀 꺾여.`;
        break;
      }
      if (j.verdict === "이로움") {
        s1 = `${withJosa(A, "과")} ${withJosa(B, "이")} 서로 끌려 묶여, 필요한 기운이 힘을 얻어.`;
        s2 = `${domain} ${gmPair} 서로 힘을 보태.`;
      } else if (j.verdict === "해로움") {
        s1 = `${withJosa(A, "과")} ${withJosa(B, "이")} 서로 끌려 묶이는데, 부담을 더하는 기운이 더 단단해져.`;
        s2 = `${domain} ${gmPair} 서로 발목을 잡아.`;
      } else {
        s1 = `${withJosa(A, "과")} ${withJosa(B, "이")} 서로 끌려 묶여.`;
        s2 = `${domain} ${gmPair} 얽혀 붙어 다녀.`;
      }
      break;
    }
    case "삼합":
      s1 = `${names.join(", ")}이 하나로 모여 ${el} 기운이 한쪽으로 크게 쏠려.`;
      s2 = `${domain} ${j.verdict === "이로움" ? "나에게 꼭 필요한 기운이 모여 쓰임이 생겨." : j.verdict === "해로움" ? "부담을 더하는 기운이라 쏠림이 짐이 돼." : "그 기운이 도드라져 보여."}`;
      break;
    case "반합":
      s1 = `${withJosa(A, "과")} ${withJosa(B, "이")} 절반쯤 모여 ${el} 기운을 살리려 해.`;
      s2 = `${domain} ${j.verdict === "이로움" ? "필요한 기운이라 도움이 돼." : j.verdict === "해로움" ? "부담을 더하는 기운이라 조심해야 해." : "그 기운이 살짝 도드라져."}`;
      break;
    case "방합":
      s1 = `${names.join(", ")}에 같은 계절 기운이 모여 ${el} 기운이 아주 세져.`;
      s2 = `${domain} ${j.verdict === "이로움" ? "나에게 꼭 필요한 기운이라 힘을 크게 받아." : j.verdict === "해로움" ? "부담을 더하는 기운이라 쏠림에 주의해야 해." : "그 기운이 강하게 도드라져."}`;
      break;
    default:
      return "";
  }
  return `${s1} ${s2}`;
}

/** 운 관계의 세기(월운 이유 상위 2개 선택용) — 점수 규칙의 감점·가점 크기와 같다 */
export function relationPower(r: Rel, incoming: Source2): number {
  const hit = r.items.find((i) => i.src !== incoming);
  const w = (p: string | undefined) => (p === "day" ? 1.5 : p === "month" ? 1.2 : p === "daeun" ? 1.0 : 0.8);
  switch (r.kind) {
    case "육충":
      return w(hit?.src);
    case "삼형":
      return 1.5;
    case "형(일부)":
    case "상형":
      return 0.7;
    case "천간충":
      return 0.6;
    case "자형":
      return 0.4;
    case "삼합":
      return 0.9;
    case "육합":
      return 0.6;
    case "반합":
      return 0.5;
    default:
      return 0.4;
  }
}

/* ---------------------------------------------------------------- 원국 관계 근거 */

const HARD = new Set<RelKind>(["육충", "삼형", "형(일부)", "상형", "자형", "천간충"]);

function baseStrength(r: Rel): 1 | 2 | 3 {
  let s: number;
  if (r.kind === "삼형" || r.kind === "삼합" || r.kind === "방합") s = 3;
  else {
    const brs = r.items.filter((i) => i.type === "branch");
    const dayOrMonth = brs.some((i) => i.src === "day" || i.src === "month");
    if (r.kind === "육충") s = dayOrMonth ? 3 : 2;
    else if (r.kind === "형(일부)" || r.kind === "상형" || r.kind === "육합" || r.kind === "천간충") s = dayOrMonth ? 2 : 1;
    else s = 1;
  }
  // 떨어진 자리끼리는 한 단계 낮춘다
  if (r.far) s -= 1;
  return Math.max(1, s) as 1 | 2 | 3;
}

function palacesOf(items: Item[]): Palace[] {
  return [...new Set(items.map((i) => i.src).filter(isPalace))].sort((a, b) => PALACES.indexOf(a) - PALACES.indexOf(b));
}

/** 같은 종류·같은 글자 쌍은 하나로 묶고(대표는 붙은 자리·일지·월지 우선), 합+형이 같은 두 자리에 겹치면 복합 근거로 묶는다 */
export function relationEvidence(rels: Rel[], ctx: RelCtx): Evidence[] {
  const body = rels.filter((r) => r.bodyUse);
  const out: Evidence[] = [];
  const used = new Set<Rel>();

  // 1) 같은 두 자리의 합 + 형(일부) → 복합
  const pairKey = (r: Rel) => r.items.map((i) => i.slot).sort().join("+");
  for (const hap of body.filter((r) => r.kind === "육합")) {
    const hyeong = body.find((r) => r.kind === "형(일부)" && pairKey(r) === pairKey(hap));
    if (!hyeong) continue;
    used.add(hap);
    used.add(hyeong);
    const [a, b] = hap.items;
    const A = godLabel(a, ctx);
    const B = godLabel(b, ctx);
    const involvesDay = hap.items.some((i) => i.slot === "dayBranch");
    const gA = gmOf(a, ctx);
    const gB = gmOf(b, ctx);
    const gmPair = gA === gB ? `${withJosa(gA, "이")} 두 갈래로` : `${withJosa(gA, "과")} ${withJosa(gB, "이")}`;
    const plain = `${withJosa(A, "과")} ${withJosa(B, "이")} 서로 끌려 묶였다가도 맞물려 삐걱거려. ${domainOf(hap.items)} ${gmPair} 끌림과 마찰을 함께 겪어.${involvesDay ? " 그래서 배우자 자리에는 끌림과 마찰이 함께 있어." : ""}`;
    out.push({
      key: `rel:합형:${pairKey(hap)}`,
      kind: "relation",
      where: palacesOf(hap.items),
      plain,
      chapters: involvesDay ? ["marriage"] : ["people"],
      ...(involvesDay ? { assist: ["love", "health"] as ChapterId[] } : {}),
      strength: baseStrength(hap) >= 2 || !hap.far ? 3 : 2,
      keywords: ["끌림", "마찰"],
      chars: hap.chars,
    });
  }

  // 2) 나머지는 종류+글자별로 묶는다
  const groups = new Map<string, Rel[]>();
  for (const r of body) {
    if (used.has(r)) continue;
    const k = `${r.kind}:${[...r.chars].sort().join("")}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  for (const list of groups.values()) {
    // 대표: 붙은 자리 → 일지·월지 포함 → 먼저 나온 것
    const rep = [...list].sort((x, y) => Number(!!x.far) - Number(!!y.far) || scoreInvolve(y) - scoreInvolve(x))[0];
    const j = rep.judge ?? judgeRel(rep, ctx);
    const involvesDay = rep.items.some((i) => i.slot === "dayBranch" || i.slot === "dayStem");
    let chapters: ChapterId[];
    if (HARD.has(rep.kind)) {
      if (j.verdict === "이로움") chapters = ["myeongsik"];
      else if (rep.kind === "천간충") chapters = ["people"];
      else chapters = involvesDay ? ["marriage", "health"] : ["health"];
    } else if (rep.kind === "삼합" || rep.kind === "방합") chapters = ["myeongsik"];
    else chapters = involvesDay ? ["love"] : ["people"];
    out.push({
      key: `rel:${rep.kind}:${[...rep.chars].sort().join("")}:${pairKey(rep)}`,
      kind: "relation",
      where: palacesOf(list.flatMap((r) => r.items)),
      plain: relationPlain({ ...rep, judge: j }, ctx),
      chapters,
      strength: baseStrength(rep),
      keywords: HARD.has(rep.kind) ? ["부딪", "흔들", "엉켜", "마찰", "삐걱", "눌러"] : ["끌려", "묶여", "모여", "끌어"],
      chars: rep.chars,
    });
  }
  return out;
}

function scoreInvolve(r: Rel): number {
  return r.items.reduce((s, i) => s + (i.src === "day" ? 2 : i.src === "month" ? 1 : 0), 0);
}
