export type ReportYears = { review: number; main: number };

/** 결제 승인 시각(Asia/Seoul) 기준 복기·신년 2개 연도만. */
export function getReportYears(at: Date): ReportYears {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "numeric",
  }).formatToParts(at);
  const y = Number(parts.find((p) => p.type === "year")!.value);
  const m = Number(parts.find((p) => p.type === "month")!.value);
  return m <= 6 ? { review: y - 1, main: y } : { review: y, main: y + 1 };
}
