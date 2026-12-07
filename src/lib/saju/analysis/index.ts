/**
 * 해석 엔진 진입점. 원국 8글자(지장간 포함)의 십신·강약·용신·격, 원국 안의 관계·신살, 운이 원국과 맺는 관계를 계산한다. AI 호출 0회, 문장 없음.
 */
import { analyzeGyeok, analyzeStrength, buildPositions } from "./core";
import { daeunAtYear, effectOf, makeContext } from "./luck";
import { baseItems, findRelations } from "./relations";
import { findSinsal } from "./sinsal";
import type { AnalysisInput, ChartAnalysis, LuckEffect } from "./types";
import { yearGanzhi } from "./tables";
import type { ChartFacts } from "../compute";

export * from "./types";
export * from "./tables";

/** 세운: 복기 해부터 몇 해를 계산하는가(복기·신년 + 이후 4년) */
const SEUN_YEARS = 6;

/** ChartFacts → 엔진 입력 */
export function inputFromChart(chart: ChartFacts): AnalysisInput {
  const p = chart.pillars;
  return {
    gender: chart.gender,
    pillars: {
      year: { stem: p.year.stem, branch: p.year.branch },
      month: { stem: p.month.stem, branch: p.month.branch },
      day: { stem: p.day.stem, branch: p.day.branch },
      hour: p.hour ? { stem: p.hour.stem, branch: p.hour.branch } : null,
    },
    reviewYear: chart.yearRoles.review,
    mainYear: chart.yearRoles.main,
    daewoon: chart.daewoon.map((d) => ({ stem: d.stem, branch: d.branch, startYear: d.startYear })),
    monthly: chart.monthly.map((m) => ({ ym: m.ym, stem: m.stem, branch: m.branch })),
  };
}

export function analyzeChart(input: AnalysisInput): ChartAnalysis {
  const positions = buildPositions(input);
  const strength = analyzeStrength(input, positions);
  const gyeok = analyzeGyeok(input, positions);
  const ctx = makeContext(input, positions);
  const daeun = (input.daewoon ?? []).map((d, i) => ({ ...effectOf(ctx, "daeun", `daeun:${i}`, d.stem, d.branch), startYear: d.startYear, index: i }));
  const seun: (LuckEffect & { year: number })[] = [];
  for (let y = input.reviewYear; y < input.reviewYear + SEUN_YEARS; y++) {
    const gz = yearGanzhi(y);
    seun.push({ ...effectOf(ctx, "seun", `seun:${y}`, gz.stem, gz.branch, daeunAtYear(input, y)), year: y });
  }
  const wolun = (input.monthly ?? []).map((m) => ({
    ...effectOf(ctx, "wolun", `wolun:${m.ym}`, m.stem, m.branch, daeunAtYear(input, Number(m.ym.slice(0, 4)))),
    ym: m.ym,
  }));
  return { input, positions, strength, gyeok, relations: findRelations(baseItems(positions)), sinsal: findSinsal(positions), daeun, seun, wolun };
}

export function analysisOf(chart: ChartFacts): ChartAnalysis {
  return analyzeChart(inputFromChart(chart));
}
