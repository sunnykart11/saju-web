import type { ReportYears } from "../years";
import type { ChartFacts } from "./compute";

type PreviewPublicChart = {
  birthTimeKnown: boolean;
  pillars: ChartFacts["pillars"];
  elementCount: ChartFacts["elementCount"];
  ilju: string;
  dayMaster: ChartFacts["dayMaster"];
};

/** 결제 전 화면용 공개 값(명식 표). 해석 문장은 없다 */
export type PreviewResult = {
  years: ReportYears;
  chart: PreviewPublicChart;
};

export function buildPreview(chart: ChartFacts): PreviewResult {
  return {
    years: chart.yearRoles,
    chart: {
      birthTimeKnown: chart.birthTimeKnown,
      pillars: chart.pillars,
      elementCount: chart.elementCount,
      ilju: chart.ilju,
      dayMaster: chart.dayMaster,
    },
  };
}
