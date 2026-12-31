/**
 * 아직 답을 받지 않은 질문과 가입하기 전에 적은 생일(창을 닫으면 사라지는 브라우저 저장소에만, 처리방침 제9조).
 * 가입하거나 복주머니를 채우러 다녀와도, 답이 끊겨도 그대로 있다. 서버가 질문을 받으면 생일을, 답을 다 받으면 질문을 지운다.
 */
import { isDiscipleId, type DiscipleId } from "@/config/disciples";
import type { MemberBirth } from "../member/members";

const KEY = "saju-web:ask";
/**
 * sent: 보내기를 누른 질문(로그인을 마치면 저절로 이어 간다). 없으면 입력칸에 적기만 한 글이라 저절로 보내지 않는다
 * at: 서버가 이 질문을 받은 시각(돌아왔을 때 답이 이미 나왔는지 가린다)
 */
export type KeptQuestion = { who: DiscipleId; text: string; sent?: boolean; at?: string };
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
