/**
 * 이 브라우저에서 마지막으로 연 리포트 주소(2026-12-24). 이메일을 안 적고 화면을 닫아도 첫 화면의 "만들던 리포트 보기"로 돌아온다.
 * 이 기기 브라우저 저장소에만 두고 서버로 보내지 않는다. 리포트 보관 기간(30일)이 지나면 쓰지 않는다
 */
const KEY = "saju-web:last-report";
const KEEP_MS = 30 * 86_400_000;

export function saveLastReport(url: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ url, savedAt: Date.now() }));
  } catch {
    /* ignore */
  }
}

export function loadLastReport(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as { url?: string; savedAt?: number } | null;
    if (!v?.url || !v.url.startsWith("/report/") || !v.savedAt || Date.now() - v.savedAt > KEEP_MS) return null;
    return v.url;
  } catch {
    return null;
  }
}
