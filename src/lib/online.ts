/**
 * 첫 화면의 숫자와 '인기' 딱지(2027-01-01). 지어낸 숫자는 쓰지 않는다: 실제로 다녀간 사람만 세고, 어느 기기로 봐도 같은 숫자가 나온다.
 * - 다녀간 사람(지금까지): 화면을 열면 브라우저에 저장해 둔 번호를 받아(components/OnlinePing.tsx) 한 번씩만 센다.
 *   키 `visit:all`(HyperLogLog): 번호는 남지 않고 몇 명인지 어림하는 값만 남는다. 세기 전에 다녀간 사람은 따로 더한다(config/visit-base.ts)
 * - 제자마다 "N명 대화"(지금까지): 그 제자의 대화창에 들어온 사람. 가입하지 않은 사람도, 질문하지 않고 나간 사람도 센다(2027-01-01 밤 사용자 결정).
 *   키 `visit:all:{제자}`(HyperLogLog)에 같은 번호로 세고, 세기 전의 몫은 그때 대화 기록이 있던 회원 수를 한 번 적어 두고(`visit:base`) 더한다
 * - '인기': 최근 7일 동안 첫 화면에서 가장 많이 눌린 제자
 * 접속 중인 사람 수는 화면에서 빼면서 더 세지 않는다(2027-01-01 밤. 창마다 만든 번호는 받지 않는다)
 */
import { DISCIPLE_IDS, isDiscipleId, type DiscipleId } from "@/config/disciples";
import { ROOM_BASE, VISIT_BASE } from "@/config/visit-base";
import { seoulDay } from "./member/http";
import { metricKey } from "./metrics";
import { getRedis } from "./store";

const DAY_MS = 86_400_000;

export const VISIT_KEY = "visit:all";
export const roomKey = (who: DiscipleId): string => `${VISIT_KEY}:${who}`;
export const ROOM_BASE_KEY = "visit:base";
const BASE_AT = Date.parse(`${VISIT_BASE.day}T00:00:00+09:00`);
/** 날짜별로 세던 때의 키(그날과, 배포가 자정을 넘길 때를 생각해 다음 날). 이틀 뒤 저절로 지워지므로 그 전에 누적 쪽으로 옮긴다. 여러 번 옮겨도 값은 같다 */
const OLD_DAY_KEYS = [0, 1].map((d) => `visit:${seoulDay(new Date(BASE_AT + d * DAY_MS))}`);
const OLD_DAYS_UNTIL = BASE_AT + 3 * DAY_MS;

export type TalkCount = Record<DiscipleId, number>;
const perDisciple = (of: (who: DiscipleId) => number): TalkCount => Object.fromEntries(DISCIPLE_IDS.map((id) => [id, of(id)])) as TalkCount;

/** visited: 지금까지 다녀간 사람, talks: 제자마다 지금까지 그 대화창에 들어온 사람, popular: '인기'를 붙일 제자 */
export type OnlineInfo = { visited: number; talks: TalkCount; popular: DiscipleId | null };

/**
 * 다녀갔다고 적고 센다. visitor: 브라우저에 저장해 둔 번호(없으면 적지 않고 세기만 한다), where: 지금 있는 대화창의 제자.
 * visited: 지금까지 다녀간 사람, rooms: 제자마다 세기 시작한 뒤로 그 대화창에 들어온 사람
 */
export async function markVisit(visitor: string | undefined, where: DiscipleId | null, nowMs: number): Promise<{ visited: number; rooms: TalkCount }> {
  const tx = getRedis().multi();
  if (visitor) {
    tx.pfadd(VISIT_KEY, visitor);
    if (where) tx.pfadd(roomKey(where), visitor);
  }
  if (nowMs < OLD_DAYS_UNTIL) {
    tx.pfmerge(VISIT_KEY, ...OLD_DAY_KEYS);
    for (const who of DISCIPLE_IDS) tx.pfmerge(roomKey(who), ...OLD_DAY_KEYS.map((key) => `${key}:${who}`));
  }
  // 세는 것은 맨 뒤에: 전체, 그다음 제자 차례
  tx.pfcount(VISIT_KEY);
  for (const who of DISCIPLE_IDS) tx.pfcount(roomKey(who));
  const [all, ...each] = ((await tx.exec()) as unknown[]).slice(-1 - DISCIPLE_IDS.length).map(Number);
  return { visited: all + VISIT_BASE.count, rooms: perDisciple((who) => each[DISCIPLE_IDS.indexOf(who)] ?? 0) };
}

/** 제자마다 대화 기록이 있는 회원 수 */
export async function talkCounts(): Promise<TalkCount> {
  const count = perDisciple(() => 0);
  for (const key of new Set((await getRedis().keys("talk:*")) as string[])) {
    const who = key.slice(key.lastIndexOf(":") + 1);
    if (isDiscipleId(who)) count[who] += 1;
  }
  return count;
}

/**
 * 대화창에 들어온 사람을 세기 전에 이미 그 제자와 대화한 사람. 처음 한 번, 그때 대화 기록이 있는 회원 수를 적어 두고 그 뒤로는 바꾸지 않는다
 * (회원 수를 계속 더하면 들어온 사람으로 이미 센 회원을 두 번 세게 된다). 확인해 적어 둔 수(config ROOM_BASE)가 더 크면 그 수를 쓴다
 */
export async function roomBase(): Promise<TalkCount> {
  const redis = getRedis();
  const read = async () => (await redis.hgetall<Record<string, number>>(ROOM_BASE_KEY)) ?? {};
  let saved = await read();
  if (DISCIPLE_IDS.some((id) => saved[id] == null)) {
    const talked = await talkCounts();
    await Promise.all(DISCIPLE_IDS.map((id) => redis.hsetnx(ROOM_BASE_KEY, id, talked[id])));
    saved = await read();
  }
  return perDisciple((who) => Math.max(Number(saved[who] ?? 0), ROOM_BASE[who]));
}

/** 이만큼은 눌려야 '인기'를 붙인다(한두 명이 누른 것으로 정하지 않게) */
const POPULAR_MIN = 10;

/** 최근 7일(서울 날짜) 동안 첫 화면에서 가장 많이 눌린 제자. 아직 적게 눌렸거나 똑같이 눌렸으면 없다 */
export async function popularDisciple(nowMs: number): Promise<DiscipleId | null> {
  const days = await Promise.all(Array.from({ length: 7 }, (_, i) => getRedis().hgetall<Record<string, number>>(metricKey(new Date(nowMs - i * DAY_MS)))));
  const [first, second] = DISCIPLE_IDS.map((id) => ({ id, n: days.reduce((sum, d) => sum + Number(d?.[`home_click:${id}`] ?? 0), 0) })).sort((a, b) => b.n - a.n);
  return first.n >= POPULAR_MIN && first.n > second.n ? first.id : null;
}
