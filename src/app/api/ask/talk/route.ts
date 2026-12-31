import { isDiscipleId } from "@/config/disciples";
import { settleAsk } from "@/lib/disciple/ask";
import { TALK_KEEP, recentTalk, type TalkTurn } from "@/lib/disciple/talk";
import { json, refuse } from "@/lib/member/api";
import { readMember } from "@/lib/member/session";

export type TalkView = Pick<TalkTurn, "at" | "question" | "answer" | "next">;
export type TalkInfo = {
  ok: true;
  /** pending: 방금 보낸 질문에 아직 답하는 중 · returned: 답이 끊겨서 복주머니를 돌려줬다 */
  state: "none" | "pending" | "returned";
  talks: TalkView[];
  /** 더 오래된 대화가 있는가(?all=1로 다시 부른다) */
  more: boolean;
};

/** 처음에 보여 주는 지난 대화 수 */
const PAGE = 10;

/** 그 제자와 나눈 지난 대화. 상담소를 꺼 둔 동안에도 볼 수 있다 */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const who = query.get("who");
  if (!isDiscipleId(who)) return refuse("invalid", 400);
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  // 답이 저장된 뒤에 읽도록 이 차례를 지킨다
  const state = await settleAsk(member.userId);
  const size = query.get("all") === "1" ? TALK_KEEP : PAGE;
  const rows = await recentTalk(member.userId, who, size + 1);
  return json({ ok: true, state, talks: rows.slice(-size).map(({ at, question, answer, next }) => ({ at, question, answer, next })), more: rows.length > size } satisfies TalkInfo);
}
