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

export const pouchKey = (userId: string) => `pouch:${userId}`;
export const pouchLogKey = (userId: string) => `pouch:${userId}:log`;
/** 한 회원의 복주머니를 쓰거나 거두는 일(질문·환불)을 한 번에 하나만 */
export const memberLock = (userId: string) => `lock:ask:${userId}`;

export async function pouchBalance(userId: string): Promise<number> {
  return Math.max(0, Number(await getRedis().get<number>(pouchKey(userId))) || 0);
}

export async function pouchLog(userId: string): Promise<PouchLog[]> {
  return ((await getRedis().lrange<PouchLog>(pouchLogKey(userId), 0, -1)) ?? []) as PouchLog[];
}

/** 넣기(선물·삼·돌려주기). 잔액과 기록을 같이 바꾼다. onceKey를 주면 넣었다는 표시도 같은 묶음에 남긴다 */
export async function addPouch(userId: string, entry: PouchLog, onceKey?: string): Promise<void> {
  const tx = getRedis().multi().incrby(pouchKey(userId), entry.n).rpush(pouchLogKey(userId), entry);
  if (onceKey) tx.set(onceKey, { at: entry.at });
  await tx.exec();
}

/** 하나 쓰기. 없으면 그대로 두고 false */
export async function takePouch(userId: string, who: DiscipleId, now = new Date()): Promise<{ ok: boolean; left: number }> {
  const redis = getRedis();
  const left = await redis.decr(pouchKey(userId));
  if (left < 0) {
    await redis.incr(pouchKey(userId));
    return { ok: false, left: 0 };
  }
  await redis.rpush(pouchLogKey(userId), { at: now.toISOString(), kind: "use", n: -1, who } satisfies PouchLog);
  return { ok: true, left };
}

/**
 * 산 묶음(주문)마다 남은 개수. 선물을 먼저 쓰고 산 것은 먼저 산 것부터 쓴다(회원 약관 제6조).
 * 돌려준 것은 바로 앞에 쓴 묶음으로 되돌린다 — 질문은 한 번에 하나라 언제나 마지막에 쓴 것이다.
 */
export function lotsLeft(log: PouchLog[]): Map<string, number> {
  type Lot = { orderId?: string; left: number; closed?: boolean };
  const gifts: Lot[] = [];
  const buys: Lot[] = [];
  const spent: Lot[] = [];
  for (const l of log) {
    if (l.kind === "gift") gifts.push({ left: l.n });
    else if (l.kind === "buy") buys.push({ orderId: l.orderId, left: l.n });
    else if (l.kind === "use") {
      const lot = [...gifts, ...buys].find((x) => x.left > 0 && !x.closed);
      if (!lot) continue;
      lot.left--;
      spent.push(lot);
    } else if (l.kind === "back") {
      const lot = spent.pop();
      if (lot && !lot.closed) lot.left++;
      else gifts.push({ left: 1 });
    } else {
      const lot = buys.find((x) => x.orderId === l.orderId);
      if (lot) Object.assign(lot, { left: 0, closed: true });
    }
  }
  return new Map(buys.map((b) => [b.orderId ?? "", b.left]));
}

/** 답을 만들지 못했을 때 바로 돌려준다 */
export const givePouchBack = (userId: string, who: DiscipleId, now = new Date()): Promise<void> => addPouch(userId, { at: now.toISOString(), kind: "back", n: 1, who });
