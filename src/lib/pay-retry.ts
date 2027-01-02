/**
 * 결제에 실패했을 때 '다시 결제하기'가 갈 곳(이 탭의 sessionStorage). 토스가 돌려보내는 주소에 값을 덧붙이지 않으려고 여기에 둔다.
 * 복주머니 결제는 충전 화면을, 질문 하나 결제는 묻던 대화창을 적어 두고, 리포트 결제는 비운다(/lifetime이 결제 전 화면을 복원한다. 첫 화면 /는 제자 상담소를 열면 다른 화면이다).
 */
const KEY = "pay:retry";
const ALLOWED = /^\/(pouch(\?back=\/ask\/(hong|daon|baek))?|ask\/(hong|daon|baek))$/;
export const REPORT_RETRY = "/lifetime";

export function saveRetryUrl(url?: string): void {
  try {
    if (url && ALLOWED.test(url)) sessionStorage.setItem(KEY, url);
    else sessionStorage.removeItem(KEY);
  } catch {
    // 무시(리포트 화면으로 간다)
  }
}

export function loadRetryUrl(): string {
  try {
    const v = sessionStorage.getItem(KEY) ?? "";
    return ALLOWED.test(v) ? v : REPORT_RETRY;
  } catch {
    return REPORT_RETRY;
  }
}
