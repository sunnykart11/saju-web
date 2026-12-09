/**
 * 신년 열두 달 "좋은 날·조심할 날" 고르기(엔진 계산, AI 0회). 배경화면 달력 이미지와 운세 달력(.ics)이 같은 결과를 쓴다.
 * 그날의 간지(일진)를 일간·일지와 비교한다. 해석 문장은 만들지 않고, 날마다 붙는 한 줄은 고정 문장이다.
 *
 * 규칙(2026-12-09 사용자 승인)
 * - 연애운(기혼은 애정운): 그날 지지가 내 일지와 합(육합·반합) → 없으면 도화 → 없으면 천을귀인 날
 * - 재물운: 그날 천간이 재성 / 일 운: 관성 / 공부: 인성
 * - 조심할 날: 그날 지지가 일지와 충 → 없으면 천간이 일간과 충 → 없으면 일지와 형
 * - 좋은 날은 일지와 충인 날·천간이 일간과 충인 날을 빼고, 일지와 형·파·해가 없는 날, 용신 오행이 든 날, 천을귀인 날,
 *   그달 월운 지지와 합인 날을 먼저 고른다(월운 지지와 충인 날은 뒤로)
 * - 다섯 날이 몰리지 않게 서로 3일 이상 떨어뜨린다(안 되면 2일·1일로 줄인다). 한 날에는 하나만 표시한다
 */
import { Solar } from "lunar-javascript";
import type { ChartFacts } from "./compute";
import { groupOfGod, stemEl, branchEl, tenGodOf, type Group } from "./analysis/tables";
import { branchPairKinds, stemsClash } from "./analysis/relations";
import { luckSinsalOf, sinsalTargets } from "./analysis/sinsal";

export type LuckyKind = "love" | "money" | "work" | "study" | "caution";

export type LuckyDay = {
  /** YYYY-MM-DD */
  date: string;
  day: number;
  /** 0=일 … 6=토 */
  weekday: number;
  kind: LuckyKind;
  /** 짧은 이름(예: 연애운 좋은 날) */
  label: string;
  /** 고정 한 줄(예: 먼저 연락하기 좋은 날) */
  line: string;
  /** 그날 간지(예: 甲子) */
  ganji: string;
};

export type LuckyMonth = { month: number; days: LuckyDay[] };
export type LuckyCalendar = { year: number; months: LuckyMonth[] };

export const LUCKY_ORDER: readonly LuckyKind[] = ["love", "money", "work", "study", "caution"];

export function luckyLabel(kind: LuckyKind, married: boolean): string {
  switch (kind) {
    case "love":
      return married ? "애정운 좋은 날" : "연애운 좋은 날";
    case "money":
      return "재물운 좋은 날";
    case "work":
      return "일 운 좋은 날";
    case "study":
      return "공부가 잘되는 날";
    case "caution":
      return "조심할 날";
  }
}

const LINES: Record<LuckyKind, string[]> = {
  love: ["먼저 연락하기 좋은 날", "마음을 표현하기 좋은 날", "약속을 잡기 좋은 날", "새 인연이 닿기 쉬운 날"],
  money: ["지출 점검·계약 검토에 좋은 날", "돈 정리하기 좋은 날", "수입 아이디어를 실행하기 좋은 날", "큰 지출 전에 비교해 보기 좋은 날"],
  work: ["제안·면접·발표에 좋은 날", "중요한 일을 마무리하기 좋은 날", "의견을 내기 좋은 날", "새 일을 시작하기 좋은 날"],
  study: ["공부·자격 준비가 잘되는 날", "책·강의에 집중이 잘되는 날", "새로 배우기 시작하기 좋은 날", "계획을 정리하기 좋은 날"],
  caution: ["말과 이동을 조심할 날", "큰 결정은 미루는 날", "일정을 여유 있게 잡을 날", "감정 섞인 말은 아끼는 날"],
};
const MARRIED_LOVE_LINES = ["배우자와 대화하기 좋은 날", "함께 시간을 보내기 좋은 날", "고마운 마음을 전하기 좋은 날", "가족 약속을 잡기 좋은 날"];

type DayInfo = { date: string; day: number; weekday: number; stem: string; branch: string; group: Group; score: number; clash: boolean; loveTier: number; cautionTier: number };

const pad = (n: number) => String(n).padStart(2, "0");

function dayInfos(chart: ChartFacts, year: number, month: number): DayInfo[] {
  const dayStem = chart.pillars.day.stem;
  const dayBranch = chart.pillars.day.branch;
  const yearBranch = chart.pillars.year.branch;
  const useful = chart.usefulElement.slice(0, 1);
  const dohwa = sinsalTargets(dayBranch)?.도화;
  const wolun = chart.monthly.find((m) => m.ym === `${year}-${pad(month)}`)?.branch;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const out: DayInfo[] = [];
  for (let d = 1; d <= last; d++) {
    const solar = Solar.fromYmd(year, month, d);
    const gz = solar.getLunar().getDayInGanZhi();
    const stem = gz[0];
    const branch = gz[1];
    const rel = branchPairKinds(dayBranch, branch);
    const stemClash = stemsClash(dayStem, stem);
    const cheoneul = luckSinsalOf(branch, dayStem, dayBranch, yearBranch).some((x) => x.name === "천을귀인");
    let score = 0;
    if (stemEl(stem) === useful || branchEl(branch) === useful) score += 2;
    if (cheoneul) score += 2;
    if (rel.has("형") || rel.has("파") || rel.has("해")) score -= 3;
    if (wolun) {
      const w = branchPairKinds(wolun, branch);
      if (w.has("육합") || w.has("반합")) score += 1;
      if (w.has("충")) score -= 1;
    }
    out.push({
      date: `${year}-${pad(month)}-${pad(d)}`,
      day: d,
      weekday: new Date(Date.UTC(year, month - 1, d)).getUTCDay(),
      stem,
      branch,
      group: groupOfGod(tenGodOf(dayStem, stem)),
      score,
      clash: rel.has("충") || stemClash,
      loveTier: rel.has("육합") || rel.has("반합") ? 3 : branch === dohwa ? 2 : cheoneul ? 1 : 0,
      cautionTier: rel.has("충") ? 3 : stemClash ? 2 : rel.has("형") ? 1 : 0,
    });
  }
  return out;
}

const GROUP_OF: Partial<Record<LuckyKind, Group>> = { money: "재성", work: "관성", study: "인성" };

/** 한 달의 다섯 날. 결과는 날짜 순 */
export function pickMonth(chart: ChartFacts, year: number, month: number): LuckyDay[] {
  const days = dayInfos(chart, year, month);
  const married = chart.maritalStatus === "married";
  const chosen = new Map<number, LuckyKind>();
  const farEnough = (d: number, gap: number) => [...chosen.keys()].every((c) => Math.abs(c - d) >= gap);

  const pick = (kind: LuckyKind, cands: DayInfo[], rank: (x: DayInfo) => number) => {
    for (const gap of [3, 2, 1]) {
      const ok = cands.filter((x) => !chosen.has(x.day) && farEnough(x.day, gap));
      if (ok.length) {
        ok.sort((a, b) => rank(b) - rank(a) || a.day - b.day);
        chosen.set(ok[0].day, kind);
        return;
      }
    }
  };

  // 조심할 날 먼저(충이 드는 날은 한 달에 두세 번뿐이라 먼저 자리를 잡는다)
  const cautionTop = Math.max(...days.map((x) => x.cautionTier));
  if (cautionTop > 0) pick("caution", days.filter((x) => x.cautionTier === cautionTop), (x) => -x.score);

  // 좋은 날: 후보가 적은 것부터
  const good = days.filter((x) => !x.clash);
  const plans: { kind: LuckyKind; cands: DayInfo[]; rank: (x: DayInfo) => number }[] = [
    { kind: "love", cands: good.filter((x) => x.loveTier > 0), rank: (x) => x.loveTier * 10 + x.score },
    ...(["money", "work", "study"] as const).map((kind) => ({ kind, cands: good.filter((x) => x.group === GROUP_OF[kind]), rank: (x: DayInfo) => x.score })),
  ];
  plans.sort((a, b) => a.cands.length - b.cands.length);
  for (const p of plans) pick(p.kind, p.cands, p.rank);

  const lineIdx = (kind: LuckyKind) => (month - 1 + LUCKY_ORDER.indexOf(kind)) % 4;
  return [...chosen.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, kind]) => {
      const x = days[day - 1];
      const lines = kind === "love" && married ? MARRIED_LOVE_LINES : LINES[kind];
      return { date: x.date, day, weekday: x.weekday, kind, label: luckyLabel(kind, married), line: lines[lineIdx(kind)], ganji: `${x.stem}${x.branch}` };
    });
}

/** 신년(main) 1~12월 */
export function buildLuckyCalendar(chart: ChartFacts): LuckyCalendar {
  const year = chart.yearRoles.main;
  return { year, months: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, days: pickMonth(chart, year, i + 1) })) };
}
