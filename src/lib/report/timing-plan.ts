/**
 * 시기 배정표 — 리포트 전체의 달·연도 언급을 코드가 미리 정한다. AI는 배정받은 것만 쓴다. AI 호출 0회.
 *
 * 달(구체적인 ○년 ○월):
 *   복기·신년운 / 질문 답 / 질문 분야 장 1개 / 연애·결혼 장(각 장 점수로 고른 최대 2개) / 편지(질문 시기 달만).
 *   그 밖의 장은 달을 쓰지 않는다. 분야 간 같은 달 중복 금지(복기·신년운의 열두 달 블록만 예외).
 *   달 후보는 신년의 좋은 달·다지기 달(움직임 큰 달 제외)에서만 고른다.
 * 미래 연도(신년 다음 해부터 3년):
 *   장마다 그 분야 점수가 높은 연도 최대 2개, 같은 미래 연도는 최대 3개 장(대운 장은 연 단위 흐름이라 제외),
 *   리포트 전체 6회 이상 · 세 해 모두 한 번 이상.
 * 규칙 문서: docs/PLAN-rewrite.md 9-3.
 */
import { ageTurningInYear } from "../saju/age";
import { analysisOf } from "../saju/analysis/chart-analysis";
import type { ChapterId } from "../saju/analysis";
import { FIELD_W, fieldLabel, type FieldId, type YearFieldRow } from "../saju/analysis/fields";
import { groupOfGod } from "../saju/analysis/tables";
import { fieldPolarityOf } from "./year-tone";
import type { ChartFacts } from "../saju/compute";
import { buildFixedCoreMonths, daewoonChangeYms, isCandidateTag, pastYmsOf, planQuestionTimingForChart } from "../saju/month-scores";
import { fieldChapterOf, hasQuestion, questionTypeOf } from "./topic-policy";

export const FUTURE_CHAPTER_CAP = 3;
export const FUTURE_MIN_MENTIONS = 6;
export const LETTER_MONTHS_MAX = 3;
/** 연도 배정에서 둘째 해를 붙이는 최소 점수 */
const GOOD_MIN = 6;
const NEG_FLAGS = new Set(["충", "삼형", "형", "기신 과다", "변동", "갈등 주의", "감당 부담"]);

/** 분야 장 → 점수를 매기는 분야 */
const CHAPTER_FIELD: Partial<Record<ChapterId, FieldId>> = {
  money: "money",
  career: "work",
  love: "bond",
  marriage: "marriage",
  health: "health",
  people: "people",
};
const FUTURE_CHAPTERS: ChapterId[] = ["money", "career", "love", "marriage", "health", "people"];

export type ChapterTiming = {
  /** 이 장이 구체적으로 말할 수 있는 달(ym) */
  months: string[];
  monthBasis: string;
  /** 이 장이 말할 수 있는 미래 연도(신년 다음 해부터) */
  futureYears: number[];
  futureBasis: string;
  /** 배정한 해마다 말하는 방향: good(기회·좋은 해), caution(실제 부정 신호가 있는 해), steady */
  futureNotes?: Record<number, FuturePolarity>;
  /** 질문 장의 2028년 이후 전망 1개(점수가 평평하면 다음 재성·관성 대운이 시작되는 연도, 2030년 뒤일 수 있다) */
  outlook?: { year: number; basis: string };
  /** 자녀 질문 전용: 자녀 인연이 밝아지는 해(점수 기준 이상일 때만)와 가족 계획을 함께 그리기 좋은 해(부부·가정 점수 1위) */
  childPlan?: { childYear: number | null; familyYear: number | null };
};
export type FuturePolarity = "good" | "caution" | "steady";

export type TimingPlan = {
  married: boolean;
  /** 질문 분류에 해당하는 분야 장(없으면 null) */
  questionChapter: ChapterId | null;
  /** 질문 시기 결론 달: 최적 + 차선(최대 3) */
  questionMonths: string[];
  chapters: Record<ChapterId, ChapterTiming>;
  /** 리포트 해(복기·신년)와 이후 3년의 분야 점수 요약 */
  years: YearFieldRow[];
  /** 편지 끝에서 기대하는 해와 그해 대표 분야 */
  letter: { year: number; fields: FieldId[] };
  /** 결혼·가정 장 연도 배정(허용 연도 안에서만) */
  marriage: {
    /** 미혼: 결혼 상대를 만나는 해(1~2) */
    meetYears: number[];
    /** 미혼: 결혼으로 이어지는 해(1~2) */
    marryYears: number[];
    /** 기혼: 갈등 주의 해(0~2) */
    cautionYears: number[];
    /** 자녀 인연이 선명해지는 해(1~2) */
    childYears: number[];
  };
  /** 대운 장이 연 단위로 짚을 수 있는 해 */
  daewoonYears: number[];
  /** 미래 연도별 언급 장 수(대운 장·편지 제외) */
  futureCount: Record<number, number>;
  futureMentions: number;
};

const ALL_CHAPTERS: ChapterId[] = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"];


/** 본문의 연도별 나이는 이 함수 하나에서만 가져온다: 그 해 생일이 지난 뒤의 만 나이(연도 − 출생 연도). 규칙은 saju/age.ts */
export function ageInYear(chart: ChartFacts, year: number): number {
  return ageTurningInYear(chart, year);
}

/** 대운이 시작되는 해면 "2033년 6월"처럼 연월(나이 없이), 아니면 null */
export function daewoonStartLabel(chart: ChartFacts, year: number): string | null {
  const d = chart.daewoon.find((x) => Number((x.startDate ?? `${x.startYear}`).slice(0, 4)) === year);
  if (!d) return null;
  return d.startDate ? `${year}년 ${Number(d.startDate.slice(5, 7))}월` : `${year}년`;
}

/** 후보 달 순위: 분야 점수 → 좋은 달 먼저 → 이른 달 */
function rankMonths(chart: ChartFacts, field: FieldId, exclude: ReadonlySet<string>): string[] {
  const a = analysisOf(chart);
  const main = chart.yearRoles.main;
  const change = new Set(daewoonChangeYms(chart));
  const past = new Set(pastYmsOf(chart)); // 결제일 이전 달은 후보가 아니다
  return a.monthTags
    .filter((t) => t.ym.startsWith(`${main}-`) && isCandidateTag(t.tag) && !t.moving && !exclude.has(t.ym) && !change.has(t.ym) && !past.has(t.ym))
    .map((t) => ({ t, sc: a.monthFields.find((m) => m.ym === t.ym)!.scores[field].score }))
    .sort((x, y) => y.sc - x.sc || y.t.star - x.t.star || x.t.ym.localeCompare(y.t.ym))
    .map((x) => x.t.ym);
}

export function buildTimingPlan(chart: ChartFacts): TimingPlan {
  const a = analysisOf(chart);
  const married = chart.maritalStatus === "married";
  const main = chart.yearRoles.main;
  const review = chart.yearRoles.review;
  const qChapter = hasQuestion(chart) ? fieldChapterOf(chart) : null;

  const months = buildFixedCoreMonths(chart);
  const timing = planQuestionTimingForChart(chart, months, daewoonChangeYms(chart));
  const questionMonths = hasQuestion(chart) ? ([timing.best, ...timing.second].filter(Boolean) as string[]).slice(0, LETTER_MONTHS_MAX) : [];

  const chapters = Object.fromEntries(
    ALL_CHAPTERS.map((c) => [c, { months: [], monthBasis: "", futureYears: [], futureBasis: "", futureNotes: {} } as ChapterTiming]),
  ) as Record<ChapterId, ChapterTiming>;

  // ---- 달
  chapters.threeYears.months = a.monthTags.map((t) => t.ym);
  chapters.threeYears.monthBasis = "months:threeYears(열두 달 블록·본문)";
  if (hasQuestion(chart)) {
    chapters.answer.months = questionMonths;
    chapters.answer.monthBasis = "months:question-timing";
    chapters.futureLetters.months = questionMonths;
    chapters.futureLetters.monthBasis = "months:question-timing(편지는 질문 시기 달만, 최대 3번)";
  }
  // 질문 시기 달은 질문 장·편지가 쓴다. 질문과 같은 분야 장에는 달을 배정하지 않는다
  // (분야 장이 따로 고른 달이 질문 장의 달과 엇갈려 장끼리 모순되던 문제: 그 장은 구조·습관 중심, 시기는 연 단위만).
  // 연애·결혼 장의 달은 질문 달과 겹치지 않게 번갈아 고른다.
  const used = new Set<string>(questionMonths);
  const own: ("love" | "marriage")[] = [];
  for (const chapter of ["love", "marriage"] as const) {
    if (chapter === qChapter) {
      chapters[chapter].monthBasis = "months:none(질문과 같은 분야 장: 달은 질문 장이 맡는다)";
      continue;
    }
    own.push(chapter);
    chapters[chapter].monthBasis = `months:field:${chapter === "love" ? "bond" : "marriage"}`;
  }
  if (qChapter && qChapter !== "love" && qChapter !== "marriage" && CHAPTER_FIELD[qChapter]) {
    chapters[qChapter].monthBasis = "months:none(질문과 같은 분야 장: 달은 질문 장이 맡는다)";
  }
  // 후보가 모자라도 두 장이 한 달씩은 갖도록 번갈아 고른다(연애 1 → 결혼 1 → 결혼 2)
  for (let round = 0; round < 2; round++) {
    for (const chapter of own) {
      if (round === 1 && chapter === "love") continue; // 연애 장의 달은 1개
      const field: FieldId = chapter === "love" ? "bond" : "marriage";
      const next = rankMonths(chart, field, used)[0];
      if (!next) continue;
      used.add(next);
      chapters[chapter].months = [...chapters[chapter].months, next].sort();
    }
  }

  // ---- 미래 연도 (신년 다음 해부터 3년)
  // 건강 점수 방향: 높을수록 탈이 적다(좋음). 낮고 충·삼형·형·기신 과다 표시가 붙은 해가 "위험 신호가 있는 해"다.
  const rows = a.years;
  const future = rows.filter((r) => r.year > main);
  const futYears = future.map((r) => r.year);
  const letterYear = main + 1;
  const letterFields = rows.find((r) => r.year === letterYear)?.top ?? [];
  const rowOf = (y: number) => rows.find((r) => r.year === y)!;
  const sc = (f: FieldId, y: number) => rowOf(y).scores[f].score;
  const NEG_FLAGS = new Set(["충", "삼형", "형", "기신 과다", "변동", "갈등 주의", "감당 부담"]);
  const negOf = (f: FieldId, y: number) => rowOf(y).scores[f].flags.some((x) => NEG_FLAGS.has(x));
  /** 점수가 높은 해는 good, 실제 부정 신호가 있는 해는 caution, 그 밖은 steady */
  const polOf = (f: FieldId, y: number): FuturePolarity => (negOf(f, y) && sc(f, y) < FIELD_W.base[f] + 1.5 ? "caution" : sc(f, y) >= GOOD_MIN ? "good" : "steady");
  const cap = new Map<number, number>(futYears.map((y) => [y, 0]));
  const FUTURE_SLOT: ChapterId[] = [...FUTURE_CHAPTERS, "answer"];
  const assigned = new Map<ChapterId, number[]>(FUTURE_SLOT.map((c) => [c, []]));
  const notes = new Map<ChapterId, Record<number, FuturePolarity>>(FUTURE_SLOT.map((c) => [c, {}]));
  const room = (c: ChapterId, y: number) => assigned.get(c)!.length < (c === "marriage" && !married ? 3 : 2) && !assigned.get(c)!.includes(y) && (cap.get(y) ?? 0) < FUTURE_CHAPTER_CAP && futYears.includes(y);
  const put = (c: ChapterId, y: number, pol: FuturePolarity) => {
    assigned.get(c)!.push(y);
    notes.get(c)![y] = pol;
    cap.set(y, (cap.get(y) ?? 0) + 1);
  };
  const allYears = [main, ...futYears];

  // 1) 연애·결혼: 결혼 여부별로 해를 정한다
  const mar = { meetYears: [] as number[], marryYears: [] as number[], cautionYears: [] as number[], childYears: [] as number[] };
  if (!married) {
    // 연애 장 = 만나는 해(인연 점수 1위). 결혼 장 = 결혼으로 이어지는 해(만나는 해와 같거나 뒤, 점수 차 1.5 이내면 다른 해 우선)
    const meetOrder = [...allYears].sort((x, y) => sc("bond", y) - sc("bond", x) || x - y);
    let meet = meetOrder[0];
    let marry = meet;
    for (const m of meetOrder) {
      const cands = allYears.filter((y) => y >= m).sort((x, y) => sc("marriage", y) - sc("marriage", x) || x - y);
      let pick = cands[0];
      if (pick === m) {
        // 점수 차가 1.5 이내면 다른 해를 우선하고, 그래도 같으면(목록이 똑같으면 안 된다) 뒤의 해 중 가장 높은 해
        const near = cands.find((y) => y > m && sc("marriage", y) >= sc("marriage", m) - 1.5);
        const later = cands.find((y) => y > m);
        pick = near ?? later ?? m;
      }
      meet = m;
      marry = pick;
      if (pick !== m) break;
    }
    mar.meetYears = [meet];
    mar.marryYears = [marry];
    if (meet > main) put("love", meet, "good");
    if (marry > main) put("marriage", marry, "good");
    // 결혼 장은 만나는 해를 한 번 짚고 결혼으로 이어지는 해까지 한 흐름으로 말한다(연애 장과 같은 해를 결혼 장의 배정으로도 센다)
    if (meet > main && room("marriage", meet)) put("marriage", meet, "good");
  } else {
    // 부부 애정운에도 좋은 해 1개, 부부·가정운은 갈등 주의 해(실제 신호가 있는 해)
    const best = [...futYears].sort((x, y) => sc("bond", y) - sc("bond", x) || x - y)[0];
    if (best != null) put("love", best, "good");
    const caution = allYears.filter((y) => negOf("marriage", y) || negOf("bond", y)).sort((x, y) => sc("marriage", x) - sc("marriage", y) || x - y)[0];
    if (caution != null) {
      mar.cautionYears = [caution];
      if (caution > main) put("marriage", caution, "caution");
    }
  }
  // 자녀 시기: 2028~2030 중 자녀 점수가 가장 높은 해를 확신 있게 짚는다(기준 점수 미달이어도 짚는다)
  {
    const best = [...futYears].sort((x, y) => sc("child", y) - sc("child", x) || x - y)[0];
    if (best != null) {
      if (assigned.get("marriage")!.includes(best) || room("marriage", best)) {
        if (!assigned.get("marriage")!.includes(best)) put("marriage", best, "good");
        mar.childYears = [best];
      }
    }
  }

  // 2) 질문 장: 질문 분야의 2028년 이후 전망 1개(점수가 평평하면 다음 재성·관성 대운이 시작되는 연도)
  let outlook: { year: number; basis: string } | null = null;
  let childPlan: { childYear: number | null; familyYear: number | null } | undefined;
  const qField = qChapter ? CHAPTER_FIELD[qChapter] : undefined;
  const isChildQ = hasQuestion(chart) && questionTypeOf(chart) === "child";
  if (isChildQ) {
    // 부부·가정 점수 1위 해는 분야 장(부부·가정운)의 본래 주제라 질문 장에는 배정하지 않는다
    const familyYear: number | null = null;
    const childYear = [...futYears].sort((x, y) => sc("child", y) - sc("child", x) || x - y)[0] ?? null;
    // 질문 장은 반드시 구체적인 답을 낸다: 같은 해 장 수 상한(cap)에 걸려도 질문 장의 해는 배정한다
    for (const y of [childYear, familyYear]) {
      if (y == null || assigned.get("answer")!.includes(y)) continue;
      if (room("answer", y)) put("answer", y, "good");
      else {
        assigned.get("answer")!.push(y);
        notes.get("answer")![y] = "good";
      }
    }
    childPlan = { childYear, familyYear };
  }
  if (qField && qChapter && !isChildQ) {
    const spread = Math.max(...futYears.map((y) => sc(qField, y))) - Math.min(...futYears.map((y) => sc(qField, y)));
    const group = qField === "money" ? "재성" : qField === "work" ? "관성" : null;
    const daeunYear = group
      ? a.daeun.find((d) => d.startYear > main && (groupOfGod(d.stemGod) === group || groupOfGod(d.branchGod) === group))?.startYear
      : undefined;
    if (spread < 1 && daeunYear != null) {
      outlook = { year: daeunYear, basis: `daewoon:${group}` };
      if (futYears.includes(daeunYear) && room("answer", daeunYear)) put("answer", daeunYear, "good");
    } else {
      const bestY = [...futYears].sort((x, y) => sc(qField, y) - sc(qField, x) || x - y)[0];
      // 질문 장은 반드시 구체적인 답을 낸다: 신호가 약해도 가장 높은 해를 전망으로 쓴다
      if (bestY != null) {
        outlook = { year: bestY, basis: `years:field:${qField}` };
        if (room("answer", bestY)) put("answer", bestY, polOf(qField, bestY));
      }
    }
  }

  // 3) 건강: 위험 신호가 있는 해 1개 + 습관 만들기 좋은 해 1개
  {
    const risk = [...futYears].filter((y) => negOf("health", y)).sort((x, y) => sc("health", x) - sc("health", y) || x - y)[0];
    if (risk != null && room("health", risk)) put("health", risk, "caution");
    const habit = [...futYears].filter((y) => y !== risk).sort((x, y) => sc("health", y) - sc("health", x) || x - y)[0];
    if (habit != null && room("health", habit)) put("health", habit, "good");
  }

  // 4) 나머지 분야 장: (분야, 연도) 쌍을 점수 높은 순으로. 점수가 낮을 뿐인 해는 배정하지 않는다
  const GEN: ChapterId[] = ["money", "career", "people"];
  const pairs = GEN.flatMap((c) => futYears.map((y) => ({ c, y, f: CHAPTER_FIELD[c]!, s: sc(CHAPTER_FIELD[c]!, y) }))).sort((x, y) => y.s - x.s || x.y - y.y || GEN.indexOf(x.c) - GEN.indexOf(y.c));
  for (const x of pairs) if (x.s >= GOOD_MIN && room(x.c, x.y)) put(x.c, x.y, "good");
  // 세 해가 모두 한 번 이상: 비어 있는 해는 그 해 점수가 가장 높은 쌍(기준 점수 이상 또는 실제 부정 신호)이 맡는다
  const mentions = () => [...cap.values()].reduce((n, v) => n + v, 0) + (futYears.includes(letterYear) ? 1 : 0);
  for (const y of futYears) {
    if ((cap.get(y) ?? 0) > 0 || y === letterYear) continue;
    const best = pairs.find((x) => x.y === y && room(x.c, x.y) && polOf(x.f, x.y) !== "steady");
    if (best) put(best.c, best.y, polOf(best.f, best.y));
  }
  // 합계 6회 미만이면 기준 점수 이상이거나 실제 부정 신호가 있는 쌍으로 채운다
  // (기회도 주의도 아닌 해는 배정하지 않는다. 모자라면 점수 높은 다른 분야 장에서 채운다)
  const fillPairs = [...GEN, "health" as ChapterId].flatMap((c) => futYears.map((y) => ({ c, y, f: CHAPTER_FIELD[c]!, s: sc(CHAPTER_FIELD[c]!, y) }))).sort((x, y) => y.s - x.s || x.y - y.y);
  for (const x of fillPairs) {
    if (mentions() >= FUTURE_MIN_MENTIONS) break;
    if (room(x.c, x.y) && polOf(x.f, x.y) !== "steady") put(x.c, x.y, polOf(x.f, x.y));
  }

  // 질문 장이 상한을 넘겨 해를 가져갔으면, 같은 해를 받은 다른 장(연애·결혼 제외) 중 그 분야 점수가 가장 낮은 장에서 뺀다(같은 해 최대 3개 장)
  for (const y of futYears) {
    const holders = () => FUTURE_SLOT.filter((c) => assigned.get(c)!.includes(y));
    while (holders().length > FUTURE_CHAPTER_CAP) {
      const cand = holders()
        .filter((c) => c !== "answer" && c !== "love" && c !== "marriage")
        .sort((x, z) => sc(CHAPTER_FIELD[x]!, y) - sc(CHAPTER_FIELD[z]!, y));
      if (!cand.length) break;
      const drop = cand[0];
      assigned.set(drop, assigned.get(drop)!.filter((v) => v !== y));
      delete notes.get(drop)![y];
    }
  }

  for (const c of FUTURE_SLOT) {
    chapters[c].futureYears = [...assigned.get(c)!].sort();
    // 같은 해를 장마다 정반대로 말하지 않게: 연도 요약(year-tone)이 그 분야를 반대 방향으로 정했으면 장의 방향을 요약에 맞춘다(good↔caution만. 연애·결혼은 만나는 해 배정이 따로 있어 제외)
    const fld = CHAPTER_FIELD[c];
    if (fld && c !== "answer" && c !== "love" && c !== "marriage") {
      for (const y of Object.keys(notes.get(c)!).map(Number)) {
        const p = fieldPolarityOf(chart, fld, y);
        const cur = notes.get(c)![y];
        if (p && p !== "steady" && cur !== "steady" && p !== cur) notes.get(c)![y] = p;
      }
    }
    chapters[c].futureNotes = notes.get(c)!;
    chapters[c].futureBasis = c === "answer" ? "years:question-outlook" : `years:field:${CHAPTER_FIELD[c]}`;
  }
  if (outlook) chapters.answer.outlook = outlook;
  if (childPlan) chapters.answer.childPlan = childPlan;
  chapters.futureLetters.futureYears = future.some((r) => r.year === letterYear) ? [letterYear] : [];
  chapters.futureLetters.futureBasis = "years:letter(신년 다음 해 대표 분야)";
  const marriage = mar;

  // 질문 분야 장은 질문 장이 짚은 해(질문 주제의 해)를 받지 않는다: 그 장 본래 주제의 점수로 고른 다른 해만
  if (hasQuestion(chart) && qChapter && qChapter !== "love" && qChapter !== "marriage" || (isChildQ && qChapter === "marriage")) {
    const ay = new Set(chapters.answer.futureYears);
    const c = qChapter as ChapterId;
    chapters[c].futureYears = chapters[c].futureYears.filter((y) => !ay.has(y));
    for (const y of ay) delete chapters[c].futureNotes?.[y];
    if (isChildQ) {
      const cy = chapters.answer.childPlan?.childYear;
      mar.childYears = [];
      mar.meetYears = mar.meetYears.filter((y) => y !== cy);
      mar.marryYears = mar.marryYears.filter((y) => y !== cy);
    }
  }

  chapters.daewoon.futureYears = future.map((r) => r.year);
  chapters.daewoon.futureBasis = "years:daewoon-flow(연 단위 흐름, 개수 제한 제외)";

  const futureCount: Record<number, number> = {};
  for (const r of future) futureCount[r.year] = 0;
  // 같은 해 3개 장 상한에서는 대운 장과 편지를 뺀다
  for (const c of [...FUTURE_CHAPTERS, "answer" as ChapterId]) for (const y of chapters[c].futureYears) futureCount[y] = (futureCount[y] ?? 0) + 1;
  const futureMentions = Object.values(futureCount).reduce((s, n) => s + n, 0) + chapters.futureLetters.futureYears.length;

  return {
    married,
    questionChapter: qChapter,
    questionMonths,
    chapters,
    years: rows,
    letter: { year: letterYear, fields: letterFields },
    marriage,
    daewoonYears: rows.filter((r) => r.year >= review).map((r) => r.year),
    futureCount,
    futureMentions,
  };
}

/** 장 id → 분야 이름(기혼 여부에 따라) */
export function chapterFieldLabel(chapter: ChapterId, married: boolean): string | null {
  const f = CHAPTER_FIELD[chapter];
  return f ? fieldLabel(f, married) : null;
}

/** 한 분야의 한 해 방향(good/caution/steady). 배정 여부와 상관없이 엔진 점수만으로 정한다 */
export function yearPolarity(plan: TimingPlan, f: FieldId, y: number): FuturePolarity | null {
  const row = plan.years.find((r) => r.year === y);
  if (!row) return null;
  const sc = row.scores[f].score;
  const neg = row.scores[f].flags.some((x) => NEG_FLAGS.has(x));
  return neg && sc < FIELD_W.base[f] + 1.5 ? "caution" : sc >= GOOD_MIN ? "good" : "steady";
}
