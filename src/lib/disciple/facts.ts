/**
 * 제자에게 주는 [손님 사주](AI 0회, v20 2027-01-01). 계산은 computeChart와 해석 엔진이 하고 풀이는 AI가 한다.
 * v19까지는 십신의 뜻과 성격·약점을 낱말로 미리 풀어 주었더니 답마다 같은 말('타고난 힘이 약한 편이라')이 되풀이됐다. 이제는 계산값만 준다.
 *  - 여덟 글자와 십신, 강약과 도움·부담 오행, 신살, 대운, 지나온 열 해와 앞으로 네 해, 올해와 내년의 달
 *  - 해와 달마다 좋은 때·보통·조심할 때를 붙인다: 천간·지지 오행의 용신 등급(용신 +2 … 기신 -2)을 더한 값이다. AI가 바꾸지 않는다
 *  - 질문에 맞춰 고르는 것은 물은 해(손님이 말하는 올해·내년이 몇 년인지)와 물은 일이 움직이기 쉬운 달뿐이다
 */
import type { Concern } from "../birth";
import { CONCERN_WORD } from "../chat/lines";
import { birthInput, type MemberBirth } from "../member/members";
import { STEM_KO, analysisOf, analyzeChart, branchEl, ganjiKo, groupOfGod, inputFromChart, stemEl, stemIdx, yearGanzhi, type El, type Group, type TenGod } from "../saju/analysis";
import { ageTurningInYear } from "../saju/age";
import { computeChart, type ChartFacts, type Pillar } from "../saju/compute";
import { concernGroups } from "../saju/hook-cards";
import { seoulDate } from "../years";
import { askedYear, askKind } from "./question";
import type { TalkTurn } from "./talk";

type Tier = Record<El, number>;
/** 천간·지지의 십신과 점수(천간 + 1.5 × 지지). 2 이상이면 좋은 때, -2 이하면 조심할 때 */
type Luck = { gods: TenGod[]; score: number };
type YearRow = Luck & { year: number; ganji: string; age: number };
type MonthRow = Luck & { year: number; month: number };

/** 39 → "서른아홉 살"(AI가 나이를 옮기다 틀리지 않게 글로 준다) */
export function ageKo(n: number): string {
  const tens = ["", "열", "스물", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔"];
  const ones = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"];
  return n === 20 ? "스무 살" : n > 0 && n < 100 ? `${tens[Math.floor(n / 10)]}${ones[n % 10]} 살`.replace("스물 살", "스무 살") : `${n}살`;
}

const luckOf = (tier: Tier, stem: string, branch: string, gods: [TenGod, TenGod]): Luck => ({ gods: [...new Set(gods)], score: tier[stemEl(stem)] + 1.5 * tier[branchEl(branch)] });
const grade = (l: Luck): string => (l.score >= 2 ? "좋은 때" : l.score <= -2 ? "조심할 때" : "보통");
const gods = (l: Luck): string => l.gods.join("·");

/** from년부터 to년까지. 엔진의 세운 계산(6년씩)을 이어 붙인다 */
function yearRows(chart: ChartFacts, tier: Tier, from: number, to: number): YearRow[] {
  const rows: YearRow[] = [];
  for (let start = from; start <= to; start += 6) {
    for (const s of analyzeChart({ ...inputFromChart(chart), reviewYear: start }).seun) {
      if (s.year <= to) rows.push({ year: s.year, ganji: ganjiKo(s.stem, s.branch), age: ageTurningInYear(chart, s.year), ...luckOf(tier, s.stem, s.branch, [s.stemGod, s.branchGod]) });
    }
  }
  return rows;
}

/** 이 해와 다음 해의 24달. 이 해 7월에 본 명식으로 계산한다(명식은 같고 달만 그 두 해로 잡힌다) */
function monthRows(birth: MemberBirth, tier: Tier, thisYear: number): MonthRow[] {
  const a = analysisOf(computeChart(birthInput(birth, new Date(Date.UTC(thisYear, 6, 1)))));
  return a.wolun.map((w) => ({ year: Number(w.ym.slice(0, 4)), month: Number(w.ym.slice(5)), ...luckOf(tier, w.stem, w.branch, [w.stemGod, w.branchGod]) }));
}

const GROUPS: Group[] = ["비겁", "식상", "재성", "관성", "인성"];
const pillar = (name: string, p: Pillar, self = false): string => `${name} ${p.stemKo}${p.branchKo}(${self ? "나" : p.tenGod[0]}·${p.tenGod[1]})`;

/** 타고난 것: 여덟 글자, 강약과 쓰임 오행, 십신 수, 신살 */
function natalLines(chart: ChartFacts): string[] {
  const a = analysisOf(chart);
  const { verdict, counts } = a.strength;
  const tier = a.strength.yongshin.tier;
  const els = (pick: (n: number) => boolean) => (Object.keys(tier) as El[]).filter((e) => pick(tier[e])).sort((x, y) => Math.abs(tier[y]) - Math.abs(tier[x])).join("·") || "뚜렷하지 않음";
  const { year, month, day, hour } = chart.pillars;
  const sinsal = [...new Set(a.sinsal.map((s) => s.name))];
  return [
    `- 여덟 글자(괄호는 십신): ${[pillar("연주", year), pillar("월주", month), pillar("일주", day, true), hour ? pillar("시주", hour) : "시주는 모름(태어난 시간을 모름)"].join(", ")}`,
    `- 일간 ${STEM_KO[stemIdx(chart.dayMaster.stem)]}${chart.dayMaster.element}, ${verdict}. 도움이 되는 오행 ${els((n) => n > 0)}, 부담이 되는 오행 ${els((n) => n < 0)}`,
    `- 십신 수: ${GROUPS.map((g) => `${g} ${counts[g]}`).join(", ")}${hour ? "" : " (시주를 모르고 센 것)"}`,
    `- 신살: ${sinsal.length ? sinsal.join(", ") : "없음"}`,
  ];
}

/** 바로 앞 대운, 지금 대운, 다음 대운 */
function daewoonLine(chart: ChartFacts, tier: Tier): string {
  const { daeun } = analysisOf(chart);
  const i = chart.currentDaewoonIndex;
  const parts = [i - 1, i, i + 1].flatMap((k) => {
    const [d, g] = [chart.daewoon[k], daeun[k]];
    if (!d || !g) return [];
    const l = luckOf(tier, d.stem, d.branch, [g.stemGod, g.branchGod]);
    return [`${d.startAge}살부터 ${ganjiKo(d.stem, d.branch)}(${gods(l)}) ${grade(l)}${k === i ? "(지금)" : ""}`];
  });
  return `- 대운(십 년씩): ${parts.join(", ") || "아직 시작하지 않음"}`;
}

/** before: 그 제자와 앞서 나눈 말(오래된 것부터) */
export type FactsInput = { birth: MemberBirth; question: string; topics: Concern[]; now: Date; before?: Before[] };
type Before = Pick<TalkTurn, "question" | "paid" | "topics">;

/** 지금 일을 묻는 말. 앞에서 다른 해를 이야기했어도 그 해로 보지 않는다 */
const NOW = /지금|요즘|오늘|당장|(이번|다음) ?(달|주)/;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 묻는 해. 대지 않았으면 방금까지 이야기하던 앞으로 올 해를 잇는다('내년에 이직해도 돼?' 다음의 '그럼 뭐부터 해?').
 * 하루가 지난 말과 다른 고민을 이야기할 때 댄 해는 잇지 않는다. '올해'도 잇지 않는다: 연말이면 몇 달 안 남은 해보다 다음 해를 봐야 한다.
 * 12월 31일에 물은 '내년'은 해가 바뀌어도 그해다
 */
function threadYear(question: string, topics: Concern[], before: Before[], now: Date): number | null {
  const today = seoulDate(now);
  const year = askedYear(question, today);
  if (year !== null || NOW.test(question) || askKind(question) === "past") return year;
  for (const t of [...before].reverse()) {
    if (now.getTime() - Date.parse(t.paid) > DAY_MS || (t.topics?.length && !t.topics.some((x) => topics.includes(x)))) break;
    const then = seoulDate(new Date(t.paid));
    const said = askedYear(t.question, then);
    if (said !== null) return said > then.year && said >= today.year ? said : null;
  }
  return null;
}

const yearText = (r: YearRow) => `${r.year}년 ${r.ganji}(${gods(r)}) ${grade(r)}`;
/** 해는 바뀔 때만 적는다: 2027년 11월(…) 보통, 12월(…) …, 2028년 1월(…) … */
const monthsText = (list: MonthRow[], word = true) =>
  list.length ? list.map((x, i) => `${list[i - 1]?.year === x.year ? "" : `${x.year}년 `}${x.month}월(${gods(x)})${word ? ` ${grade(x)}` : ""}`).join(", ") : "뚜렷한 달 없음";

/** 지시문에 넣을 사주와 손님의 만 나이 */
export function readingFacts({ birth, question, topics: given, now, before = [] }: FactsInput): { text: string; age: number } {
  const topics: Concern[] = given.length ? given : ["방향"];
  const today = seoulDate(now);
  const chart = computeChart(birthInput(birth, now));
  const tier = analysisOf(chart).strength.yongshin.tier;
  const asked = threadYear(question, given, before, now);

  const past = yearRows(chart, tier, today.year - 10, today.year - 1).filter((r) => r.age >= 7);
  const next = yearRows(chart, tier, today.year, today.year + 4);
  // 표에 없는 먼 해를 물었으면 그해만 더 적는다(태어나기 전이나 서른 해 넘게 뒤는 적지 않는다)
  const far = asked !== null && ![...past, ...next].some((r) => r.year === asked) && asked >= (chart.birthYear ?? 0) && asked <= today.year + 30 ? yearRows(chart, tier, asked, asked) : [];

  // 앞으로 올 달: 며칠 안 남은 달은 빼고 올해와 내년 끝까지. 물은 일이 움직이기 쉬운 달은 앞으로 열두 달 가운데 그 일의 십신이 드는 달
  const left = new Date(Date.UTC(today.year, today.month, 0)).getUTCDate() - today.day;
  const from = today.year * 12 + today.month + (left <= 5 ? 1 : 0);
  const months = monthRows(birth, tier, today.year).filter((m) => m.year * 12 + m.month >= from);
  const moving = (topic: Concern) => months.slice(0, 12).filter((m) => m.gods.some((g) => concernGroups(topic, chart.gender).includes(groupOfGod(g)))).slice(0, 4);
  const weekday = "일월화수목금토"[new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay()];
  const named = (year: number) => `${year}년(${ganjiKo(yearGanzhi(year).stem, yearGanzhi(year).branch)}년)`;

  const text = [
    "[손님 사주] 앱이 계산한 값이다. 글자와 해·달, 좋은 때·조심할 때는 이대로 믿고 다시 계산하지 않는다.",
    `- 오늘: ${today.year}년 ${today.month}월 ${today.day}일 ${weekday}요일. 손님이 말하는 올해는 ${named(today.year)}, 내년은 ${named(today.year + 1)}, 작년은 ${named(today.year - 1)}`,
    `- 손님: 만 ${ageKo(chart.age)} ${chart.gender === "M" ? "남자" : "여자"}`,
    ...natalLines(chart),
    daewoonLine(chart, tier),
    `- 지나온 해: ${past.map(yearText).join(", ")}`,
    `- 올해부터: ${[...next, ...far].map(yearText).join(", ")}`,
    `- 앞으로 올 달: ${monthsText(months)}`,
    `- 물은 일이 움직이기 쉬운 달: ${topics.map((t) => (topics.length > 1 ? `${CONCERN_WORD[t]} ` : "") + monthsText(moving(t), false)).join(" | ")}`,
    ...(asked !== null ? [`- 이번에 손님이 묻는 해: ${asked}년`] : []),
  ].join("\n");
  return { text, age: chart.age };
}
