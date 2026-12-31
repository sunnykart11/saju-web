/**
 * 카카오로 넘어갔다 오는 동안 손님이 고른 제자·생일·질문을 맡아 둔다(암호화, 1시간). 한 번 꺼내면 지운다.
 * 카카오톡 앱을 거치면 다른 브라우저로 돌아올 수 있어 화면 저장소가 아니라 서버에 둔다.
 */
import type { DiscipleId } from "@/config/disciples";
import { getRedis } from "../store";
import { cookieOf } from "./http";
import type { MemberBirth } from "./members";
import { open, randomToken, seal } from "./secret";

export type AskDraft = { who: DiscipleId; birth: MemberBirth | null; question: string };

export const DRAFT_TTL = 60 * 60;
/** 맡긴 글의 번호는 주소에 넣지 않고 쿠키로만 오간다(주소는 광고·통계 도구로 함께 나간다) */
export const DRAFT_COOKIE = "saju_draft";
export const isDraftId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{22}$/.test(v);

/** 다른 브라우저에서 이어받은 번호에 붙이는 표시. 주소에 실려 온 것이라 남이 쓴 글일 수도 있다 */
const CARRIED = "c.";
export const carriedDraft = (id: string): string => CARRIED + id;

/** 이 브라우저가 들고 있는 번호. mine: 이 브라우저에서 쓴 글인가(아니면 질문을 저절로 보내지 않는다) */
export function heldDraft(request: Request): { id: string; mine: boolean } | null {
  const v = cookieOf(request, DRAFT_COOKIE) ?? "";
  const mine = !v.startsWith(CARRIED);
  const id = mine ? v : v.slice(CARRIED.length);
  return isDraftId(id) ? { id, mine } : null;
}

export async function saveDraft(draft: AskDraft): Promise<string> {
  const id = randomToken(16);
  await getRedis().set(`ask:draft:${id}`, seal(draft), { ex: DRAFT_TTL });
  return id;
}

export async function takeDraft(id: string): Promise<AskDraft | null> {
  return isDraftId(id) ? open<AskDraft>(await getRedis().getdel<string>(`ask:draft:${id}`)) : null;
}
