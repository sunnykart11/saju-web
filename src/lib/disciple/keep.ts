/**
 * 아직 답을 받지 않은 질문과 가입하기 전에 적은 생일(창을 닫으면 사라지는 브라우저 저장소에만, 처리방침 제9조).
 * 가입하거나 복주머니를 채우러 다녀와도, 답이 끊겨도 그대로 있다. 서버가 질문을 받으면 생일을, 답을 다 받으면 질문을 지운다.
 * 전체 사주의 결제 직전 화면에서 제자에게 물으러 올 때도 여기에 담아 온다(주소에 질문이나 생일을 싣지 않는다).
 */
import { isDiscipleId, type DiscipleId } from "@/config/disciples";
import { seoulDay } from "../member/http";
import type { MemberBirth } from "../member/members";

const KEY = "saju-web:ask";
/**
 * who: 물을 제자. null이면 전체 사주에서 들고 온 질문이라 어느 제자를 골라도 그 입력칸에 들어간다(보내면 그 제자의 것이 된다)
 * sent: 보내기를 누른 질문(로그인을 마치면 저절로 이어 간다). 없으면 입력칸에 적기만 한 글이라 저절로 보내지 않는다
 * at: 서버가 이 질문을 받은 시각(돌아왔을 때 답이 이미 나왔는지 가린다)
 */
export type KeptQuestion = { who: DiscipleId | null; text: string; sent?: boolean; at?: string };
export type Kept = { birth: MemberBirth | null; question: KeptQuestion | null };
type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const tab = (): KV | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

export function readKept(store: KV | null = tab()): Kept {
  try {
    const k = JSON.parse(store?.getItem(KEY) ?? "null") as Partial<Kept> | null;
    return { birth: k?.birth?.year ? k.birth : null, question: k?.question?.text && (k.question.who === null || isDiscipleId(k.question.who)) ? k.question : null };
  } catch {
    return { birth: null, question: null };
  }
}

export function keep(patch: Partial<Kept>, store: KV | null = tab()): void {
  try {
    store?.setItem(KEY, JSON.stringify({ ...readKept(store), ...patch }));
  } catch {
    // 저장소를 못 쓰면 이 화면에 있는 동안만 남는다
  }
}

/** 이 제자의 입력칸에 넣을 질문 */
export const keptFor = ({ question }: Kept, who: DiscipleId): KeptQuestion | null => (question && (question.who ?? who) === who ? question : null);

/** 전체 사주의 결제 직전 화면에서 제자에게 물으러 간다: 보던 사람의 생일과 아씨에게 한 질문(없으면 빈 입력칸)을 들고 간다 */
export function carry(birth: MemberBirth, question: string, store: KV | null = tab()): void {
  keep({ birth, question: question ? { who: null, text: question } : null }, store);
}

export function dropKept(store: KV | null = tab()): void {
  try {
    store?.removeItem(KEY);
  } catch {
    // 지울 것도 없다
  }
}

/** 이 폰에서 상담 후기 칸을 이미 보여 줬는가(한 번만 보여 준다) */
const REVIEW_KEY = "saju-web:review-asked";
export function reviewAsked(store: KV | null): boolean {
  try {
    return store?.getItem(REVIEW_KEY) === "1";
  } catch {
    return false;
  }
}
export function markReviewAsked(store: KV | null): void {
  try {
    store?.setItem(REVIEW_KEY, "1");
  } catch {
    // 저장소를 못 쓰면 후기를 남길 때까지 답마다 보인다
  }
}

/**
 * 가입하지 않고 앞부분만 들은 때(이 폰의 브라우저 저장소). 하루 안에 가입해 다시 오면 서버에 맡겨 둔 그 답을 마저 듣게 이어 보여 준다.
 * 시각이 아니라 날짜만 있으면 나머지를 마저 들었거나 다른 것을 묻겠다고 한 것이다
 */
const HEARD_KEY = "saju-web:ask-preview";
/** 서버가 맡아 두는 시간과 같다(guest.ts GUEST_TTL) */
const HELD_MS = 24 * 60 * 60 * 1000;
const heardAt = (store: KV | null): string => {
  try {
    return store?.getItem(HEARD_KEY) ?? "";
  } catch {
    return "";
  }
};
const setHeard = (store: KV | null, value: string): void => {
  try {
    store?.setItem(HEARD_KEY, value);
  } catch {
    // 저장소를 못 쓰면 서버가 IP로 센다
  }
};
export const markHeard = (store: KV | null, now = new Date()): void => setHeard(store, now.toISOString());
export const closeHeard = (store: KV | null, now = new Date()): void => setHeard(store, seoulDay(now));

/** 앞부분만 들은 답이 서버에 아직 있을 수 있는가 */
export function heardHeld(store: KV | null, now = new Date()): boolean {
  const at = heardAt(store);
  return at.length > 10 && now.getTime() - Date.parse(at) < HELD_MS;
}

/**
 * 가입하지 않고 제자와 이야기하는 창(창을 닫으면 사라지는 브라우저 저장소). 이 표시가 있을 때만 서버에 맡겨 둔 대화를 다시 보여 준다(2027-01-02 사용자 결정: 창을 닫으면 답을 다시 볼 수 없다).
 * 값은 마지막으로 결제한 주문번호(없으면 "1"). 맡겨 둔 대화가 사라졌을 때 그 결제를 취소하는 데만 쓴다
 */
const GUEST_KEY = "saju-web:guest";
export function markGuest(orderId = "1", store: KV | null = tab()): void {
  try {
    if (orderId !== "1" || !store?.getItem(GUEST_KEY)) store?.setItem(GUEST_KEY, orderId);
  } catch {
    // 저장소를 못 쓰면 이 화면에 있는 동안만 보인다
  }
}
export function guestHere(store: KV | null = tab()): boolean {
  try {
    return Boolean(store?.getItem(GUEST_KEY));
  } catch {
    return false;
  }
}
export function guestOrder(store: KV | null = tab()): string | undefined {
  try {
    const v = store?.getItem(GUEST_KEY);
    return v && v !== "1" ? v : undefined;
  } catch {
    return undefined;
  }
}
