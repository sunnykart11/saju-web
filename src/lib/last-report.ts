/**
 * 이 브라우저에서 마지막으로 연 내 리포트 주소(2026-12-24). 이메일을 안 적고 화면을 닫아도 첫 화면의 "만들던 내 리포트 보기"로 돌아온다.
 * 결제한 리포트만 기억한다(2027-01-01 사용자 결정: 초대로 받은 것과 환불한 것은 보이지 않는다). 리포트 보관 기간(30일)이 지나면 쓰지 않는다.
 * 전에는 연 것을 다 적어 두었으므로 paid 표시가 없는 것은 서버에 물어본 뒤에만 보여 준다
 */
const KEY = "saju-web:last-report";
const KEEP_MS = 30 * 86_400_000;

type Saved = { url: string; savedAt: number; paid?: boolean };

/** 돈을 내고 받은 리포트인가(초대 0원·환불·미결제는 아니다) */
export const isPaidReport = (o: { status: string; free?: boolean }): boolean => !o.free && o.status !== "refunded" && o.status !== "pending";

function write(v: Saved | null): void {
  try {
    if (v) localStorage.setItem(KEY, JSON.stringify(v));
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function loadLastReport(now = Date.now()): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    if (!v?.url || !v.url.startsWith("/report/") || !v.savedAt || now - v.savedAt > KEEP_MS) return null;
    return v as Saved;
  } catch {
    return null;
  }
}

/** 리포트를 열었다: 결제한 것이면 적고, 아니면 전에 적어 둔 같은 리포트를 지운다 */
export function rememberReport(url: string, paid: boolean): void {
  if (paid) write({ url, savedAt: Date.now(), paid: true });
  else if (loadLastReport()?.url === url) write(null);
}

/** 적어 둔 리포트가 지금도 결제한 것인지 서버에 물어본다. 아니면 지운다. null: 물어보지 못했다 */
export async function checkLastReport(saved: Saved): Promise<boolean | null> {
  try {
    const [path, query] = saved.url.split("?");
    const res = await fetch(`/api${path}?${query ?? ""}&brief=1`, { cache: "no-store" });
    // 주문이 지워졌거나(403) 주소가 틀린 것은 지운다. 서버가 잠깐 답하지 못한 것은 다음에 다시 묻는다
    if (!res.ok && res.status !== 403) return null;
    const paid = res.ok && ((await res.json()) as { paid?: boolean }).paid === true;
    write(paid ? { ...saved, paid: true } : null);
    return paid;
  } catch {
    return null;
  }
}
