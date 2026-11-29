/**
 * 결제(리포트 기준) 시각. 개발 환경에서만 DEV_NOW(ISO 문자열)로 바꿀 수 있다.
 * 운영(NODE_ENV=production)에서는 항상 실제 현재 시각이다.
 * 예: DEV_NOW=2026-03-15T12:00:00+09:00 → 복기 2025 / 신년 2026 (getReportYears가 이 시각을 따른다)
 */
export function devNowOverride(env: Record<string, string | undefined> = process.env): Date | null {
  if (env.NODE_ENV === "production") return null;
  const raw = env.DEV_NOW?.trim();
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function reportNow(env: Record<string, string | undefined> = process.env): Date {
  return devNowOverride(env) ?? new Date();
}
