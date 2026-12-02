/**
 * 운(세운·월운)의 가장 센 엔진 신호를 생활 영역과 십신 뜻으로 직설 문장으로 바꾼다. AI 호출 0회.
 * 순서: ① 일간·일지가 걸린 관계 > ② 삼형·충 > ③ 용신이 합으로 묶임(합거) > ④ 나머지 관계 > ⑤ 들어오는 십신의 뜻.
 * 생활 영역: 년주→집안·윗사람, 월주→직장·일, 일지→가까운 관계·나 자신, 시주→계획·결과·후배.
 * 십신 뜻: 재성→돈, 관성→일·책임, 인성→도움·공부, 식상→말·표현·성과, 비겁→경쟁·나눔.
 * 문장에는 오행 이름·자리 이름·십신 이름·합충형 한자어·비유가 없다(열두 달 금지어 0건).
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import { branchEl, groupOfGod, stemEl, type Group, type Palace } from "../saju/analysis/tables";
import type { LuckEffect, Rel } from "../saju/analysis/types";
import type { ChartFacts } from "../saju/compute";
import { isPregnantQuestion } from "./question-intent";
import { classifyQuestion } from "./question-type";

export type Domain = "family" | "work" | "close" | "plan" | "money" | "study" | "expr" | "rival" | "multi";

export const DOMAIN_LABEL: Record<Domain, string> = {
  family: "집안·윗사람 쪽",
  work: "직장·일 쪽",
  close: "가까운 관계·나 자신 쪽",
  plan: "계획·결과·후배 쪽",
  money: "돈",
  study: "도움·공부",
  expr: "말·표현·성과",
  rival: "경쟁·나눔",
  multi: "맡은 일 전반",
};

const PALACE_DOMAIN: Record<Palace, Domain> = { year: "family", month: "work", day: "close", hour: "plan" };
const GROUP_DOMAIN: Record<Group, Domain> = { 재성: "money", 관성: "work", 인성: "study", 식상: "expr", 비겁: "rival" };

/**
 * 십신 × 좋음/나쁨 × 세기별 서술(주어+동사 완결). 자리(장소) 말은 허용 조합(PLACE_OK)에서만 앞에 붙인다.
 * 좋은 달에는 "문제"를 쓰지 않는다. 괄호 설명이 없다. 센 나쁜 신호(hard)는 조심할 달에만, 약한 신호(mild)는 쉬어 가는 달에 쓴다.
 */
export type Tone = "strong" | "normal" | "mild" | "hard";
export const PRED: Record<Group, { pos: { strong: string[]; normal: string[] }; neg: { hard: string[]; normal: string[]; mild: string[] } }> = {
  인성: {
    pos: { strong: ["윗사람의 도움이 눈에 띄게 따라와", "배울 거리와 든든한 도움이 뜻대로 열려"], normal: ["도움받을 곳이 차분히 자리 잡아", "배우고 의지할 데가 안정돼"] },
    neg: { hard: ["기대던 도움이 크게 흔들리고 달라져", "믿고 의지하던 도움이 갑자기 끊겨"], normal: ["기대던 도움을 두고 마찰과 부담이 쌓여", "믿고 의지하던 도움을 두고 신경 쓸 일이 쌓여"], mild: ["기대던 도움이 기대만큼 빨리 오지 않아", "도움이 조금 더디게 와"] },
  },
  관성: {
    pos: { strong: ["인정받을 자리가 눈에 띄게 열려", "맡은 일의 성과가 뜻대로 풀려"], normal: ["맡은 일이 차분히 자리 잡아", "책임이 무리 없이 정리돼"] },
    neg: { hard: ["떠안는 책임이 크게 불어나", "맡은 일의 요구가 갑자기 커져"], normal: ["떠안는 책임을 두고 마찰과 부담이 쌓여", "맡은 일의 요구를 두고 신경 쓸 일이 쌓여"], mild: ["맡은 일의 요구가 조금 무겁게 느껴져", "책임이 어깨에 살짝 얹혀"] },
  },
  식상: {
    pos: { strong: ["내 말과 결과물이 눈에 띄게 인정받아", "내놓은 솜씨가 뜻대로 빛나"], normal: ["내 말과 결과물이 차분히 자리 잡아", "내놓은 솜씨가 무리 없이 받아들여져"] },
    neg: { hard: ["내 말 한마디가 크게 오해를 불러", "내놓은 결과물에 대한 평가가 크게 흔들려"], normal: ["내 말을 두고 의견이 엇갈려", "내놓은 결과물을 두고 마찰과 부담이 쌓여"], mild: ["내놓은 결과물이 기대만큼 안 따라와", "내 말이 생각만큼 전해지지 않아"] },
  },
  재성: {
    pos: { strong: ["돈이 들어올 길이 환하게 열려", "수입을 넓힐 기회가 눈에 띄게 와"], normal: ["돈의 흐름이 차분히 자리 잡아", "수입과 지출이 안정돼"] },
    neg: { hard: ["돈의 흐름이 크게 흔들리고 달라져", "나가는 돈이 갑자기 늘어"], normal: ["나가는 돈을 두고 마찰과 부담이 쌓여", "돈의 흐름을 두고 신경 쓸 일이 쌓여"], mild: ["나가는 돈이 조금 늘어 신경 쓰여", "돈이 기대만큼 모이지 않아"] },
  },
  비겁: {
    pos: { strong: ["함께 가는 사람의 힘이 든든하게 받쳐 줘", "내 편의 응원이 큰 힘이 돼"], normal: ["함께 가는 사람들과 손발이 차분히 맞아", "내 편과의 사이가 무난하게 자리 잡아"] },
    neg: { hard: ["나눠야 할 돈이 크게 불어나", "함께 나눌 몫이 크게 부딪혀"], normal: ["나눠야 할 몫을 두고 마찰과 부담이 쌓여", "함께 나눌 몫을 두고 신경 쓸 일이 쌓여"], mild: ["나눠야 할 몫이 자꾸 마음에 걸려", "함께 나눌 몫이 조금 신경 쓰여"] },
  },
};
export const TAKE: Record<Group, string> = {
  인성: "기대던 도움이 끊긴 빈자리를 내가 직접 메우며 부딪혀",
  관성: "떠안는 책임을 내가 직접 짊어지고 부딪혀",
  식상: "내놓은 말과 결과물을 내가 직접 책임지며 부딪혀",
  재성: "돈 문제를 내가 직접 떠안고 부딪혀",
  비겁: "나눠야 할 몫을 내가 직접 감당하며 부딪혀",
};

/** 자리 말 × 십신 허용 조합(화이트리스트). 여기에 없는 조합은 자리 말을 빼고 서술만 쓴다. 검수표: docs/compare/month-combos.md */
export const PLACE_OK: Record<"family" | "work" | "close" | "plan" | "multi", { pos: Group[]; neg: Group[] }> = {
  work: { pos: ["인성", "관성", "식상", "재성", "비겁"], neg: ["인성", "관성", "식상", "재성", "비겁"] },
  family: { pos: ["인성", "재성", "비겁"], neg: ["인성", "재성", "비겁", "관성"] },
  close: { pos: ["인성", "식상", "비겁"], neg: ["인성", "식상", "비겁", "관성"] },
  plan: { pos: ["식상", "관성", "재성", "인성"], neg: ["식상", "관성", "재성", "인성", "비겁"] },
  multi: { pos: ["인성", "관성", "식상", "재성", "비겁"], neg: ["인성", "관성", "식상", "재성", "비겁"] },
};

/** 자리 이름 대신 쓰는 생활 말(문장 안에서 하나만). 년주=집안, 월주=직장, 일지=가까운 사이, 시주=진행 중인 일(기혼·자녀 질문이면 아이 쪽, 임신 중이면 앞으로의 계획) */
const PLACE: Record<"family" | "work" | "close" | "plan" | "multi", string[]> = {
  family: ["집안에서", "집안 어른과의 사이에서"],
  work: ["직장에서", "일터에서"],
  close: ["가까운 사이에서", "곁에 있는 사람과의 사이에서"],
  plan: ["진행 중인 일에서", "앞으로 이어질 일에서"],
  multi: ["하는 일 전반에서", "생활 전반에서"],
};
const PLACE_KIDS = ["아이 쪽에서", "가정에서"];
const PLACE_PLAN_PREGNANT = ["앞으로의 계획에서", "앞으로 준비할 일에서"];

export type PlaceCtx = { kids: boolean; pregnant?: boolean };
const pick = <T,>(arr: T[], seed: number): T => arr[((seed % arr.length) + arr.length) % arr.length];
/** 자리(영역) 생활 말. 시주(plan)는 임신 중이면 앞으로의 계획(아이·자녀 금지), 기혼·자녀 질문이면 아이 쪽 */
export function placeOfDomain(dom: Domain, ctx: PlaceCtx, seed: number): string {
  if (dom === "plan" && ctx.pregnant) return pick(PLACE_PLAN_PREGNANT, seed);
  if (dom === "plan" && ctx.kids) return pick(PLACE_KIDS, seed);
  if (dom === "family" || dom === "work" || dom === "close" || dom === "plan" || dom === "multi") return pick(PLACE[dom], seed);
  return "";
}
const seedOf = (s: string): number => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

/** 십신 뜻이 그대로 들어올 때의 문장(자리 말 없음) */
export const MEANING: Record<Group, string> = {
  재성: "돈이 오가는 일이 많아져",
  관성: "맡은 일이 늘어 어깨가 무거워져",
  인성: "도움받고 배울 일이 생겨",
  식상: "내 말과 결과물을 내놓을 일이 늘어",
  비겁: "경쟁하거나 나눌 일이 생겨",
};
export const MEANING_STRONG: Record<Group, string> = {
  재성: "돈이 들어올 길이 환하게 열려",
  관성: "맡은 일에서 인정받을 자리가 생겨",
  인성: "윗사람의 도움과 배울 거리가 따라와",
  식상: "내 말과 결과물이 눈에 띄게 인정받아",
  비겁: "함께 가는 사람의 힘을 받아",
};

/** 자리 말을 붙인 서술(허용 조합일 때만). 허용되지 않으면 서술만 쓴다 */
export function placed(dom: Domain, g: Group, pol: "pos" | "neg", pred: string, ctx: PlaceCtx, seed: number): string {
  if (dom !== "family" && dom !== "work" && dom !== "close" && dom !== "plan" && dom !== "multi") return pred;
  if (!PLACE_OK[dom][pol].includes(g)) return pred;
  return `${placeOfDomain(dom, ctx, seed)} ${pred}`;
}

export type Signal = {
  /** 1: 일간·일지 관계, 2: 삼형·충, 3: 합거, 4: 나머지 관계, 5: 십신 뜻 */
  cls: 1 | 2 | 3 | 4 | 5;
  /** 같은 단계 안의 세부 순서(작을수록 센 신호): 단계 + 삼형 < 충 + 궁위 순(일지·월지·년지·시지) */
  rank: number;
  domain: Domain;
  /** 주어 없는 서술(…기 쉬워) */
  clause: string;
  /** 같은 뜻의 다른 표현(두 달이 같은 신호일 때 문장이 겹치지 않게) */
  alts?: string[];
  /** 나쁜 쪽이면 neg, 좋은 쪽이면 pos */
  pol: "neg" | "pos";
  /** 마찰·충돌이 커서 "움직임 큰" 신호인가 */
  hard: boolean;
  /** 약한 세기 표현(쉬어 가는 달에 쓴다. 센 신호는 없다) */
  mild?: string[];
  /** 확실히 좋은 세기 표현(좋은 달에 쓴다) */
  strong?: string[];
};

const HAP = new Set(["육합", "삼합", "반합", "천간합", "방합"]);

function targetItems(r: Rel, src: string) {
  return r.items.filter((i) => i.src !== src);
}

function palaceOf(r: Rel, src: string): Palace | null {
  const order: Palace[] = ["day", "month", "year", "hour"];
  const found = targetItems(r, src).map((i) => i.src).filter((s): s is Palace => order.includes(s as Palace));
  return order.find((p) => found.includes(p)) ?? null;
}

/** 한 운의 신호를 센 순서대로 */
export function signalsOf(chart: ChartFacts, e: LuckEffect): Signal[] {
  const a = analysisOf(chart);
  const tier = a.strength.yongshin.tier;
  const src = e.src;
  const sg = groupOfGod(e.stemGod);
  const bg = groupOfGod(e.branchGod);
  const out: Signal[] = [];
  const married = a.input.married === true;
  const kids = married || classifyQuestion(chart.question, chart.concern) === "child";
  const ctx: PlaceCtx = { kids, pregnant: isPregnantQuestion(chart.question, chart.concern) };
  const seed = seedOf(e.id);
  const ymOfId = e.id.slice(e.id.indexOf(":") + 1);
  /** 이 운이 대운이 바뀌는 달(해)인가: 이때만 "큰 흐름이 바뀐다"고 쓴다 */
  const daeunChange = chart.daewoon.some((d) => (d.startDate ?? String(d.startYear)).slice(0, src === "wolun" ? 7 : 4) === (src === "wolun" ? ymOfId : ymOfId.slice(0, 4)));
  const PAL_PRI: Record<string, number> = { day: 0, month: 0.01, year: 0.02, hour: 0.03 };
  const push = (sig: Omit<Signal, "rank">, palace: Palace | null, extra = 0) => out.push({ ...sig, rank: sig.cls + extra + (palace ? PAL_PRI[palace] : 0.05) });
  const elOf = (i: { type: "stem" | "branch"; char: string }) => (i.type === "stem" ? stemEl(i.char) : branchEl(i.char));
  const pr = (g: Group, pol: "pos" | "neg", tone: string, k = 0): string => {
    const t = (PRED[g] as unknown as Record<"pos" | "neg", Record<string, string[]>>)[pol][tone];
    return pick(t, seed + k);
  };
  let n = 0;
  for (const r of e.relations) {
    n += 1;
    const hitsDayStem = r.items.some((i) => i.slot === "dayStem");
    const hitsDayBranch = r.items.some((i) => i.slot === "dayBranch");
    const p = palaceOf(r, src);
    const toDaeun = !p && targetItems(r, src).some((i) => i.src === "daeun");
    const dom: Domain = p ? PALACE_DOMAIN[p] : "multi";
    const incoming = r.items.find((i) => i.src === src);
    const g: Group = incoming?.type === "branch" ? bg : sg;
    const pl = (pol: "pos" | "neg", pred: string, k = 0) => placed(dom, g, pol, pred, ctx, seed + n + k);
    if (r.kind === "천간합" && hitsDayStem) {
      // 일간과 합하는 글자: 여성의 정관·남성의 정재면 가장 가까운 인연(부부면 부부 사이), 그 밖은 나와 맞는 흐름
      const spouse = chart.gender === "F" ? "정관" : "정재";
      const isSpouse = e.stemGod === spouse;
      const clause = isSpouse
        ? married
          ? "배우자와 마음이 잘 맞아 사이가 한층 가까워져"
          : "마음이 맞는 사람과 가까워지고 서로 끌리는 흐름이 생겨"
        : pr(g, "pos", "strong");
      push({ cls: 1, domain: isSpouse ? "close" : GROUP_DOMAIN[g], clause, alts: isSpouse ? [married ? "배우자와 서로 이해하는 시간이 늘어" : "마음이 가는 사람과 서로 끌려 관계가 가까워져"] : undefined, pol: "pos", hard: false }, "day", isSpouse ? -0.5 : -0.2);
    } else if (r.kind === "천간충" && hitsDayStem) {
      push({ cls: 1, domain: GROUP_DOMAIN[g], clause: TAKE[g], alts: [pr(g, "neg", "hard", 1)], pol: "neg", hard: true }, "day");
    } else if (r.kind === "육충" && hitsDayBranch) {
      push({ cls: 1, domain: "close", clause: "가까운 사이가 크게 흔들리고 변동이 생겨", alts: ["가까운 사이가 흔들리며 갑작스러운 변화가 와"], pol: "neg", hard: true }, "day", 0.001);
    } else if (r.kind === "삼형") {
      const pals = [...new Set(r.items.map((i) => i.src).filter((x): x is Palace => ["year", "month", "day", "hour"].includes(x)))];
      const first = (["day", "month", "year", "hour"] as Palace[]).find((x) => pals.includes(x)) ?? null;
      const w = first ? placeOfDomain(PALACE_DOMAIN[first], ctx, seed + n) : placeOfDomain("multi", ctx, seed + n);
      push({ cls: hitsDayBranch ? 1 : 2, domain: first ? PALACE_DOMAIN[first] : "multi", clause: `${w} 여러 일이 한꺼번에 엉키고 마찰이 쌓여`, alts: [`${w} 일이 꼬이고 서로 부딪히는 일이 겹쳐`, `${w} 부담과 갈등이 한꺼번에 몰려 지쳐`], pol: "neg", hard: true }, first, 0);
    } else if ((r.kind === "육충" || r.kind === "형(일부)" || r.kind === "상형") && r.judge?.verdict === "이로움" && !hitsDayBranch) {
      // 용신 쪽이 눌러 정리하는 이로운 충·형: 묵은 일이 크게 바뀌며 정리되는 쪽
      const w = placeOfDomain(dom, ctx, seed + n);
      push({ cls: 4, domain: dom, clause: `${w ? `${w} ` : ""}묵은 일이 크게 바뀌며 정리돼`, strong: [`${w ? `${w} ` : ""}묵은 일이 시원하게 정리되고 길이 열려`], pol: "pos", hard: false }, p, 0.05);
    } else if (r.kind === "육충") {
      const clause = toDaeun
        ? daeunChange
          ? `앞으로 10년의 큰 흐름이 바뀌는 달이라 ${pr(g, "neg", "hard")}`
          : `지금의 10년 흐름과 부딪히면서 ${pr(g, "neg", "hard")}`
        : pl("neg", pr(g, "neg", "hard"));
      push({ cls: 2, domain: dom, clause, alts: [pl("neg", pr(g, "neg", "hard", 1), 1)], pol: "neg", hard: true }, p, 0.1);
    } else if ((r.kind === "천간합" || r.kind === "육합") && r.items.some((i) => tier[elOf(i)] === 2) && !hitsDayStem) {
      const w = placeOfDomain(dom, ctx, seed + n);
      const P = w ? `${w} ` : "";
      push({ cls: 3, domain: dom, clause: `${P}기대던 사람이나 곳의 도움이 늦어지거나 줄어들어`, alts: [`${P}믿고 기대던 도움이 제때 오지 않아`, `${P}도움받을 길이 좁아져 혼자 버텨야 해`], mild: [`${P}도움이 기대만큼 빨리 오지 않아`, `${P}기대던 도움이 조금 더디게 와`], pol: "neg", hard: false }, p);
    } else if (HAP.has(r.kind)) {
      push({ cls: 4, domain: dom, clause: pl("pos", pr(g, "pos", "normal")), strong: [pl("pos", pr(g, "pos", "strong")), pl("pos", pr(g, "pos", "strong", 1), 1)], pol: "pos", hard: false }, p, hitsDayStem || hitsDayBranch ? -0.15 : 0.2);
    } else if (r.kind === "천간충") {
      push({ cls: 4, domain: dom, clause: pl("neg", pr(g, "neg", "normal")), mild: [pl("neg", pr(g, "neg", "mild")), pl("neg", pr(g, "neg", "mild", 1), 1)], pol: "neg", hard: false }, p);
    } else if (r.kind === "형(일부)" || r.kind === "상형" || r.kind === "자형") {
      // 같은 글자가 여러 자리에 있으면 첫 자리의 생활 말로만 쓴다
      const same = e.relations.filter((x) => x.kind === r.kind && x.items.find((i) => i.src === src)?.char === incoming?.char);
      if (same[0] !== r) continue;
      push({ cls: 4, domain: dom, clause: pl("neg", pr(g, "neg", "normal")), alts: [pl("neg", pr(g, "neg", "normal", 1), 1)], mild: [pl("neg", pr(g, "neg", "mild")), pl("neg", pr(g, "neg", "mild", 1), 1)], pol: "neg", hard: false }, p, 0.1);
    }
  }
  push({ cls: 5, domain: GROUP_DOMAIN[sg], clause: MEANING[sg], strong: sg === "관성" || sg === "비겁" ? undefined : [MEANING_STRONG[sg]], pol: sg === "관성" || sg === "비겁" ? "neg" : "pos", hard: false }, null);
  if (bg !== sg) push({ cls: 5, domain: GROUP_DOMAIN[bg], clause: MEANING[bg], strong: bg === "관성" || bg === "비겁" ? undefined : [MEANING_STRONG[bg]], pol: bg === "관성" || bg === "비겁" ? "neg" : "pos", hard: false }, null, 0.01);
  return out.sort((x, y) => x.rank - y.rank);
}




/** 신호가 한 방향으로 쏠린 정도에 맞춰 할 일·피할 일을 고르는 문장. 영역 이름 없이 행동으로 시작한다(첫 문장이 영역 이름으로 시작하므로 두 문장이 같은 말로 시작하지 않게) */
export function todoFor(sig: Signal, variant: number): string {
  const neg = [
    "큰 결정과 서명은 한 걸음 미뤄 둬",
    "오간 말은 기록으로 남겨 한 번 더 확인해 둬",
    "무리한 약속은 줄이고 쉬는 시간을 먼저 넣어 둬",
    "감정이 올라올 때는 답을 하루 미뤄 둬",
  ];
  const pos = [
    "미뤄 둔 일 하나를 먼저 움직여 봐",
    "얻은 것을 정리해 기반으로 다져 둬",
    "도움이 될 사람에게 먼저 연락해 봐",
    "작은 성과라도 눈에 보이게 기록해 둬",
  ];
  return (sig.pol === "neg" ? neg : pos)[variant % 4];
}
