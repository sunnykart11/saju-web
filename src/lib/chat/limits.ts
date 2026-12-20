/**
 * 무료 대화 비용·악용 막기: 같은 IP 하루 호출 수(대화 3번 = 호출 6회), 하루 전체 비용 상한, 끄기 스위치.
 * 키: `rl:chatday:{ip}:{YYYYMMDD}`(INCR, 2일), `chat:spend:{YYYY-MM-DD}`(마이크로달러 INCRBY, 2일). IP는 키에만 쓰고 로그에 남기지 않는다.
 */
import { getRedis } from "../store";

export const CHAT_CALLS_PER_IP_PER_DAY = 6;
const TWO_DAYS = 2 * 24 * 60 * 60;

const seoulDay = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

export const chatIpKey = (ip: string, at = new Date()) => `rl:chatday:${ip}:${seoulDay(at).replace(/-/g, "")}`;
export const chatSpendKey = (at = new Date()) => `chat:spend:${seoulDay(at)}`;

export function chatEnabled(env = process.env): boolean {
  return env.FREE_CHAT !== "0";
}

/** 하루 전체 상한(달러). 기본 10 */
export function dailyBudgetUsd(env = process.env): number {
  const n = Number(env.FREE_CHAT_DAILY_USD);
  return Number.isFinite(n) && n > 0 ? n : 10;
}

/** 이 IP의 오늘 호출 한 번을 쓴다. 넘으면 false(되돌린다) */
export async function takeChatCall(ip: string, at = new Date()): Promise<boolean> {
  const key = chatIpKey(ip, at);
  const n = await getRedis().incr(key);
  if (n === 1) await getRedis().expire(key, TWO_DAYS);
  if (n > CHAT_CALLS_PER_IP_PER_DAY) {
    await getRedis().decr(key);
    return false;
  }
  return true;
}

export async function budgetLeft(at = new Date(), env = process.env): Promise<boolean> {
  const spent = Number((await getRedis().get<number>(chatSpendKey(at))) ?? 0) / 1_000_000;
  return spent < dailyBudgetUsd(env);
}

export async function addSpend(usd: number, at = new Date()): Promise<void> {
  const key = chatSpendKey(at);
  await getRedis().incrby(key, Math.max(0, Math.round(usd * 1_000_000)));
  await getRedis().expire(key, TWO_DAYS);
}
