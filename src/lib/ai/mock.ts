import { mainYearMonthYms } from "../report/facts";
import type { ThreeYearsData } from "../report/three-years";
import type { ChartFacts } from "../saju/compute";
import { buildFixedCoreMonths } from "../saju/month-scores";
import { findLowestEnergyMonth, sectionTitle } from "../saju/preview";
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
  const reviewMonth = findLowestEnergyMonth(chart);
  const months = buildFixedCoreMonths(chart);

  const peak = [...months].sort((a, b) => b.score - a.score || a.ym.localeCompare(b.ym))[0];
  const caution = months
    .filter((m) => m.score <= 2)
    .slice(0, 3)
    .map((m) => m.ym);
  const reviewYm = `${chart.yearRoles.review}-${String(reviewMonth).padStart(2, "0")}`;
  if (!caution.includes(reviewYm)) caution.unshift(reviewYm);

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
    cautionYms: caution.slice(0, 4),
    questionTiming: `${chart.concern} 최적 ${chart.yearRoles.main}년 4월 전후, 차선 6~7월, 8월 결정 금지`,
    luckyColor: chart.gaewoon.colors[0] ?? "남색",
    luckyNumber: chart.gaewoon.numbers[0] ?? 1,
    luckyDirection: chart.gaewoon.directions[0] ?? "북쪽",
  };
}

function fakeBody(title: string, chart: ChartFacts, lines: number, unique: string): string {
  const bits = [
    `**${chart.name}, ${chart.concern} 얘기부터 할게.**`,
    "",
    `${chart.ilju} 일주, 네 중심 글자는 ${chart.dayMaster.stem}(${chart.dayMaster.element}). 겉으로는 담담해 보여도 속으로는 계산이 많은 편이야.`,
    "",
    `📜 근거: 일간 ${chart.dayMaster.stem}, 월주 ${chart.pillars.month.stem}${chart.pillars.month.branch}`,
    "",
    `시제는 CHART.tense만 따라. yearRoles는 복기 ${chart.yearRoles.review} / 신년 ${chart.yearRoles.main}. [${unique}]`,
    "",
  ];
  for (let i = 0; i < lines; i++) {
    bits.push(
      `${i + 1}. ${title} 가짜 본문 문단(${unique}) — MOCK_AI 모드. 미리보기와 모순되지 않게 적어 둔 자리야.`,
    );
    bits.push("");
  }
  bits.push("✅ 아씨의 한마디: 조급해하지 말고, 네 템포로 한 가지만 골라 실행해라.");
  return bits.join("\n");
}

export async function mockThreeYearsDelay(chart: ChartFacts): Promise<void> {
  await sleep(mockDelayMs(`section:threeYears:${chart.ilju}`));
}

/** MOCK: threeYears JSON 자리 (제목·달 이름·별점·근거는 코드가 조립) */
export function mockThreeYearsData(chart: ChartFacts): ThreeYearsData {
  const part = (label: string) => ({
    text: `${label} 가짜 본문 문단 — MOCK_AI 모드. ${chart.name}, ${chart.concern} 얘기를 이어 가는 자리야.`,
    evidence: `${chart.pillars.month.stem}${chart.pillars.month.branch}월이 이 흐름의 바탕이야`,
    advice: "조급해하지 말고 한 가지만 골라 실행해.",
  });
  return {
    oneLine: `${chart.yearRoles.review}년은 정리, ${chart.yearRoles.main}년은 자리를 잡는 해야.`,
    review: part("복기 한 해"),
    reviewHeavy: part("복기에서 무거운 달"),
    main: part("신년 한 해"),
    months: mainYearMonthYms(chart).map((ym) => ({ ym, text: `${ym} 가짜 월별 풀이야. 그 달의 흐름을 가볍게 짚어 줘.` })),
    monthsAdvice: "큰 결정은 좋은 달에 몰아서 해.",
    summary: part("두 해 한눈에"),
  };
}

export async function mockSectionMarkdown(
  chart: ChartFacts,
  job: SectionJob,
): Promise<string> {
  await sleep(mockDelayMs(`section:${job.jobId}:${chart.ilju}`));
  const parts: string[] = [];

  if (job.jobId === "threeYears") {
    const month = findLowestEnergyMonth(chart);
    const title = sectionTitle("threeYears", chart.yearRoles.main);
    parts.push(`## ${title}`);
    parts.push("");
    parts.push(`**${chart.yearRoles.review}년 복기 — ${month}월이 가장 기운이 낮았을 수 있어.**`);
    parts.push("");
    parts.push(fakeBody(`${chart.yearRoles.review} 복기·${chart.yearRoles.main} 신년`, chart, 8, job.jobId));
    parts.push("");
    parts.push("### 두 해 한눈에");
    parts.push("");
    parts.push(
      `${chart.yearRoles.review}는 정리·복기, ${chart.yearRoles.main}는 실행·신년 흐름이야. CORE 기회·주의 달을 기준으로 움직이면 돼.`,
    );
  } else {
    for (const id of job.sectionIds) {
      const title = sectionTitle(id, chart.yearRoles.main);
      if (job.sectionIds.length > 1) parts.push(sectionMarker(id));
      parts.push(`## ${title}`);
      parts.push("");
      parts.push(fakeBody(title, chart, 6, id));
      parts.push("");
    }
  }

  return parts.join("\n").trim();
}

export function isMockAi(): boolean {
  return process.env.MOCK_AI === "1" || process.env.MOCK_AI === "true";
}
