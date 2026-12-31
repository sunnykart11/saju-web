/**
 * 결제 전 후킹 카드(AI 0회, 엔진 계산 사실만). 카드 문장은 아래 고정 문장뿐이다(혜안아씨 반말, 해석 없음).
 *  a. 대운: 복기 해 1월 1일 ~ 신년 12월 31일 사이에 대운이 바뀌면 그 날짜, 아니면 지금 10년 흐름의 시작·전환 연도
 *  b. 고민 분야 달: 신년 월운 중 결제일이 든 달 이후에서 고민 분야의 십신이 천간·지지에 드는 달(최대 3개, 없으면 일지와 합·충이 드는 달)
 *  c. 일지와 신년 세운의 합·충(둘 다 없으면 카드 없음)
 * 화면에는 달을 가린 문장([월] 자리)만 보내고, 실제 달은 결제 후 명식표에만 넣는다.
 */
import { analysisOf, groupOfGod, type Group, type Rel } from "./analysis";
import type { ChartFacts } from "./compute";

/** 고민 분야 → 그 자리를 움직이는 십신 묶음(코드 표 하나) */
const CONCERN_GROUPS: Record<string, (gender: "M" | "F") => Group[]> = {
  사랑: (g) => (g === "F" ? ["관성"] : ["재성"]),
  돈: () => ["재성"],
  일: () => ["관성"],
  방향: () => ["인성", "식상"],
  건강: () => ["인성", "비겁"],
  가족: () => ["인성", "비겁"],
};

/** 이 고민의 자리를 움직이는 십신 묶음(제자 상담의 '물은 일이 생기기 쉬운 달'도 같은 표를 쓴다) */
export const concernGroups = (concern: string, gender: "M" | "F"): Group[] => (CONCERN_GROUPS[concern] ?? CONCERN_GROUPS.방향)(gender);

const HAP = new Set(["육합", "반합", "삼합", "방합"]);
const CHUNG = new Set(["육충"]);

export type HookFacts = {
  daewoon: { text: string } | null;
  concernMonths: { months: number[]; basis: "십신" | "일지 합·충"; text: string } | null;
  dayBranch: { kind: "합" | "충" | "합·충"; rels: string[]; text: string } | null;
};

const ymdKo = (ymd: string): string => {
  const [y, m, d] = ymd.split("-").map(Number);
  return `${y}년 ${m}월 ${d}일`;
};

const touchesDayBranch = (r: Rel): boolean => r.items.some((i) => i.slot === "dayBranch");

export function hookFacts(chart: ChartFacts): HookFacts {
  const { review, main } = chart.yearRoles;
  const asOfYmd = chart.asOf.slice(0, 10);
  const a = analysisOf(chart);

  // a. 대운
  let daewoon: HookFacts["daewoon"] = null;
  const change = chart.daewoon.find((d) => d.startDate && d.startDate >= `${review}-01-01` && d.startDate <= `${main}-12-31`);
  if (change?.startDate) {
    daewoon = { text: `10년마다 바뀌는 큰 흐름(대운)이 ${ymdKo(change.startDate)}에 ${change.startDate <= asOfYmd ? "바뀌었어" : "바뀌어"}.` };
  } else {
    const cur = chart.daewoon[chart.currentDaewoonIndex];
    const next = chart.daewoon[chart.currentDaewoonIndex + 1];
    if (cur && next) daewoon = { text: `지금 지나는 10년 흐름은 ${cur.startYear}년에 시작해 ${next.startYear}년까지 이어져.` };
  }

  // b. 고민 분야 달(결제일이 든 달 이후)
  const payYm = chart.asOf.slice(0, 7);
  const later = a.wolun.filter((w) => w.ym.startsWith(`${main}-`) && w.ym > payYm);
  const groups = concernGroups(chart.concern, chart.gender);
  let picked = later.filter((w) => groups.includes(groupOfGod(w.stemGod)) || groups.includes(groupOfGod(w.branchGod)));
  let basis: "십신" | "일지 합·충" = "십신";
  if (!picked.length) {
    picked = later.filter((w) => w.relations.some((r) => touchesDayBranch(r) && (HAP.has(r.kind) || CHUNG.has(r.kind))));
    basis = "일지 합·충";
  }
  const months = picked.slice(0, 3).map((w) => Number(w.ym.slice(5)));
  const concernMonths: HookFacts["concernMonths"] = months.length
    ? { months, basis, text: `${main}년에 네 ${chart.concern} 자리가 움직이는 달이 ${months.length}번 있어: ${months.map(() => "[월]").join(" · ")}` }
    : null;

  // c. 일지와 신년 세운
  const seun = a.seun.find((s) => s.year === main);
  const rels = (seun?.relations ?? []).filter((r) => touchesDayBranch(r) && r.items.some((i) => i.src === "seun") && (HAP.has(r.kind) || CHUNG.has(r.kind)));
  const hap = rels.some((r) => HAP.has(r.kind));
  const chung = rels.some((r) => CHUNG.has(r.kind));
  const kind = hap && chung ? "합·충" : hap ? "합" : chung ? "충" : null;
  const word = kind === "합·충" ? "묶이고 부딪치는" : kind === "합" ? "묶이는" : "부딪치는";
  const dayBranch: HookFacts["dayBranch"] = kind
    ? { kind, rels: rels.map((r) => `${r.chars.join("")} ${r.kind}`), text: `${main}년은 네 일지(태어난 날의 땅 글자)가 ${word} 해야. 무엇이 그런지는 리포트에서 짚어 줄게.` }
    : null;

  return { daewoon, concernMonths, dayBranch };
}

/** 결제 전 화면 카드 문장(2~3개). 달은 [월] 가림 자리로만 */
export function hookCards(chart: ChartFacts): string[] {
  const f = hookFacts(chart);
  return [f.daewoon?.text, f.concernMonths?.text, f.dayBranch?.text].filter((x): x is string => Boolean(x));
}

/** 결제 후 명식표에 넣는 "결제 전 화면에 보인 사실"(실제 달 포함) */
export function hookFactLines(chart: ChartFacts): string[] {
  const f = hookFacts(chart);
  const main = chart.yearRoles.main;
  return [
    `- 대운 날짜: ${f.daewoon?.text ?? "없음"}`,
    `- 고민 달 목록: ${f.concernMonths ? `${main}년 ${f.concernMonths.months.map((m) => `${m}월`).join("·")} (${chart.concern} 분야, ${f.concernMonths.basis} 기준)` : "없음"}`,
    `- 일지 관계: ${f.dayBranch ? `${f.dayBranch.rels.join(", ")} → ${f.dayBranch.kind === "합" ? "묶이는 해" : f.dayBranch.kind === "충" ? "부딪치는 해" : "묶이고 부딪치는 해"}` : "없음"}`,
  ];
}
