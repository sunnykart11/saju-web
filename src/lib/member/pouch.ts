/**
 * 복주머니 통장. 잔액은 pouch:{userId}(정수), 오간 기록은 pouch:{userId}:log.
 * 잔액과 기록은 언제나 한 묶음(MULTI)으로 같이 바꾼다. 쓰기는 하나 빼 보고 모자라면 되돌린다.
 */
import type { DiscipleId } from "@/config/disciples";
import { getRedis, getRedisOnce } from "../store";

export type PouchLog = {
  at: string;
  /** 선물 · 삼 · 씀 · 돌려줌(답을 못 만듦) · 환불 */
  kind: "gift" | "buy" | "use" | "back" | "refund";
  /** 늘거나 준 개수 */
  n: number;
  orderId?: string;
  who?: DiscipleId;
  /** back 가운데 상담 전화를 안내한 답이라 받지 않은 것(답을 못 만든 것이 아니다) */
  free?: true;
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

/** 저장소가 답하지 않을 때 보내 보는 횟수와 다시 보내기까지의 시간 */
const TRIES = 3;
const WAIT_MS = 300;

/**
 * 잔액과 기록을 한 묶음으로 바꾸고 새 잔액을 준다. onceKey를 주면 넣었다는 표시도 같은 묶음에 남긴다.
 * 저장소의 답을 못 받으면 들어갔는지 알 수 없다. 그때는 기록에 이 줄이 있는지 보고, 없을 때만 다시 보낸다(두 번 들어가지 않게).
 */
async function change(userId: string, entry: PouchLog, onceKey?: string): Promise<number> {
  const line = JSON.stringify(entry);
  for (let i = 1; ; i++) {
    const tx = getRedisOnce().multi().incrby(pouchKey(userId), entry.n).rpush(pouchLogKey(userId), entry);
    if (onceKey) tx.set(onceKey, { at: entry.at });
    try {
      return Number((await tx.exec())[0]);
    } catch (e) {
      await new Promise((ok) => setTimeout(ok, WAIT_MS * i));
      if ((await pouchLog(userId)).some((l) => JSON.stringify(l) === line)) return Number(await getRedis().get<number>(pouchKey(userId)));
      if (i === TRIES) throw e;
    }
  }
}

/** 넣기(선물·삼·돌려주기). onceKey: 같은 것을 두 번 넣지 않게 남기는 표시 */
export async function addPouch(userId: string, entry: PouchLog, onceKey?: string): Promise<void> {
  await change(userId, entry, onceKey);
}

/** 하나 쓰기. 없으면 그대로 두고 false */
export async function takePouch(userId: string, who: DiscipleId, now = new Date()): Promise<{ ok: boolean; left: number }> {
  if ((await pouchBalance(userId)) < 1) return { ok: false, left: 0 };
  const entry: PouchLog = { at: now.toISOString(), kind: "use", n: -1, who };
  const left = await change(userId, entry);
  if (left >= 0) return { ok: true, left };
  // 그사이 다른 요청이 마지막 하나를 썼다
  await getRedisOnce().multi().incrby(pouchKey(userId), 1).lrem(pouchLogKey(userId), -1, entry).exec();
  return { ok: false, left: 0 };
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

/** 답을 만들지 못했을 때 바로 돌려준다. free: 상담 전화를 안내한 답이라 받지 않는 것 */
export const givePouchBack = (userId: string, who: DiscipleId, now = new Date(), free = false): Promise<void> => addPouch(userId, { at: now.toISOString(), kind: "back", n: 1, who, ...(free ? { free } : {}) });
