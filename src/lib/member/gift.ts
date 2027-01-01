/**
 * 가입 선물(복주머니 1개): 한 사람 한 번(탈퇴하고 다시 가입해도), 같은 폰에서도 한 번. 계속 새로 가입해 공짜로 쓰는 것을 막는다.
 * 같은 인터넷 주소나 하루 상한에 걸리면 버리지 않고 미뤘다가 다음 날 들어올 때 준다.
 */
import { SIGNUP_GIFT } from "@/config/pouch";
import { opsMail } from "../ops-mail";
import { getRedis } from "../store";
import { seoulDay } from "./http";
import type { Member } from "./members";
import { addPouch } from "./pouch";
import { hmac } from "./secret";
import { DEVICE_TTL } from "./session";

/** 같은 IP 하루 선물 수. 통신사는 여러 손님이 한 주소를 함께 쓰므로 넉넉히 둔다 */
const GIFTS_PER_IP_PER_DAY = 10;
const TWO_DAYS = 2 * 24 * 60 * 60;

/** given: 방금 줌 · had: 받음 · device: 이 폰이나 이 사람에게 이미 나감 · later: 오늘은 못 주고 다음에 줌 */
export type GiftResult = "given" | "had" | "device" | "later";

const deviceKey = (deviceId: string) => `gift:${deviceId}`;
/** 탈퇴한 뒤에도 남는 값이라 회원 기록의 확인값을 그대로 쓰지 않고 한 번 더 바꾼다 */
const personKey = (m: Member) => `gift:${hmac("gift", `${m.via}:${m.keyHash}`)}`;
/** 전에 가입해 선물을 받은 적이 있는 사람인가(탈퇴하고 다시 가입했다) */
export const giftedBefore = async (m: Member): Promise<boolean> => Boolean(await getRedis().get(personKey(m)));
const ipKey = (ip: string, day: string) => `rl:gift:${ip}:${day.replace(/-/g, "")}`;
const countKey = (day: string) => `gift:count:${day}`;

function dailyMax(env: Record<string, string | undefined>): number {
  const n = Number(env.GIFT_DAILY_MAX);
  return Number.isInteger(n) && n > 0 ? n : 500;
}

async function countUp(key: string): Promise<number> {
  const n = await getRedis().incr(key);
  if (n === 1) await getRedis().expire(key, TWO_DAYS);
  return n;
}

/** 지금 새로 가입하면 선물을 줄 수 있는가. 세지 않고 보기만 한다(가입을 권하는 화면이 못 줄 선물을 약속하지 않게) */
export async function giftReady(args: { deviceId: string; ip: string; now?: Date; env?: Record<string, string | undefined> }): Promise<boolean> {
  const { deviceId, ip, now = new Date(), env = process.env } = args;
  const day = seoulDay(now);
  const [device, fromIp, today] = await getRedis().mget<(string | number | null)[]>(deviceKey(deviceId), ipKey(ip, day), countKey(day));
  return !device && Number(fromIp ?? 0) < GIFTS_PER_IP_PER_DAY && Number(today ?? 0) < dailyMax(env);
}

export async function giveSignupGift(args: { member: Member; deviceId: string; ip: string; now?: Date; env?: Record<string, string | undefined> }): Promise<GiftResult> {
  const { member, deviceId, ip, now = new Date(), env = process.env } = args;
  if (member.giftAt) return "had";
  if (member.giftSkip) return member.giftSkip;
  const redis = getRedis();
  const memberKey = `member:${member.userId}`;
  if ((await redis.mget(deviceKey(deviceId), personKey(member))).some(Boolean)) {
    await redis.hset(memberKey, { giftSkip: "device" });
    return "device";
  }
  const day = seoulDay(now);
  if ((await countUp(ipKey(ip, day))) > GIFTS_PER_IP_PER_DAY) return "later";
  const max = dailyMax(env);
  const today = await countUp(countKey(day));
  if (today > max) {
    if (today === max + 1) await opsMail(`gift-${day}`, `[제자 상담소] 오늘 가입 선물이 상한에 닿았어요 (${day})`, [`하루 상한(GIFT_DAILY_MAX): ${max}개`, "오늘 더 가입한 손님은 다음 날 들어올 때 선물을 받습니다."], "giftmax");
    return "later";
  }
  // 이 폰과 이 회원에게 각각 한 번만(동시에 두 번 와도 하나만 통과한다)
  if ((await redis.set(deviceKey(deviceId), "1", { nx: true, ex: DEVICE_TTL })) !== "OK") return "had";
  if (!(await redis.hsetnx(memberKey, "giftAt", now.toISOString()))) return "had";
  await redis.set(personKey(member), "1", { ex: DEVICE_TTL });
  await addPouch(member.userId, { at: now.toISOString(), kind: "gift", n: SIGNUP_GIFT });
  return "given";
}
