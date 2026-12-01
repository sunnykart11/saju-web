/**
 * 운(세운·월운)의 가장 센 엔진 신호를 생활 영역과 십신 뜻으로 직설 문장으로 바꾼다. AI 호출 0회.
 * 순서: ① 일간·일지가 걸린 관계 > ② 삼형·충 > ③ 용신이 합으로 묶임(합거) > ④ 나머지 관계 > ⑤ 들어오는 십신의 뜻.
 * 생활 영역: 년주→집안·윗사람, 월주→직장·일, 일지→가까운 관계·나 자신, 시주→계획·결과·후배.
 * 십신 뜻: 재성→돈, 관성→일·책임, 인성→도움·공부, 식상→말·표현·성과, 비겁→경쟁·나눔.
 * 문장에는 오행 이름·자리 이름·십신 이름·합충형 한자어·비유가 없다(열두 달 금지어 0건).
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import { withJosa } from "../saju/analysis/josa";
import { branchEl, groupOfGod, stemEl, type Group, type Palace } from "../saju/analysis/tables";
import type { LuckEffect, Rel } from "../saju/analysis/types";
import type { ChartFacts } from "../saju/compute";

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
/** 십신 뜻: 문제의 이름 */
const ISSUE: Record<Group, string> = {
  재성: "돈 문제",
  관성: "일과 책임 문제",
  인성: "도움과 공부 문제",
  식상: "말과 성과 문제",
  비겁: "경쟁과 나눔 문제(돈이 나가거나 나눠야 할 일)",
};
/** 십신 뜻이 그대로 들어올 때의 문장 */
const MEANING: Record<Group, string> = {
  재성: "돈과 현실 일이 몰리기 쉬워",
  관성: "일과 책임이 늘어나기 쉬워",
  인성: "도움받고 배울 일이 생기기 쉬워",
  식상: "말하고 성과를 내놓을 일이 늘기 쉬워",
  비겁: "경쟁하거나 나눌 일이 생기기 쉬워",
};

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

const josaEun = (s: string) => withJosa(s, "이");

/** 한 운의 신호를 센 순서대로 */
export function signalsOf(chart: ChartFacts, e: LuckEffect): Signal[] {
  const a = analysisOf(chart);
  const tier = a.strength.yongshin.tier;
  const src = e.src;
  const sg = groupOfGod(e.stemGod);
  const bg = groupOfGod(e.branchGod);
  const out: Signal[] = [];
  const married = a.input.married === true;
  const PAL_PRI: Record<string, number> = { day: 0, month: 0.01, year: 0.02, hour: 0.03 };
  const push = (sig: Omit<Signal, "rank">, palace: Palace | null, extra = 0) => out.push({ ...sig, rank: sig.cls + extra + (palace ? PAL_PRI[palace] : 0.05) });
  const elOf = (i: { type: "stem" | "branch"; char: string }) => (i.type === "stem" ? stemEl(i.char) : branchEl(i.char));
  for (const r of e.relations) {
    const hitsDayStem = r.items.some((i) => i.slot === "dayStem");
    const hitsDayBranch = r.items.some((i) => i.slot === "dayBranch");
    const p = palaceOf(r, src);
    const toDaeun = !p && targetItems(r, src).some((i) => i.src === "daeun");
    const dom: Domain = p ? PALACE_DOMAIN[p] : "multi";
    const where = DOMAIN_LABEL[dom];
    const incoming = r.items.find((i) => i.src === src);
    const g: Group = incoming?.type === "branch" ? bg : sg;
    if (r.kind === "천간합" && hitsDayStem) {
      // 일간과 합하는 글자: 여성의 정관·남성의 정재면 가장 가까운 인연(부부면 부부 사이), 그 밖은 나와 맞는 흐름
      const spouse = chart.gender === "F" ? "정관" : "정재";
      const isSpouse = e.stemGod === spouse;
      const clause = isSpouse
        ? married
          ? "배우자와 마음이 잘 맞아 사이가 한층 가까워지기 쉬워"
          : "마음이 맞는 사람과 가까워지고 서로 끌리는 흐름이 생기기 쉬워"
        : `${withJosa(ISSUE[g], "이")} 나와 잘 맞게 풀리며 손을 맞잡기 쉬워`;
      push({ cls: 1, domain: isSpouse ? "close" : GROUP_DOMAIN[g], clause, alts: isSpouse ? [married ? "배우자와 서로 이해하는 시간이 늘기 쉬워" : "마음이 가는 사람과 서로 끌려 관계가 가까워지기 쉬워"] : undefined, pol: "pos", hard: false }, "day", isSpouse ? -0.5 : -0.2);
    } else if (r.kind === "천간충" && hitsDayStem) {
      push({ cls: 1, domain: GROUP_DOMAIN[g], clause: `${withJosa(ISSUE[g], "을")} 내가 직접 떠안고 부딪히기 쉬워`, alts: [`${withJosa(ISSUE[g], "을")} 남에게 미루지 못하고 내가 앞에 서서 감당하기 쉬워`], pol: "neg", hard: true }, "day");
    } else if (r.kind === "육충" && hitsDayBranch) {
      push({ cls: 1, domain: "close", clause: `가까운 관계·나 자신 쪽이 크게 흔들리고 ${withJosa(ISSUE[g], "로")} 변동이 생기기 쉬워`, alts: [`가까운 관계·나 자신 쪽의 자리가 흔들리며 ${withJosa(ISSUE[g], "로")} 갑작스러운 변화가 오기 쉬워`], pol: "neg", hard: true }, "day", 0.001);
    } else if (r.kind === "삼형") {
      const pals = [...new Set(r.items.map((i) => i.src).filter((x): x is Palace => ["year", "month", "day", "hour"].includes(x)))];
      const first = (["day", "month", "year", "hour"] as Palace[]).find((x) => pals.includes(x)) ?? null;
      push({ cls: hitsDayBranch ? 1 : 2, domain: first ? PALACE_DOMAIN[first] : "multi", clause: `${first ? DOMAIN_LABEL[PALACE_DOMAIN[first]] : "맡은 일 전반"}에서 여러 일이 한꺼번에 엉키고 마찰이 쌓이기 쉬워`, alts: [`${first ? DOMAIN_LABEL[PALACE_DOMAIN[first]] : "맡은 일 전반"}에서 일이 꼬이고 서로 부딪히는 일이 겹치기 쉬워`, `${first ? DOMAIN_LABEL[PALACE_DOMAIN[first]] : "맡은 일 전반"}에서 부담과 갈등이 한꺼번에 몰려 지치기 쉬워`], pol: "neg", hard: true }, first, 0);
    } else if ((r.kind === "육충" || r.kind === "형(일부)" || r.kind === "상형") && r.judge?.verdict === "이로움" && !hitsDayBranch) {
      // 용신 쪽이 눌러 정리하는 이로운 충·형: 묵은 문제가 크게 바뀌며 정리되는 쪽
      push({ cls: 4, domain: dom, clause: `${where}에서 묵은 ${ISSUE[g]}가 크게 바뀌며 정리되기 쉬워`, pol: "pos", hard: false }, p, 0.05);
    } else if (r.kind === "육충") {
      const clause = toDaeun
        ? `지금까지 이어 온 큰 흐름이 바뀌면서 ${withJosa(ISSUE[g], "이")} 크게 흔들리기 쉬워`
        : `${where}에서 ${josaEun(ISSUE[g])} 크게 부딪히고 바뀌기 쉬워`;
      push({ cls: 2, domain: dom, clause, alts: [`${where}에서 ${withJosa(ISSUE[g], "을")} 둘러싼 판이 갑자기 뒤집히기 쉬워`], pol: "neg", hard: true }, p, 0.1);
    } else if ((r.kind === "천간합" || r.kind === "육합") && r.items.some((i) => tier[elOf(i)] === 2) && !hitsDayStem) {
      push({ cls: 3, domain: dom, clause: `${where}에서 기대던 사람이나 곳의 도움이 늦어지거나 줄어들기 쉬워`, alts: [`${where}에서 믿고 기대던 도움이 제때 오지 않기 쉬워`, `${where}에서 도움받을 길이 좁아져 혼자 버텨야 하기 쉬워`], pol: "neg", hard: false }, p);
    } else if (HAP.has(r.kind)) {
      push({ cls: 4, domain: dom, clause: `${where}에서 ${josaEun(ISSUE[g])} 정리되고 안정되기 쉬워`, pol: "pos", hard: false }, p, hitsDayStem || hitsDayBranch ? -0.15 : 0.2);
    } else if (r.kind === "천간충") {
      push({ cls: 4, domain: dom, clause: `${where}에서 ${withJosa(ISSUE[g], "을")} 두고 의견이 엇갈리기 쉬워`, pol: "neg", hard: false }, p);
    } else if (r.kind === "형(일부)" || r.kind === "상형" || r.kind === "자형") {
      // 같은 글자가 여러 자리에 있으면(년지·월지 모두) 영역을 함께 말한다
      const same = e.relations.filter((x) => x.kind === r.kind && x.items.find((i) => i.src === src)?.char === incoming?.char);
      const pals = (["day", "month", "year", "hour"] as Palace[]).filter((pp) => same.some((x) => palaceOf(x, src) === pp));
      if (same[0] !== r) continue;
      const names = pals.map((pp) => DOMAIN_LABEL[PALACE_DOMAIN[pp]].replace(/ 쪽$/, ""));
      const label = names.length > 1 ? `${withJosa(names[0], "과")} ${names[1]} 쪽` : where;
      push({ cls: 4, domain: dom, clause: `${label}에서 ${withJosa(ISSUE[g], "로")} 마찰과 부담이 쌓이기 쉬워`, alts: [`${label}에서 ${withJosa(ISSUE[g], "로")} 신경 쓸 일이 자꾸 쌓이기 쉬워`], pol: "neg", hard: false }, p, 0.1);
    }
  }
  push({ cls: 5, domain: GROUP_DOMAIN[sg], clause: MEANING[sg], pol: sg === "관성" || sg === "비겁" ? "neg" : "pos", hard: false }, null);
  if (bg !== sg) push({ cls: 5, domain: GROUP_DOMAIN[bg], clause: MEANING[bg], pol: bg === "관성" || bg === "비겁" ? "neg" : "pos", hard: false }, null, 0.01);
  return out.sort((x, y) => x.rank - y.rank);
}


const TODO_DOMAIN: Record<Domain, string> = {
  ...DOMAIN_LABEL,
  money: "돈 문제",
  study: "배움과 도움 쪽",
  expr: "말과 성과 쪽",
  rival: "경쟁과 나눔 쪽",
};

/** 신호가 한 방향으로 쏠린 정도에 맞춰 할 일·피할 일을 고르는 문장(영역 이름을 넣는다) */
export function todoFor(sig: Signal, variant: number): string {
  const D = TODO_DOMAIN[sig.domain];
  const neg = [
    `${D}에서는 큰 결정과 서명을 한 걸음 미뤄 둬`,
    `${D}에서 오간 말은 기록으로 남겨 한 번 더 확인해 둬`,
    `${D}에서 무리한 약속은 줄이고 쉬는 시간을 먼저 넣어 둬`,
    `${D}에서 감정이 올라올 때는 답을 하루 미뤄 둬`,
  ];
  const pos = [
    `${D}에서 미뤄 둔 일 하나를 먼저 움직여 봐`,
    `${D}에서 얻은 것을 정리해 기반으로 다져 둬`,
    `${D}에서 도움이 될 사람에게 먼저 연락해 봐`,
    `${D}에서 작은 성과라도 눈에 보이게 기록해 둬`,
  ];
  return (sig.pol === "neg" ? neg : pos)[variant % 4];
}
