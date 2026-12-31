/**
 * 제자와 나눈 대화: talk:{userId}:{제자}(암호화한 목록, 최근 100개). 제자끼리 나누지 않는다 — 답을 만들 때 이 키 하나만 읽는다.
 * 로그에 질문·답을 남기지 않는다. 탈퇴하면 members.ts deleteMember가 함께 지운다.
 */
import type { DiscipleId } from "@/config/disciples";
import type { Concern } from "../birth";
import type { MemberBirth } from "../member/members";
import { hmac, open, seal } from "../member/secret";
import { getRedis } from "../store";

export type TalkTurn = {
  at: string;
  question: string;
  answer: string;
  /** 이어서 물을 말(화면의 버튼) */
  next: string[];
  /** 이 답에 쓴 복주머니 기록의 시각. 답 없이 사라진 복주머니를 찾을 때 견준다 */
  paid: string;
  /** 어느 생일로 본 답인가(확인값). 생일을 고치면 그전 대화는 이어 묻기에 넣지 않는다 */
  birth: string;
  /** 여기까지 이어 온 고민 분야. 다음 말이 이 이야기를 이어 간다(question.ts threadTopics). 2026-12-31 저녁 전에 저장한 대화에는 없다 */
  topics?: Concern[];
};

/** 제자마다 남겨 두는 대화 수(회원 약관·개인정보처리방침에 적은 수와 같아야 한다) */
export const TALK_KEEP = 100;
export const talkKey = (userId: string, who: DiscipleId) => `talk:${userId}:${who}`;

export async function saveTalk(userId: string, who: DiscipleId, turn: TalkTurn): Promise<void> {
  await getRedis().multi().rpush(talkKey(userId, who), seal(turn)).ltrim(talkKey(userId, who), -TALK_KEEP, -1).exec();
}

/** 이 제자와 나눈 최근 대화 count개(오래된 것부터) */
export async function recentTalk(userId: string, who: DiscipleId, count = TALK_KEEP): Promise<TalkTurn[]> {
  const rows = (await getRedis().lrange<string>(talkKey(userId, who), -count, -1)) ?? [];
  return rows.flatMap((r) => open<TalkTurn>(r) ?? []);
}

export const birthMark = (birth: MemberBirth): string => hmac("talk:birth", JSON.stringify(birth)).slice(0, 12);
