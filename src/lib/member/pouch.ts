/**
 * 복주머니 통장. 잔액은 pouch:{userId}(정수), 오간 기록은 pouch:{userId}:log.
 * 잔액과 기록은 한 묶음(MULTI)으로 같이 바꾼다. 쓰기는 하나 빼 보고 모자라면 되돌린다.
 */
import type { DiscipleId } from "@/config/disciples";
import { getRedis } from "../store";

export type PouchLog = {
  at: string;
  /** 선물 · 삼 · 씀 · 돌려줌(답을 못 만듦) · 환불 */
  kind: "gift" | "buy" | "use" | "back" | "refund";
  /** 늘거나 준 개수 */
  n: number;
  orderId?: string;
  who?: DiscipleId;
};

const balanceKey = (userId: string) => `pouch:${userId}`;
const logKey = (userId: string) => `pouch:${userId}:log`;

export async function pouchBalance(userId: string): Promise<number> {
  return Math.max(0, Number(await getRedis().get<number>(balanceKey(userId))) || 0);
}

export async function pouchLog(userId: string): Promise<PouchLog[]> {
  return ((await getRedis().lrange<PouchLog>(logKey(userId), 0, -1)) ?? []) as PouchLog[];
}

/** 넣기(선물·돌려주기). 잔액과 기록을 같이 바꾼다 */
export async function addPouch(userId: string, entry: PouchLog): Promise<void> {
  await getRedis().multi().incrby(balanceKey(userId), entry.n).rpush(logKey(userId), entry).exec();
}

/** 하나 쓰기. 없으면 그대로 두고 false */
export async function takePouch(userId: string, who: DiscipleId, now = new Date()): Promise<{ ok: boolean; left: number }> {
  const redis = getRedis();
  const left = await redis.decr(balanceKey(userId));
  if (left < 0) {
    await redis.incr(balanceKey(userId));
    return { ok: false, left: 0 };
  }
  await redis.rpush(logKey(userId), { at: now.toISOString(), kind: "use", n: -1, who } satisfies PouchLog);
  return { ok: true, left };
}

/** 답을 만들지 못했을 때 바로 돌려준다 */
export const givePouchBack = (userId: string, who: DiscipleId, now = new Date()): Promise<void> => addPouch(userId, { at: now.toISOString(), kind: "back", n: 1, who });
