/**
 * 가입하기 전에 적은 생일과 질문(창을 닫으면 사라지는 브라우저 저장소에만, 처리방침 제9조). 질문은 복주머니를 채우러 다녀오는 동안에도 여기에 둔다.
 * 서버가 질문을 받으면 지운다.
 */
import { isDiscipleId, type DiscipleId } from "@/config/disciples";
import type { MemberBirth } from "../member/members";

const KEY = "saju-web:ask";
export type Kept = { birth: MemberBirth | null; question: { who: DiscipleId; text: string } | null };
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
    return { birth: k?.birth?.year ? k.birth : null, question: k?.question?.text && isDiscipleId(k.question.who) ? k.question : null };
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

export function dropKept(store: KV | null = tab()): void {
  try {
    store?.removeItem(KEY);
  } catch {
    // 지울 것도 없다
  }
}
