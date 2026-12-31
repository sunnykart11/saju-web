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

/** 그 시각의 한국 달력 날짜 */
export function seoulDate(at: Date): { year: number; month: number; day: number } {
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(at).split("-").map(Number);
  return { year, month, day };
}

/**
 * 해를 부르는 말(2026-12-31). 그 시각의 한국 달력으로 작년·올해·내년, 그 밖은 "2029년".
 * main은 1~6월이면 올해, 7~12월이면 내년이다. '내년'이라고 박아 두면 1월 1일 0시부터 틀리므로 이 함수가 정한다.
 */
export function yearWord(year: number, at: Date): string {
  const now = seoulDate(at).year;
  return year === now ? "올해" : year === now + 1 ? "내년" : year === now - 1 ? "작년" : `${year}년`;
}
