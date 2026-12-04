/**
 * 시간표(코드가 정한 시간): 결제일, 올해·작년·내년의 연도, 지난 달 목록, 현재 대운 구간.
 * - 모든 장 프롬프트에 같은 표를 준다(timelineLines).
 * - "작년/올해/내년" 옆의 연도, 지난 대운 구간에 붙은 현재형 조언은 이 표와 대조해서 잡는다(findTimelineViolations).
 * - 연도가 어긋난 상대 표현은 코드가 연도만 남기고 고친다(fixRelativeYears). 삭제하지 않는다.
 * AI 호출 없음.
 */
import type { ChartFacts } from "../saju/compute";

export type Timeline = {
  payDate: string; // YYYY-MM-DD(서울)
  payYear: number;
  payMonth: number;
  pastMonths: string[]; // YYYY-MM
  currentMonth: string;
  currentDaewoon: { index: number; gz: string; startYear: number; endYear: number | null } | null;
  pastDaewoon: { index: number; gz: string; startYear: number; endYear: number }[];
};

const seoulDate = (iso: string): string => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });

export function timelineOf(chart: ChartFacts): Timeline {
  const payDate = seoulDate(chart.asOf);
  const payYear = Number(payDate.slice(0, 4));
  const payMonth = Number(payDate.slice(5, 7));
  const dw = chart.daewoon;
  const item = (i: number) => ({ index: i, gz: `${dw[i].stem}${dw[i].branch}`, startYear: dw[i].startYear });
  const cur = chart.currentDaewoonIndex;
  const pastDaewoon: Timeline["pastDaewoon"] = [];
  for (let i = 0; i < dw.length && i < cur; i++) pastDaewoon.push({ ...item(i), endYear: dw[i + 1].startYear - 1 });
  return {
    payDate,
    payYear,
    payMonth,
    pastMonths: chart.monthly.filter((m) => m.tense === "past").map((m) => m.ym),
    currentMonth: chart.monthly.find((m) => m.tense === "current")?.ym ?? payDate.slice(0, 7),
    currentDaewoon: cur >= 0 && dw[cur] ? { ...item(cur), endYear: dw[cur + 1] ? dw[cur + 1].startYear - 1 : null } : null,
    pastDaewoon,
  };
}

const ymLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;

/** 모든 장 프롬프트에 넣는 시간표 */
export function timelineLines(chart: ChartFacts, withMonths = true): string[] {
  const t = timelineOf(chart);
  const main = chart.yearRoles.main;
  const pastByYear = new Map<string, number[]>();
  for (const ym of t.pastMonths) pastByYear.set(ym.slice(0, 4), [...(pastByYear.get(ym.slice(0, 4)) ?? []), Number(ym.slice(5, 7))]);
  const pastText = [...pastByYear.entries()].map(([y, ms]) => `${y}년 ${ms.join("·")}월`).join(" / ") || "없음";
  const lines = [
    "",
    "[시간표 — 코드가 정한 시간(모든 장 공통). 시간 표현은 이 표만 따른다]",
    `- 결제 연도 ${t.payYear}년(복기 해 ${chart.yearRoles.review}년), 신년 ${main}년. "올해·작년·내년" 대신 숫자 연도로 쓴다.`,
    ...(withMonths
      ? [
          `- 결제 시점: ${t.payDate}.`,
          `- 이미 지난 달: ${pastText}. 지난 달은 과거형(~였을 거야)으로만 말하고 추천·권유·미래형은 쓰지 않는다.`,
          `- 결제 시점이 든 달: ${ymLabel(t.currentMonth)}. 현재형 한 문장과 남은 날의 가벼운 할 일만 쓴다.`,
        ]
      : []),
  ];
  if (t.currentDaewoon) {
    const c = t.currentDaewoon;
    lines.push(`- 지금 대운 구간: ${c.gz} ${c.startYear}년${c.endYear ? `~${c.endYear}년` : "부터"}. 지금·앞으로의 조언은 이 구간에만 붙인다.`);
  }
  if (t.pastDaewoon.length) lines.push(`- 이미 지난 대운 구간: ${t.pastDaewoon.map((d) => `${d.gz} ${d.startYear}~${d.endYear}년`).join(", ")}. 과거형으로만 말하고 지금 할 일을 붙이지 않는다.`);
  return lines;
}

/* ------------------------------------------------------------------ 상대 연도 */

const REL: Record<string, number> = { 재작년: -2, 작년: -1, 지난해: -1, 올해: 0, 금년: 0, 내년: 1, 명년: 1, 내후년: 2 };
const REL_YEAR_RE = /(재작년|작년|지난해|올해|금년|내년|명년|내후년)(?:\s*(?:인|이던|이었던|이었던|의|은|는|에는|에)?\s*|\s*[(（]\s*)(20\d{2})\s*년\s*[)）]?/g;

/** 상대 표현의 기준 연도: 편지는 신년(main) 12월 31일, 그 밖은 결제 연도 */
function baseYearOf(section: string, chart: ChartFacts, t: Timeline): number {
  return section === "futureLetters" ? chart.yearRoles.main : t.payYear;
}

export type TimelineViolation = { section: string; line: number; sentence: string; code: string; fact: string };

const sentencesOf = (line: string): string[] => line.split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean);
const SKIP_LINE = /^\s*(?:#|📜|<<<|<!--)/;
/** 지금·앞으로를 말하는 권유·현재형 */
const NOW_ADVICE = /해\s*봐|해야\s*해|하는\s*게\s*좋|하면\s*좋|해\s*두자|해\s*줘|지금\s*(?:은|도|부터)|앞으로|이어가|밀어붙|[어아]\s*야\s*해/;
const PAST_MARK = /[았었였했겼왔갔렸랐졌쳤났됐웠봤줬췄섰냈]|지나간|지난/;

export function findTimelineViolations(chart: ChartFacts, secs: Record<string, string>): TimelineViolation[] {
  const t = timelineOf(chart);
  const out: TimelineViolation[] = [];
  for (const [section, md] of Object.entries(secs)) {
    const base = baseYearOf(section, chart, t);
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || SKIP_LINE.test(line)) return;
      for (const sent of sentencesOf(line)) {
        for (const m of sent.matchAll(REL_YEAR_RE)) {
          const want = base + REL[m[1]];
          if (Number(m[2]) !== want) {
            out.push({ section, line: i + 1, sentence: sent, code: "시간표 어김", fact: `${section === "futureLetters" ? "편지를 쓰는 때는 " + base + "년 12월 31일" : "결제 연도는 " + base + "년"}이라 ${m[1]}는 ${want}년이다(${m[2]}년이 아니다). 상대 표현 없이 숫자 연도로만 쓴다.` });
          }
        }
        // 지난 대운 구간에 지금·앞으로 조언이 붙음(대운 장)
        if (section === "daewoon" && t.pastDaewoon.length && /대운|구간/.test(sent) && NOW_ADVICE.test(sent) && !PAST_MARK.test(sent.slice(-12))) {
          const years = [...sent.matchAll(/(20\d{2})\s*년/g)].map((m) => Number(m[1]));
          const gzHit = t.pastDaewoon.find((d) => years.includes(d.startYear) || sent.includes(d.gz));
          const curHit = t.currentDaewoon && (years.includes(t.currentDaewoon.startYear) || sent.includes(t.currentDaewoon.gz));
          if (gzHit && !curHit) out.push({ section, line: i + 1, sentence: sent, code: "지난 대운 현재형", fact: `${gzHit.gz} ${gzHit.startYear}~${gzHit.endYear}년 구간은 이미 지났다. 과거형으로만 말하고 지금 할 일을 붙이지 않는다.` });
        }
      }
    });
  }
  return out;
}

/**
 * 어긋난 "작년인 2027년" 같은 상대 표현은 연도만 남긴다("2027년"). 삭제가 아니라 연도 숫자는 그대로 둔다.
 * (숫자 연도는 다른 감사가 따로 대조한다)
 */
export function fixRelativeYears(markdown: string, section: string, chart: ChartFacts): string {
  const t = timelineOf(chart);
  const base = baseYearOf(section, chart, t);
  return markdown.replace(REL_YEAR_RE, (all, word: string, y: string) => (Number(y) !== base + REL[word] ? `${y}년` : all));
}
