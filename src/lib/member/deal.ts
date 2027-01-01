/**
 * 24시간 복주머니 할인(2027-01-01 사용자 결정): 11개를 7,900원에 판다(config/pouch.ts POUCH_DEAL).
 *  - 새로 가입하면 가입한 때부터 24시간
 *  - 이 할인이 생기기 전에 가입한 회원은 다시 들어온 때부터 24시간(같은 날 저녁 사용자 결정)
 *  - 선물을 받고 탈퇴했다가 다시 가입한 사람에게는 열리지 않는다(탈퇴와 가입을 되풀이해 늘 할인가로 사지 못하게)
 * 시간은 서버가 재고, 주문을 만들 때의 값으로 결제한다.
 */
import { getPouchPack, POUCH_DEAL, type PouchPack } from "@/config/pouch";
import { withLock } from "../lock";
import { getRedis } from "../store";
import { giftedBefore } from "./gift";
import { getMember, type Member } from "./members";
import { memberLock } from "./pouch";

const DEAL_MS = POUCH_DEAL.hours * 60 * 60 * 1000;

export type DealInfo = {
  /** 남은 시간(ms). 폰 시계가 틀려도 맞게 세도록 끝나는 시각이 아니라 남은 시간을 준다 */
  left: number;
  /** 이 값에 이미 샀는가(할인 창을 또 띄우지 않는다. 시간 안이면 더 살 수는 있다) */
  bought: boolean;
  /** 이 폰의 시계로 끝나는 시각. 화면이 채운다(use-me.ts) */
  endsAt?: string;
};

/** 막 가입한 회원에게 할인을 연다. 선물을 받고 탈퇴했다 다시 온 사람이면 열지 않는다고 적어 둔다. 가입 선물을 주면 선물을 받은 사람으로 남으므로 그 전에 부른다 */
export async function startDeal(m: Member, now: Date): Promise<void> {
  await getRedis().hset(`member:${m.userId}`, (await giftedBefore(m)) ? { dealSkip: "rejoin" } : { dealAt: now.toISOString() });
}

/**
 * 할인이 열린 적 없는 회원(이 할인이 생기기 전에 가입했다)이 다시 들어왔다: 지금부터 24시간을 연다.
 * 탈퇴와 겹쳐 지운 회원의 기록이 다시 생기지 않게 회원 잠금을 잡는다. 답을 받는 중이라 못 잡으면 다음에 들어올 때 연다
 */
export async function openDeal(m: Member, now = new Date()): Promise<Member> {
  if (m.dealAt || m.dealSkip) return m;
  const opened = await withLock(memberLock(m.userId), 10, async () => {
    const fresh = await getMember(m.userId);
    if (!fresh || fresh.dealAt || fresh.dealSkip) return fresh;
    const dealAt = now.toISOString();
    await getRedis().hset(`member:${m.userId}`, { dealAt });
    return { ...fresh, dealAt };
  });
  return opened ?? m;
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
