/**
 * 제자에게 주는 [풀이 재료](AI 0회). 계산은 computeChart와 해석 엔진이 하고, 여기서는 답에 쓸 것만 골라 짧은 글로 적는다.
 * 세 제자가 같은 재료를 받고 말투만 다르다(2026-12-31 사용자 결정).
 *  - 해·달: 천간·지지 오행 등급(용신 +2 … 기신 -2)을 더해 힘이 되는 때와 짐이 되는 때를 가른다
 *  - 십신 이름(근거로 한 번 말할 것)마다 그때 생기기 쉬운 일을 낱말로 붙인다. 문장으로 주면 셋이 똑같이 옮겨 적는다
 *  - 해는 모두 숫자로 적고, 손님이 말하는 올해·내년·작년이 몇 년인지 알려 준다. 달은 지금부터 앞으로 올 달만 준다
 */
import type { Concern } from "../birth";
import { CONCERN_WORD } from "../chat/lines";
import { birthInput, type MemberBirth } from "../member/members";
import { STEM_KO, analysisOf, analyzeChart, branchEl, ganjiKo, groupOfGod, inputFromChart, stemEl, stemIdx, type Group, type TenGod } from "../saju/analysis";
import { ageTurningInYear } from "../saju/age";
import { computeChart, type ChartFacts } from "../saju/compute";
import { concernGroups } from "../saju/hook-cards";
import { seoulDate } from "../years";
import { askedYear, askKind } from "./question";
import type { TalkTurn } from "./talk";

/** 천간·지지 글자마다 십신과 이 손님에게 도움이 되는 정도(용신 +2 … 기신 -2) */
type Part = { god: TenGod; tier: number };
type YearRow = { year: number; ganji: string; parts: Part[]; age: number; score: number };
type MonthRow = { year: number; month: number; parts: Part[]; score: number };

/** 39 → "서른아홉 살"(AI가 나이를 옮기다 틀리지 않게 글로 준다) */
export function ageKo(n: number): string {
  const tens = ["", "열", "스물", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔"];
  const ones = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"];
  return n === 20 ? "스무 살" : n > 0 && n < 100 ? `${tens[Math.floor(n / 10)]}${ones[n % 10]} 살`.replace("스물 살", "스무 살") : `${n}살`;
}

/** from년부터 to년까지. 엔진의 세운 계산(6년씩)을 이어 붙인다 */
function yearRows(chart: ChartFacts, from: number, to: number): YearRow[] {
  const tier = analysisOf(chart).strength.yongshin.tier;
  const rows: YearRow[] = [];
  for (let start = from; start <= to; start += 6) {
    for (const s of analyzeChart({ ...inputFromChart(chart), reviewYear: start }).seun) {
      if (s.year > to) continue;
      const [stem, branch] = [tier[stemEl(s.stem)], tier[branchEl(s.branch)]];
      rows.push({ year: s.year, ganji: ganjiKo(s.stem, s.branch), parts: [{ god: s.stemGod, tier: stem }, { god: s.branchGod, tier: branch }], age: ageTurningInYear(chart, s.year), score: stem + 1.5 * branch });
    }
  }
  return rows;
}

/** 이 해와 다음 해의 24달. 이 해 7월에 본 명식으로 계산한다(명식은 같고 달만 그 두 해로 잡힌다) */
function monthRows(birth: MemberBirth, thisYear: number): MonthRow[] {
  const a = analysisOf(computeChart(birthInput(birth, new Date(Date.UTC(thisYear, 6, 1)))));
  const tier = a.strength.yongshin.tier;
  return a.wolun.map((w) => {
    const [stem, branch] = [tier[stemEl(w.stem)], tier[branchEl(w.branch)]];
    return { year: Number(w.ym.slice(0, 4)), month: Number(w.ym.slice(5)), parts: [{ god: w.stemGod, tier: stem }, { god: w.branchGod, tier: branch }], score: stem + 1.5 * branch };
  });
}

/** 점수가 큰(dir 1)·작은(dir -1) 쪽에서 문턱을 넘은 것만 최대 n개, 없으면 맨 끝 하나. 시간 순서로 돌려준다 */
function pick<T extends { score: number }>(rows: T[], dir: 1 | -1, n: number, min: number): T[] {
  const sorted = [...rows].sort((a, b) => dir * (b.score - a.score));
  const over = sorted.filter((r) => dir * r.score >= min).slice(0, n);
  const chosen = over.length ? over : sorted.slice(0, 1);
  return rows.filter((r) => chosen.includes(r));
}

/** [좋은 해·달일 때, 힘든 해·달일 때] */
type Pair = [string, string];
/** 십신의 뜻(돈·일·방향). 좋은 해·달인지는 코드가 정해 준다 */
const WORK: Record<TenGod, Pair> = {
  비견: ["내 몫, 혼자 힘", "고집, 나눠 갖기"],
  겁재: ["따낸 자리, 같이 뛰는 사람", "사람에게 나가는 돈, 욱해서 지르기"],
  식신: ["꾸준한 수입, 여유", "티 안 나는 일, 늘어짐"],
  상관: ["통하는 말과 제안", "말실수, 윗사람과 다툼"],
  편재: ["목돈, 넓어지는 기회", "큰돈 욕심, 혹하는 기회"],
  정재: ["오르는 월급, 모이는 돈", "꼬박꼬박 나가는 돈"],
  편관: ["어려운 일로 얻는 이름", "감투, 압박"],
  정관: ["정식 자리, 인정", "평가, 체면"],
  편인: ["자격, 기술", "의심, 뒤집히는 결정"],
  정인: ["좋은 계약, 윗사람 도움", "기대기, 미련"],
};
/** 사랑을 물었을 때의 뜻. 재성·관성은 성별에 따라 달라 남·여를 나눈다 */
const LOVE: Record<TenGod, Pair | { M: Pair; F: Pair }> = {
  비견: ["편한 사이", "자존심 싸움"],
  겁재: ["먼저 다가가기", "끼어든 사람, 욱한 말"],
  식신: ["자주 보는 사이, 챙김", "한쪽만 챙김"],
  상관: ["솔직한 말, 인기", "말다툼, 서운함"],
  편재: { M: ["새로 끌리는 여자", "들뜬 만남"], F: ["늘어나는 만남", "돈·시간만 쓰는 만남"] },
  정재: { M: ["오래 갈 여자, 결혼 이야기", "돈·조건 다툼"], F: ["조건 맞는 만남", "조건 따지기"] },
  편관: { M: ["책임지는 사이", "책임지라는 말"], F: ["확 끌리는 남자", "힘들게 하는 남자, 상대에게 맞추기"] },
  정관: { M: ["소개하는 사이", "주변 눈치"], F: ["정식으로 만나는 남자, 결혼 이야기", "애매한 사이 정리, 남들 눈치"] },
  편인: ["말이 통하는 사람", "혼자 하는 짐작, 미룬 답장"],
  정인: ["받아 주는 사람, 다시 이어짐", "지난 사람 생각, 미련"],
};
/** 몸과 마음이 지쳤을 때의 뜻(병은 말하지 않는다) */
const MIND: Record<TenGod, Pair> = {
  비견: ["혼자 해내는 힘", "혼자 떠안기"],
  겁재: ["같이 할 사람", "사람에게 시달림, 욱함"],
  식신: ["잘 먹고 잘 쉼", "늘어짐, 미루기"],
  상관: ["풀리는 속말", "예민함, 말실수"],
  편재: ["바깥 활동, 활기", "벌여 놓은 일, 바쁨"],
  정재: ["규칙적인 생활", "빠듯한 일정, 돈 걱정"],
  편관: ["어려운 일을 넘기는 힘", "압박, 긴장"],
  정관: ["정돈된 하루", "눈치, 체면"],
  편인: ["혼자 쉬는 시간", "많은 생각, 얕은 잠"],
  정인: ["챙겨 주는 사람", "기대기, 지난 일 곱씹기"],
};
/** 가족을 물었을 때의 뜻 */
const HOME: Record<TenGod, Pair> = {
  비견: ["서로 편한 거리", "고집 싸움"],
  겁재: ["편들어 주는 사람", "돈 문제, 욱한 말"],
  식신: ["챙김, 같이 먹는 밥", "한쪽만 챙김"],
  상관: ["솔직한 대화", "말대꾸, 서운한 말"],
  편재: ["집에 보탬이 되는 돈", "집안에 나가는 큰돈"],
  정재: ["안정된 살림", "생활비 걱정"],
  편관: ["어려울 때 맡는 역할", "떠맡은 책임, 눈치"],
  정관: ["어른의 인정", "기대와 체면"],
  편인: ["말없이 통함", "오해, 짐작"],
  정인: ["어른의 도움", "간섭, 기대기"],
};
function meaning(topic: Concern, god: TenGod, gender: "M" | "F"): Pair {
  if (topic === "건강") return MIND[god];
  if (topic === "가족") return HOME[god];
  if (topic !== "사랑") return WORK[god];
  const v = LOVE[god];
  return Array.isArray(v) ? v : v[gender];
}
/** 물은 일과 이어진 십신이 들어온 달을 앞에 둔다(이직이면 자리·문서가 들어오는 달) */
const TOPIC_GODS: Record<Concern, TenGod[]> = {
  돈: ["편재", "정재", "식신", "상관"],
  일: ["정관", "정인", "편관", "편인"],
  사랑: ["정관", "편관", "정재", "편재", "정인"],
  방향: ["정인", "편인", "식신", "상관", "정관"],
  건강: ["정인", "편인", "식신", "비견"],
  가족: ["정인", "편인", "비견", "정재"],
};

/** 타고난 힘이 센 편·약한 편일 때, 가장 무거운 쪽에 따른 약점 */
const POWER: Record<"신강" | "신약", Partial<Record<Group, string>>> = {
  신강: { 비겁: "고집", 인성: "길어지는 생각, 먼저 못 움직임" },
  신약: { 식상: "뒷심", 재성: "한꺼번에 몰리는 돈과 일", 관성: "눈치와 책임" },
};
/** 타고난 십신 → 생활에서 드러나는 모습(낱말) */
const TRAIT: Record<TenGod, string> = {
  비견: "아쉬운 소리를 못 하고 혼자 해결하려 함",
  겁재: "지기 싫어하고 욱하면 지름, 사람에게 돈과 시간을 잘 내줌",
  식신: "느긋하고 먹고 즐기기를 좋아함, 급한 일도 미룸",
  상관: "할 말은 해야 하고 시키는 대로 못 함, 싫증을 빨리 냄",
  편재: "통이 크고 벌이기를 좋아함, 작은 돈은 안 챙김",
  정재: "알뜰하고 꼼꼼함, 손해 보는 것을 못 견딤",
  편관: "참고 떠안음, 눈치를 많이 봄, 급해져야 움직임",
  정관: "체면과 남의 평가에 신경 씀, 부탁을 거절 못 함",
  편인: "생각과 의심이 많음, 재다가 결정을 미룸",
  정인: "인정받고 싶고 기대고 싶은데 말은 못 함, 준비만 길어짐",
};
/** 월간 십신 → 남들 눈에 비치는 모습 */
const LOOKS: Record<TenGod, string> = {
  비견: "혼자서도 잘하는 사람",
  겁재: "화끈하고 지기 싫어하는 사람",
  식신: "느긋하고 잘 챙기는 사람",
  상관: "말 잘하고 당찬 사람",
  편재: "통 크고 발 넓은 사람",
  정재: "알뜰하고 빈틈없는 사람",
  편관: "묵묵히 참고 해내는 사람",
  정관: "바르고 믿음직한 사람",
  편인: "속을 잘 안 보여 주는 사람",
  정인: "착하고 얌전한 사람",
};
/** 타고난 여덟 글자에 없는 것 */
const LACK: Record<Group, string> = {
  비겁: "내 편이 없다고 느낌, 혼자 정하기를 힘들어함",
  식상: "속마음을 말로 잘 못 꺼냄, 참다가 한꺼번에 터짐",
  재성: "돈 얘기를 피함, 얼마 쓰는지 잘 모름",
  관성: "매이는 것이 불편함, 관계나 일이 어떤 상태인지 분명하지 않으면 불안함",
  인성: "쉬는 법을 모름, 힘들다는 말을 할 사람이 없다고 느낌",
};

/** 타고난 힘과 성격 두 줄 */
function natalLines(chart: ChartFacts): string[] {
  const a = analysisOf(chart);
  const { verdict, weights } = a.strength;
  const pos = a.positions.flatMap((p) => (p.tenGod ? [{ slot: p.slot, god: p.tenGod }] : []));
  const godAt = (slot: string) => pos.find((p) => p.slot === slot)!.god;
  const count = new Map<TenGod, number>();
  for (const p of pos) count.set(p.god, (count.get(p.god) ?? 0) + (p.slot === "monthBranch" ? 2.5 : 1));
  const inner = TRAIT[godAt("dayBranch")];
  const habit = [...count].sort((x, y) => y[1] - x[1]).map(([g]) => TRAIT[g]).filter((t) => t !== inner)[0];
  const have = new Set(pos.map((p) => groupOfGod(p.god)));
  const lack = (Object.keys(LACK) as Group[]).filter((g) => !have.has(g)).map((g) => LACK[g]);
  const heavy = (Object.keys(POWER[verdict]) as Group[]).sort((x, y) => weights[y] - weights[x])[0];
  return [
    `- 타고난 힘: ${verdict === "신약" ? "약한 편" : "센 편"}(일간 ${STEM_KO[stemIdx(chart.dayMaster.stem)]}${chart.dayMaster.element}). 약점: ${POWER[verdict][heavy]}`,
    `- 성격: 남들 눈에는 ${LOOKS[godAt("monthStem")]}. 속은 ${inner}.${habit ? ` 버릇은 ${habit}.` : ""}${lack.length ? ` 늘 아쉬운 것은 ${lack.join(" / ")}` : ""}`,
  ];
}

const gods = (row: { parts: Part[] }) => [...new Set(row.parts.map((p) => p.god))].join("·");
const yearText = (r: YearRow, word: string) => `${r.year}년 ${r.ganji}년(${ageKo(r.age)}) ${gods(r)}, ${word}`;
/** 해는 바뀔 때만 적는다: 2027년 11월(…), 12월(…), 2028년 2월(…) */
const monthsText = (list: MonthRow[]) =>
  list.length ? list.map((x, i) => `${list[i - 1]?.year === x.year ? "" : `${x.year}년 `}${x.month}월(${gods(x)})`).join(", ") : "뚜렷한 달 없음";

/** before: 그 제자와 앞서 나눈 말(오래된 것부터) */
export type FactsInput = { birth: MemberBirth; question: string; topics: Concern[]; now: Date; before?: Before[] };
type Before = Pick<TalkTurn, "question" | "paid" | "topics">;

/** 지금 일을 묻는 말. 앞에서 다른 해를 이야기했어도 그 해로 보지 않는다 */
const NOW = /지금|요즘|오늘|당장|(이번|다음) ?(달|주)/;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 묻는 해. 대지 않았으면 방금까지 이야기하던 앞으로 올 해를 잇는다('내년에 이직해도 돼?' 다음의 '그럼 뭐부터 해?').
 * 하루가 지난 말과 다른 고민을 이야기할 때 댄 해는 잇지 않는다. '올해'도 잇지 않는다: 연말이면 몇 달 안 남은 해보다 다음 해를 봐야 한다
 */
function threadYear(question: string, topics: Concern[], before: Before[], now: Date): number | null {
  const today = seoulDate(now);
  const year = askedYear(question, today);
  if (year !== null || NOW.test(question) || askKind(question) === "past") return year;
  for (const t of [...before].reverse()) {
    if (now.getTime() - Date.parse(t.paid) > DAY_MS || (t.topics?.length && !t.topics.some((x) => topics.includes(x)))) break;
    const said = askedYear(t.question, seoulDate(new Date(t.paid)));
    if (said !== null) return said > today.year ? said : null;
  }
  return null;
}

/** 지시문에 넣을 재료와 손님의 만 나이. 명식 표는 넣지 않는다(쓸 말만 남겨 사주 말이 새지 않고 값도 싸다) */
export function readingFacts({ birth, question, topics: given, now, before = [] }: FactsInput): { text: string; age: number } {
  const topics: Concern[] = given.length ? given : ["방향"];
  const today = seoulDate(now);
  const chart = computeChart(birthInput(birth, now));

  const past = yearRows(chart, today.year - 10, today.year - 1).filter((r) => r.age >= 7);
  const next = yearRows(chart, today.year, today.year + 4);
  const good = pick(past, 1, 3, 2);
  const bad = pick(past, -1, 3, 1).filter((r) => r.score <= -1);
  const best = [...past].sort((x, y) => y.score - x.score)[0];
  const ahead = pick(next, 1, 2, 2);
  const was = (r: YearRow) => (r === best ? "가장 좋았던 해" : good.includes(r) ? "좋았던 해" : bad.includes(r) ? "힘들었던 해" : "반반");
  const willBe = (r: YearRow) => (ahead.includes(r) && r.score > 0 ? "좋은 해" : r.score <= -2 ? "힘든 해" : r.score >= 2 ? "괜찮은 해" : "반반");

  // 볼 해: 질문이 콕 집은 해나 방금까지 이야기하던 해. 없으면 지금 해, 10월부터는 다음 해(남은 달이 석 달뿐이다). 지난 일을 물었으면 정하지 않는다
  const asked = threadYear(question, given, before, now);
  const base = asked ?? (askKind(question) === "past" ? null : today.month >= 10 ? today.year + 1 : today.year);
  const known = [...past, ...next].find((r) => r.year === base);
  const far = base !== null && !known && base >= (chart.birthYear ?? 0) && base <= today.year + 30 ? yearRows(chart, base, base)[0] : undefined;
  const focus = known ?? far;

  // 앞으로 올 달: 며칠 안 남은 달은 빼고 열두 달. 올해·내년·내후년을 콕 집어 물었으면 그해의 달만
  const left = new Date(Date.UTC(today.year, today.month, 0)).getUTCDate() - today.day;
  const from = today.year * 12 + today.month + (left <= 5 ? 1 : 0);
  const coming = monthRows(birth, asked === today.year + 2 ? today.year + 1 : today.year).filter((m) => m.year * 12 + m.month >= from);
  const inYear = coming.filter((m) => m.year === asked);
  const months = inYear.length >= 3 ? inYear : coming.slice(0, 12);
  const bonus = (row: MonthRow) => row.parts.filter((p) => topics.some((t) => TOPIC_GODS[t].includes(p.god))).length;
  const inOrder = (list: MonthRow[]) => months.filter((m) => list.includes(m));
  const up = months.filter((x) => x.score >= 2);
  const goodMonths = inOrder((up.length ? up : months.filter((x) => x.score > 0)).sort((x, y) => y.score + bonus(y) - x.score - bonus(x)).slice(0, 3));
  const badMonths = inOrder(months.filter((x) => x.score <= -2).sort((x, y) => x.score - y.score).slice(0, 3));
  const moving = (topic: Concern) => months.filter((m) => m.parts.some((p) => concernGroups(topic, chart.gender).includes(groupOfGod(p.god)))).slice(0, 3);

  const words = (god: TenGod) => {
    const pairs = topics.map((t) => meaning(t, god, chart.gender)).filter((x, i, all) => all.indexOf(x) === i);
    return `${pairs.map((x) => x[0]).join(", ")} | ${pairs.map((x) => x[1]).join(", ")}`;
  };
  const weekday = "일월화수목금토"[new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay()];

  const text = [
    "[풀이 재료] (계산값이다. 여기 없는 해·달·나이·사주 말은 쓰지 않는다)",
    `- 지금: ${today.year}년 ${today.month}월 ${today.day}일 ${weekday}요일${left <= 7 ? `, 이 달은 ${left}일 남음` : ""}. 손님이 말하는 올해는 ${today.year}년, 내년은 ${today.year + 1}년, 작년은 ${today.year - 1}년이다`,
    `- 손님: ${ageKo(chart.age)} ${chart.gender === "M" ? "남자" : "여자"}`,
    ...natalLines(chart),
    ...(focus ? [`- 볼 해: ${yearText(focus, focus.year < today.year ? (past.includes(focus) ? was(focus) : focus.score >= 2 ? "좋았던 해" : focus.score <= -1 ? "힘들었던 해" : "반반") : willBe(focus))}`] : []),
    `- 앞으로 잘 풀리는 달: ${monthsText(goodMonths)}`,
    `- 앞으로 조심할 달: ${monthsText(badMonths)}`,
    `- 앞으로 물은 일이 생기기 쉬운 달: ${topics.map((t) => (topics.length > 1 ? `${CONCERN_WORD[t]} ` : "") + monthsText(moving(t))).join(" / ")} ('연락 올까', '언제 생겨'처럼 일이 생기는 때를 물었을 때만 말한다)`,
    `- 지금 해부터: ${next.filter((r) => r !== focus).map((r) => yearText(r, willBe(r))).join(" | ")}`,
    `- 지나온 해: ${past.filter((r) => r !== focus).map((r) => yearText(r, was(r))).join(" | ")}`,
    "- 사주 말의 뜻(앞은 좋은 해·달일 때, 뒤는 힘들거나 조심할 해·달일 때):",
    ...(Object.keys(WORK) as TenGod[]).map((g) => `  ${g} = ${words(g)}`),
  ].join("\n");
  return { text, age: chart.age };
}
