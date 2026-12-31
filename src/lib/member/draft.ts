/**
 * 카카오로 넘어갔다 오는 동안 손님이 고른 제자·생일·질문을 맡아 둔다(암호화, 1시간). 한 번 꺼내면 지운다.
 * 카카오톡 앱을 거치면 다른 브라우저로 돌아올 수 있어 화면 저장소가 아니라 서버에 둔다.
 */
import type { DiscipleId } from "@/config/disciples";
import { getRedis } from "../store";
import type { MemberBirth } from "./members";
import { open, randomToken, seal } from "./secret";

export type AskDraft = { who: DiscipleId; birth: MemberBirth | null; question: string };

export const DRAFT_TTL = 60 * 60;
/** 맡긴 글의 번호는 주소에 넣지 않고 쿠키로만 오간다(주소는 광고·통계 도구로 함께 나간다) */
export const DRAFT_COOKIE = "saju_draft";
export const isDraftId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{22}$/.test(v);

export async function saveDraft(draft: AskDraft): Promise<string> {
  const id = randomToken(16);
  await getRedis().set(`ask:draft:${id}`, seal(draft), { ex: DRAFT_TTL });
  return id;
}

export async function takeDraft(id: string): Promise<AskDraft | null> {
  return isDraftId(id) ? open<AskDraft>(await getRedis().getdel<string>(`ask:draft:${id}`)) : null;
}
