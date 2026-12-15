/**
 * Vercel Web Analytics 커스텀 이벤트(브라우저 전용).
 * 속성은 payment_fail의 오류 코드 하나뿐이다. 이름·생년월일·이메일·질문·주문번호 등은 이벤트에 넣지 않는다.
 * 보내기 실패는 화면·결제 흐름을 막지 않는다.
 */
import { track } from "@vercel/analytics";

export type AnalyticsEvent = "form_start" | "form_submit" | "checkout_open" | "payment_success" | "payment_fail";

const FORM_START_KEY = "va:form_start";

/** 토스 오류 코드 형태(영문·숫자·밑줄, 64자 이하)만 그대로 보내고 그 밖은 UNKNOWN */
export function safeErrorCode(raw: unknown): string {
  return typeof raw === "string" && /^[A-Za-z0-9_]{1,64}$/.test(raw) ? raw : "UNKNOWN";
}

function send(name: AnalyticsEvent, props?: { code: string }): void {
  try {
    track(name, props);
  } catch {
    // 무시
  }
}

/** 정보 입력 필드에 처음 포커스할 때. 브라우저 세션(sessionStorage)당 1회 */
export function trackFormStart(): void {
  try {
    if (sessionStorage.getItem(FORM_START_KEY)) return;
    sessionStorage.setItem(FORM_START_KEY, "1");
  } catch {
    // sessionStorage를 못 쓰면 한 번 보내고 끝(중복 가능)
  }
  send("form_start");
}

export const trackFormSubmit = (): void => send("form_submit");
export const trackCheckoutOpen = (): void => send("checkout_open");
export const trackPaymentSuccess = (): void => send("payment_success");
export const trackPaymentFail = (code: unknown): void => send("payment_fail", { code: safeErrorCode(code) });
