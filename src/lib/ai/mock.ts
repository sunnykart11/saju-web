import { questionTypeOf } from "../report/topic-policy";
import { intentOpening, isPregnantQuestion, parseQuestionIntent, questionFocusFor } from "../report/question-intent";
import { mainYearMonthYms } from "../report/facts";
import type { ThreeYearsData } from "../report/three-years";
import type { ChartFacts } from "../saju/compute";
import { NO_ADVICE_SECTION_IDS, NO_EVIDENCE_SECTION_IDS } from "../report/briefs";
import { firstSentences, materialsForJob } from "../report/materials";
import { agePhraseOf, futureYearLine, heavyMonthText, letterHopeLine, monthLifeList, monthLifeText, yearFlowLine, yearLifeText } from "../report/life-language";
import { buildTimingPlan, daewoonStartLabel } from "../report/timing-plan";
import type { ChapterId } from "../saju/analysis";
import type { FieldId } from "../saju/analysis/fields";
import { buildFixedCoreMonths } from "../saju/month-scores";
import { findLowestEnergyMonth, sectionTitle } from "../saju/preview";
import { outlineFor } from "./section-outlines";
import { sectionMarker } from "./section-markers";
import type { SectionJob } from "./sections";
import type { CoreInsight } from "./types";

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** 장별 1~3초 지연 (jobId 해시로 결정적). MOCK_AI_FAST=1 이면 즉시. */
export function mockDelayMs(seed: string): number {
  if (process.env.MOCK_AI_FAST === "1" || process.env.MOCK_AI_FAST === "true") return 0;
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return 1000 + (h % 2001);
}

function clampScore(n: number): 1 | 2 | 3 | 4 | 5 {
  return Math.max(1, Math.min(5, Math.round(n))) as 1 | 2 | 3 | 4 | 5;
}

export async function mockCoreInsight(chart: ChartFacts): Promise<CoreInsight> {
  await sleep(mockDelayMs(`core:${chart.ilju}`));
  const months = buildFixedCoreMonths(chart);

  const peak = [...months].sort((a, b) => b.score - a.score || a.ym.localeCompare(b.ym))[0];
  const caution = months.filter((m) => m.tag === "주의").map((m) => m.ym);

  return {
    oneLine: `${chart.ilju} 일주의 너, ${chart.concern} 고민이 사주에 그대로 드러나.`,
    keywords: [chart.ilju, chart.dayMaster.element, chart.concern],
    strength:
      chart.missingElements.length >= 2
        ? "weak"
        : chart.excessElements.length >= 2
          ? "strong"
          : "balanced",
    usefulElement: chart.usefulElement,
    yearThemes: chart.yearly.map((y, i) => ({
      year: y.year,
      keyword: i === 0 ? "정리와 복기" : "자리 잡기",
      score: clampScore(3 + (i % 3)),
    })),
    months,
    peakMoneyYm: peak?.ym ?? months[0]?.ym ?? `${chart.yearRoles.main}-03`,
    cautionYms: caution,
    questionTiming: `${chart.concern} 최적 ${chart.yearRoles.main}년 4월 전후, 차선 6~7월, 8월 결정 금지`,
    luckyColor: chart.gaewoon.colors[0] ?? "남색",
    luckyNumber: chart.gaewoon.numbers[0] ?? 1,
    luckyDirection: chart.gaewoon.directions[0] ?? "북쪽",
  };
}

export async function mockThreeYearsDelay(chart: ChartFacts): Promise<void> {
  await sleep(mockDelayMs(`section:threeYears:${chart.ilju}`));
}

/** MOCK: threeYears JSON 자리 (제목·달 이름·별점·근거는 코드가 조립). 문장은 생활 언어 재료의 뜻을 그대로 쓴다 */
export function mockThreeYearsData(chart: ChartFacts): ThreeYearsData {
  const part = (text: string) => ({
    text: text || "이 시기는 큰 부딪힘 없이 흘러가는 흐름이야.",
    evidence: "",
    advice: "큰 결정은 좋은 달에 몰아서 하고, 움직임이 큰 달에는 일정을 느슨하게 잡아.",
  });
  const heavyM = findLowestEnergyMonth(chart);
  const heavyYm = `${chart.yearRoles.review}-${String(heavyM).padStart(2, "0")}`;
  const lives = new Map(monthLifeList(chart).map((m) => [m.ym, m]));
  return {
    oneLine: `${chart.yearRoles.review}년은 정리, ${chart.yearRoles.main}년은 자리를 잡는 해가 돼.`,
    review: part(yearLifeText(chart, chart.yearRoles.review)),
    reviewHeavy: part(`${chart.yearRoles.review}년 ${heavyM}월에는 ${heavyMonthText(chart, heavyYm)}`),
    main: part(yearLifeText(chart, chart.yearRoles.main)),
    months: mainYearMonthYms(chart).map((ym) => ({ ym, text: monthLifeText(lives.get(ym)!) })),
    monthsAdvice: "큰 결정은 좋은 달에 몰아서 하고, 움직임이 큰 달에는 일정을 느슨하게 잡아.",
    summary: part(`두 해를 이어 보면 ${chart.yearRoles.review}년의 정리가 ${chart.yearRoles.main}년의 자리 잡기로 이어져.`),
  };
}

const MOCK_ADVICE = "✅ 아씨의 한마디: 조급해하지 말고, 네 템포로 한 가지만 골라 실행해.";

/** 근거 한 개를 문단으로: 뜻은 그대로, 문장 앞에 짧은 연결어를 붙인다(MOCK 전용) */
function mockParagraph(plain: string, i: number, chapter = ""): string {
  const leads = ["", "특히 ", "여기서 눈여겨볼 건 ", "이어서 보면 "];
  const sents = plain.split(/(?<=[.!?])\s+/);
  return sents.map((x, k) => (k === 0 && /^\d{4}년/.test(x) ? (chapter && chapter !== "intro" ? x.replace("무렵", "즈음") : x) : k === 0 ? `${leads[i % leads.length]}${x}` : x)).join(" ");
}

/** MOCK: 편지는 한 통 — 아씨 말대로 산 신년을 돌아보는 고마움·응원, 질문 시기 달은 최대 3번, 마지막은 다음 해 대표 분야 기대 */
function mockLetter(chart: ChartFacts): string {
  const plan = buildTimingPlan(chart);
  const main = chart.yearRoles.main;
  const payY = Number(chart.asOf.slice(0, 4));
  const payM = Number(chart.asOf.slice(5, 7));
  const ym = (v: string) => `${v.slice(0, 4)}년 ${Number(v.slice(5, 7))}월`;
  const q = plan.questionMonths;
  const body = [
    `${main}년 12월 31일의 내가 ${payY}년 ${payM}월의 나에게 편지를 써.`,
    "아씨가 일러 준 대로 한 해를 살고 나니, 가장 먼저 떠오르는 건 고마운 마음이야.",
    q[0] ? `${ym(q[0])}에 미뤄 둔 일을 하나 움직였는데, 그 선택이 한 해의 방향을 잡아 줬어.` : "작은 일 하나를 먼저 움직였는데, 그 선택이 한 해의 방향을 잡아 줬어.",
    q[1] ? `${ym(q[1])}에는 서두르지 않고 한 번 더 확인했고, 그 덕에 마음이 흔들리지 않았어.` : "서두르지 않고 한 번 더 확인한 덕에 마음이 흔들리지 않았어.",
    "조급해하던 그때의 나를 믿고 기다려 준 것도 고마워. 사람들 사이에서 믿음이 쌓였고, 내 속도로 걸어도 괜찮다는 걸 알게 됐어.",
    "지금의 나도 충분히 잘하고 있으니 마음 편히 한 걸음씩 가 줘. 늘 응원하고 있을게.",
    `${letterHopeLine(chart, plan.letter.year, plan.letter.fields)}. 그 기대를 안고 이 편지를 마칠게.`,
  ];
  return body.join("\n\n");
}

/** MOCK: 시기 배정표에서 이 장이 말할 수 있는 달·미래 연도 문장(배정된 것만) */
function mockPlanSentences(chart: ChartFacts, id: ChapterId): string[] {
  const plan = buildTimingPlan(chart);
  const t = plan.chapters[id];
  const out: string[] = [];
  const ym = (v: string) => `${v.slice(0, 4)}년 ${Number(v.slice(5, 7))}월`;
  const field: Partial<Record<ChapterId, FieldId>> = { money: "money", career: "work", love: "bond", marriage: "marriage", health: "health", people: "people" };
  const f = field[id];
  if (id === "answer" && t.childPlan && !isPregnantQuestion(chart.question, chart.concern)) {
    if (t.months.length) out.push(`부부가 계획을 이야기하기 좋은 달은 ${t.months.map(ym).join("과 ")}이야.`);
    const cp = t.childPlan;
    out.push(cp.childYear != null ? `${cp.childYear}년은 자녀 인연이 들어오는 해가 돼.` : "");
    if (cp.familyYear != null) out.push(`${cp.familyYear}년은 가족 계획을 함께 그리기 좋은 해가 돼.`);
  } else if (id === "answer" && t.months.length) {
    out.push(`${questionFocusFor(chart.question, chart.concern)}에 가장 맞는 달은 ${ym(t.months[0])}이야.${t.months[1] ? ` 두 번째로 맞는 달은 ${ym(t.months[1])}이야.` : ""}`);
  } else if (f && t.months.length) {
    out.push(`시기는 ${t.months.map(ym).join("과 ")}이 좋아.`);
  }
  if (f) for (const y of t.futureYears) out.push(futureYearLine(chart, y, f, t.futureNotes?.[y] ?? "good").replace(": ", "에는 ") + ".");
  const yl = (ys: number[]) => ys.map((y) => `${y}년(${agePhraseOf(chart, y)})`).join("·");
  if (id === "answer" && t.outlook) {
    const o = t.outlook;
    const qf = field[plan.questionChapter ?? "money"] ?? "money";
    out.push(o.basis.startsWith("daewoon:") ? `${chart.yearRoles.main}년에 연 길이 ${daewoonStartLabel(chart, o.year) ?? `${o.year}년`}부터 더 크게 넓어져. 규모가 커지는 만큼 관리도 필요해.` : futureYearLine(chart, o.year, qf, t.futureNotes?.[o.year] ?? "good").replace(": ", "에는 ") + ".");
  }
  if (id === "love") out.push(plan.married ? `부부 사이가 특히 가까워지는 해는 ${yl(t.futureYears) || "뚜렷하지 않아"}.` : `인연이 들어오는 해는 ${yl(plan.marriage.meetYears)}이야.`);
  if (id === "marriage") {
    const m = plan.marriage;
    if (plan.married) out.push(`서로 멀어져 조심할 해는 ${yl(m.cautionYears) || "뚜렷하지 않아"}.`);
    else out.push(`결혼 상대를 만나는 해는 ${yl(m.meetYears)}, 결혼으로 이어지는 해는 ${yl(m.marryYears)}이야.`);
    const cw = plan.married ? "자녀와의 관계" : "자녀 인연";
    if (chart.age >= 55) out.push("자녀나 손주, 아랫세대와의 관계는 이 장에서 해를 따로 짚지 않아.");
    else out.push(m.childYears.length ? `${cw}가 들어오는 해는 ${yl(m.childYears)}이야.` : `${cw}은 이 장에서 해를 따로 짚지 않아.`);
  }
  if (id === "daewoon") for (const y of plan.daewoonYears) out.push(yearFlowLine(chart, y, false) + ".");
  return out.filter(Boolean);
}

export async function mockSectionMarkdown(chart: ChartFacts, job: SectionJob): Promise<string> {
  await sleep(mockDelayMs(`section:${job.jobId}:${chart.ilju}`));
  const parts: string[] = [];

  if (job.jobId === "threeYears") {
    const month = findLowestEnergyMonth(chart);
    const title = sectionTitle("threeYears", chart.yearRoles.main);
    parts.push(`## ${title}`, "", `**${chart.yearRoles.review}년 복기 — ${chart.yearRoles.review}년 ${month}월이 가장 기운이 낮았을 거야.**`, "");
    const d = mockThreeYearsData(chart);
    parts.push(d.review.text, "", d.main.text, "", "### 두 해 한눈에", "", d.summary.text);
    return parts.join("\n").trim();
  }

  const mats = materialsForJob(chart, job.jobId);
  for (const id of job.sectionIds) {
    let pastShown = false;
    let msChars: string[] | undefined;
    let items = mats.find((m) => m.chapter === id)?.items ?? [];
    if (id === "futureLetters") items = items.slice(-1);
    // 대운 장: 비슷한 대운 문장이 줄줄이 나오면 모의 본문이 단조로워져, 지금 대운 하나만 쓴다
    if (id === "daewoon") items = items.filter((e) => !e.key.startsWith("daeun:") || Number(e.key.slice(6)) === chart.currentDaewoonIndex);
    const title = sectionTitle(id, chart.yearRoles.main, chart.maritalStatus, !chart.question?.trim());
    if (job.sectionIds.length > 1) parts.push(sectionMarker(id));
    parts.push(`## ${title}`, "");
    if (id === "answer" && chart.question) parts.push(`「${chart.question}」`, "");
    if (id === "answer" && chart.question) {
      // 질문 장 첫 문단: 상황을 전제로 묻는 대상에 답한다(없으면 질문 분류의 주제로)
      const intent = parseQuestionIntent(chart.question, chart.concern);
      parts.push((intent && intentOpening(intent, questionFocusFor(chart.question, chart.concern))) || "", "");
    }
    if (id === "answer" && chart.question && questionTypeOf(chart) === "child" && !isPregnantQuestion(chart.question, chart.concern)) parts.push("자녀 인연이 들어오는 해와 가장 좋은 달을 짚어 줄게.", "");
    if (id === "futureLetters") {
      parts.push(mockLetter(chart), "");
      continue;
    }
    const headings = outlineFor(job.jobId, chart.maritalStatus === "married", chart).items.filter((it) => !it.sectionId || it.sectionId === id).map((it) => it.heading);
    if (job.jobId === "intro_letter" || headings.every((h) => !h)) {
      parts.push(items.map((e, i) => mockParagraph(firstSentences(e.plain, e.kind === "pastYear" || id === "futureLetters" ? 1 : 3), i, id)).join("\n\n"), "");
    } else {
      const body = headings.filter((h) => h !== "한 줄로 보면");
      headings.forEach((h) => {
        parts.push(`### ${h}`, "");
        if (h === "한 줄로 보면") {
          parts.push(`${chart.concern} 고민에 닿는 길은 아래 근거들이 차례로 보여 줘.`, "");
          return;
        }
        const k = body.indexOf(h);
        const mine = items.filter((e, i) => {
          if (i % Math.max(1, body.length) !== k) return false;
          if (e.kind !== "pastYear") return true;
          if (pastShown) return false; // 같은 장에 과거 연도 문장이 비슷하게 겹치지 않게 하나만
          pastShown = true;
          return true;
        });
        const picked = mine.length ? mine : items.slice(0, 1);
        parts.push(picked.map((e, i) => mockParagraph(firstSentences(e.plain, e.kind === "pastYear" || id === "futureLetters" ? 1 : 3), i, id)).join("\n\n") || "이 항목은 근거가 적어 짧게 짚고 넘어가.", "");
        // 사주명식풀이의 근거 줄은 장 끝에 1번만
        if (id === "myeongsik") msChars ??= picked[0]?.chars;
        else if (!NO_EVIDENCE_SECTION_IDS.has(id) && picked[0]?.chars) parts.push(`📜 근거: ${picked[0].chars.join("·")}가 만나는 자리야.`, "");
      });
    }
    if (id === "myeongsik" && msChars) parts.push(`📜 근거: ${msChars.join("·")}가 만나는 자리야.`, "");
    const planSents = mockPlanSentences(chart, id as ChapterId);
    if (planSents.length) parts.push(planSents.join(" "), "");
    if (!NO_ADVICE_SECTION_IDS.has(id)) parts.push(MOCK_ADVICE, "");
  }
  return parts.join("\n").trim();
}

export function isMockAi(): boolean {
  return process.env.MOCK_AI === "1" || process.env.MOCK_AI === "true";
}
