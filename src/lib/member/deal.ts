/**
 * 가입 뒤 24시간 복주머니 할인(2027-01-01 사용자 결정): 새로 가입한 때부터 24시간 동안 11개를 7,900원에 판다(config/pouch.ts POUCH_DEAL).
 * 시간은 서버가 재고, 주문을 만들 때의 값으로 결제한다. 이 기능이 생기기 전에 가입한 회원과, 선물을 받고 탈퇴했다가 다시 온 사람에게는 열리지 않는다.
 */
import { getPouchPack, POUCH_DEAL, type PouchPack } from "@/config/pouch";
import { getRedis } from "../store";
import { giftedBefore } from "./gift";
import type { Member } from "./members";

const DEAL_MS = POUCH_DEAL.hours * 60 * 60 * 1000;

export type DealInfo = {
  /** 남은 시간(ms). 폰 시계가 틀려도 맞게 세도록 끝나는 시각이 아니라 남은 시간을 준다 */
  left: number;
  /** 이 값에 이미 샀는가(할인 창을 또 띄우지 않는다. 시간 안이면 더 살 수는 있다) */
  bought: boolean;
  /** 이 폰의 시계로 끝나는 시각. 화면이 채운다(use-me.ts) */
  endsAt?: string;
};

/** 막 가입한 회원에게 할인을 연다. 가입 선물을 주면 선물을 받은 사람으로 남으므로 그 전에 부른다 */
export async function startDeal(m: Member, now: Date): Promise<void> {
  if (!(await giftedBefore(m))) await getRedis().hset(`member:${m.userId}`, { dealAt: now.toISOString() });
}

/** 지금 할인 중이면 그 정보, 아니면 null */
export function dealOf(m: Member, now = new Date()): DealInfo | null {
  const left = Date.parse(m.dealAt ?? "") + DEAL_MS - now.getTime();
  return left > 0 ? { left: Math.min(left, DEAL_MS), bought: Boolean(m.dealBoughtAt) } : null;
}

/** 이 회원에게 지금 파는 묶음과 값 */
export function packFor(m: Member, id: unknown, now = new Date()): PouchPack | undefined {
  const pack = getPouchPack(id);
  return pack && pack.id === POUCH_DEAL.pack && dealOf(m, now) ? { ...pack, price: POUCH_DEAL.price, deal: true } : pack;
}

/** 할인 값에 샀다고 적는다 */
export const markDealBought = async (userId: string, now: Date): Promise<void> => void (await getRedis().hset(`member:${userId}`, { dealBoughtAt: now.toISOString() }));
