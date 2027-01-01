/**
 * 첫 화면의 숫자와 '인기' 딱지(2027-01-01). 지어낸 숫자는 쓰지 않는다: 실제로 다녀간 사람과 실제로 대화한 회원만 세고, 어느 기기로 봐도 같은 숫자가 나온다.
 * - 다녀간 사람(지금까지): 화면을 열면 브라우저에 저장해 둔 번호를 받아(components/OnlinePing.tsx) 한 번씩만 센다.
 *   키 `visit:all`(HyperLogLog): 번호는 남지 않고 몇 명인지 어림하는 값만 남는다. 세기 전에 다녀간 사람은 따로 더한다(config/visit-base.ts)
 * - 대화한 사람(지금까지): 제자마다 대화 기록(`talk:{회원}:{제자}`)이 있는 회원 수. 따로 적어 두지 않고 있는 기록을 센다
 * - '인기': 최근 7일 동안 첫 화면에서 가장 많이 눌린 제자
 * 접속 중인 사람 수는 화면에서 빼면서 더 세지 않는다(2027-01-01 밤. 창마다 만든 번호와 있는 곳도 받지 않는다)
 */
import { DISCIPLE_IDS, isDiscipleId, type DiscipleId } from "@/config/disciples";
import { VISIT_BASE } from "@/config/visit-base";
import { seoulDay } from "./member/http";
import { metricKey } from "./metrics";
import { getRedis } from "./store";

const DAY_MS = 86_400_000;

export const VISIT_KEY = "visit:all";
const BASE_AT = Date.parse(`${VISIT_BASE.day}T00:00:00+09:00`);
/** 날짜별로 세던 때의 키(그날과, 배포가 자정을 넘길 때를 생각해 다음 날). 이틀 뒤 저절로 지워지므로 그 전에 누적 쪽으로 옮긴다. 여러 번 옮겨도 값은 같다 */
const OLD_DAY_KEYS = [0, 1].map((d) => `visit:${seoulDay(new Date(BASE_AT + d * DAY_MS))}`);
const OLD_DAYS_UNTIL = BASE_AT + 3 * DAY_MS;

export type TalkCount = Record<DiscipleId, number>;
/** visited: 지금까지 다녀간 사람, talks: 제자마다 지금까지 대화한 회원, popular: '인기'를 붙일 제자 */
export type OnlineInfo = { visited: number; talks: TalkCount; popular: DiscipleId | null };

/** 다녀갔다고 적고 지금까지 다녀간 사람을 센다. visitor: 브라우저에 저장해 둔 번호(없으면 적지 않고 세기만 한다) */
export async function markVisit(visitor: string | undefined, nowMs: number): Promise<number> {
  const tx = getRedis().multi();
  if (visitor) tx.pfadd(VISIT_KEY, visitor);
  if (nowMs < OLD_DAYS_UNTIL) tx.pfmerge(VISIT_KEY, ...OLD_DAY_KEYS);
  tx.pfcount(VISIT_KEY);
  const out = (await tx.exec()) as unknown[];
  return Number(out.at(-1)) + VISIT_BASE.count;
}

/** 제자마다 대화 기록이 있는 회원 수. 탈퇴해 기록이 지워진 회원은 빠진다 */
export async function talkCounts(): Promise<TalkCount> {
  const count: TalkCount = { hong: 0, daon: 0, baek: 0 };
  for (const key of new Set((await getRedis().keys("talk:*")) as string[])) {
    const who = key.slice(key.lastIndexOf(":") + 1);
    if (isDiscipleId(who)) count[who] += 1;
  }
  return count;
}

/** 이만큼은 눌려야 '인기'를 붙인다(한두 명이 누른 것으로 정하지 않게) */
const POPULAR_MIN = 10;

/** 최근 7일(서울 날짜) 동안 첫 화면에서 가장 많이 눌린 제자. 아직 적게 눌렸거나 똑같이 눌렸으면 없다 */
export async function popularDisciple(nowMs: number): Promise<DiscipleId | null> {
  const days = await Promise.all(Array.from({ length: 7 }, (_, i) => getRedis().hgetall<Record<string, number>>(metricKey(new Date(nowMs - i * DAY_MS)))));
  const [first, second] = DISCIPLE_IDS.map((id) => ({ id, n: days.reduce((sum, d) => sum + Number(d?.[`home_click:${id}`] ?? 0), 0) })).sort((a, b) => b.n - a.n);
  return first.n >= POPULAR_MIN && first.n > second.n ? first.id : null;
}
