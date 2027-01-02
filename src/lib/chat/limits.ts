/**
 * 무료 대화 비용·악용 막기(하루 비용 상한은 가입하지 않은 손님에게 무료로 들려주는 제자의 답과 함께 쓴다, disciple/guest.ts): 같은 IP 하루 호출 수(대화 5번 = 호출 10회), 하루 전체 비용 상한, 끄기 스위치. 기기당 하루 1번은 chat/device.ts.
 * 키: `rl:chatday:{ip}:{YYYYMMDD}`(INCR, 2일), `chat:spend:{YYYY-MM-DD}`(마이크로달러 INCRBY, 2일). IP는 키에만 쓰고 로그에 남기지 않는다.
 */
import { getRedis } from "../store";

/** 같은 IP 하루 호출 수: 대화 5번(=10회). 같은 와이파이의 여러 사람은 통과시키고 한 곳에서 계속 돌리는 것만 막는다(기기당 1번은 화면이 센다) */
export const CHAT_CALLS_PER_IP_PER_DAY = 10;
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

export async function addSpend(usd: number, at = new Date(), env = process.env): Promise<void> {
  const key = chatSpendKey(at);
  const totalMicro = await getRedis().incrby(key, Math.max(0, Math.round(usd * 1_000_000)));
  await getRedis().expire(key, TWO_DAYS);
  await alertBudget(Number(totalMicro) / 1_000_000, at, env);
}

export const chatAlertKey = (pct: 80 | 100, at = new Date()) => `chat:alert:${seoulDay(at)}:${pct}`;

/**
 * 하루 상한의 80%·100%에 닿으면 운영자(OPS_EMAIL)에게 메일을 하루 한 번씩 보낸다(2026-12-24).
 * 한 번만 보내려고 `chat:alert:{날짜}:{80|100}`을 SET NX로 잡는다. 메일에는 날짜·금액만(고객 정보 없음).
 */
async function alertBudget(spentUsd: number, at: Date, env: NodeJS.ProcessEnv): Promise<void> {
  const budget = dailyBudgetUsd(env);
  for (const pct of [80, 100] as const) {
    if (spentUsd < (budget * pct) / 100) continue;
    const got = await getRedis().set(chatAlertKey(pct, at), "1", { nx: true, ex: TWO_DAYS });
    if (got !== "OK") continue;
    const day = seoulDay(at);
    const { opsMail } = await import("../ops-mail");
    await opsMail(
      `chat-${day}`,
      `[무료 대화] 오늘 AI 비용이 하루 상한의 ${pct}%에 닿았어요 (${day})`,
      [
        `날짜(한국 시간): ${day}`,
        `오늘 무료 대화와, 가입하지 않은 손님에게 무료로 들려준 제자의 답에 쓴 AI 비용: $${spentUsd.toFixed(3)}`,
        `하루 상한(FREE_CHAT_DAILY_USD): $${budget}`,
        pct === 100
          ? "상한에 닿아 오늘 남은 시간 동안 무료 대화는 AI 없이 '지금 아씨가 잠깐 자리를 비웠어' 안내 + [내 풀이 먼저 보기 · 무료]로 결제 직전 화면에 넘어가고, 손님이 적은 질문은 리포트가 답합니다. 제자들은 미리 들려주지 않고 가입한 뒤에 답합니다. 상한을 올리려면 Vercel 환경변수 FREE_CHAT_DAILY_USD를 바꾸고 다시 배포하세요."
          : "이 속도면 오늘 상한에 닿을 수 있어요. 필요하면 Vercel 환경변수 FREE_CHAT_DAILY_USD를 올리세요.",
      ],
      `chatbudget${pct}`,
    );
  }
}

export type ChatBudgetStatus = {
  /** 한국 날짜 */
  date: string;
  spentUsd: number;
  /** 지금 적용된 하루 상한(FREE_CHAT_DAILY_USD, 없으면 10) */
  budgetUsd: number;
  /** 환경변수로 정한 값인지(아니면 코드 기본값) */
  budgetFromEnv: boolean;
  percent: number;
  /** FREE_CHAT=0이면 false */
  enabled: boolean;
  /** 오늘 80%·100% 알림 메일을 보냈는지 */
  alerted: { 80: boolean; 100: boolean };
  /** 대화 1번 약 $0.032 기준 어림 */
  approxChats: number;
};

/** 관리 화면용: 오늘 무료 대화 비용과 지금 적용된 상한 */
export async function chatBudgetStatus(at = new Date(), env = process.env): Promise<ChatBudgetStatus> {
  const spentUsd = Number((await getRedis().get<number>(chatSpendKey(at))) ?? 0) / 1_000_000;
  const budgetUsd = dailyBudgetUsd(env);
  const [a80, a100] = await Promise.all([getRedis().get(chatAlertKey(80, at)), getRedis().get(chatAlertKey(100, at))]);
  const n = Number(env.FREE_CHAT_DAILY_USD);
  return {
    date: seoulDay(at),
    spentUsd: Math.round(spentUsd * 1000) / 1000,
    budgetUsd,
    budgetFromEnv: Number.isFinite(n) && n > 0,
    percent: Math.round((spentUsd / budgetUsd) * 100),
    enabled: chatEnabled(env),
    alerted: { 80: a80 != null, 100: a100 != null },
    approxChats: Math.round(spentUsd / 0.032),
  };
}
