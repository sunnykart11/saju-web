/**
 * 무료 대화 기기(브라우저)당 하루 1번(2026-12-21 사용자 결정). 같은 와이파이를 쓰는 가족·동료는 IP가 같아도 폰마다 따로 센다.
 * 브라우저 저장소에 서울 날짜를 적어 둔다(서버 저장 없음). 저장소를 지우면 피할 수 있지만 IP 한도와 하루 비용 상한이 뒤를 막는다.
 */
export const CHAT_DEVICE_KEY = "saju-web:chat-day";

type KV = Pick<Storage, "getItem" | "setItem">;
type KVFull = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const seoulDay = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

export function chatUsedToday(store: KV | null | undefined, at = new Date()): boolean {
  try {
    return store?.getItem(CHAT_DEVICE_KEY) === seoulDay(at);
  } catch {
    return false;
  }
}

export function markChatUsed(store: KV | null | undefined, at = new Date()): void {
  try {
    store?.setItem(CHAT_DEVICE_KEY, seoulDay(at));
  } catch {
    /* 저장소를 못 쓰면 IP 한도만 적용된다 */
  }
}

/** 브라우저 저장소(서버 그림·테스트에서는 없음) */
export function browserStore(): KVFull | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
