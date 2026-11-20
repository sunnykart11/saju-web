export type ReportYears = { review: number; main: number; next: number };

export function getReportYears(at: Date): ReportYears {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(at);
  const y = Number(parts.find((p) => p.type === 'year')!.value);
  const m = Number(parts.find((p) => p.type === 'month')!.value);
  return m <= 6
    ? { review: y - 1, main: y, next: y + 1 }
    : { review: y, main: y + 1, next: y + 2 };
}
