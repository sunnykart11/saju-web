/**
 * 첫 화면의 초록 불(지금 접속 중인 사람 수), 오늘 다녀간 사람 수, '인기' 딱지(2027-01-01). 지어낸 숫자는 쓰지 않는다: 화면을 실제로 열어 본 사람만 세고(세기 시작한 날만 그 전에 다녀간 사람을 더한다, config/visit-base.ts), 어느 기기로 봐도 같은 숫자가 나온다.
 * 화면이 보이는 동안 60초마다 소식을 받고(components/OnlinePing.tsx) ALIVE_MS 안에 소식이 있던 사람을 센다. 창마다 새로 만든 번호뿐이라 누구인지는 모른다.
 * 키 `online`(정렬 집합): 번호 → 시각×10 + 있는 곳. 있는 곳을 점수에 넣어 한 사람이 화면을 옮겨 다녀도 한 번만 센다
 * 키 `visit:{날짜}`(HyperLogLog): 브라우저마다 저장해 둔 번호로 그날 다녀간 사람을 한 번씩 센다. 번호는 남지 않고 몇 명인지 어림하는 값만 남는다.
 * `visit:{날짜}:{제자}`는 그 제자의 대화창에 다녀간 사람이다
 */
import { DISCIPLE_IDS, type DiscipleId } from "@/config/disciples";
import { VISIT_BASE } from "@/config/visit-base";
import { seoulDay } from "./member/http";
import { metricKey } from "./metrics";
import { getRedis } from "./store";

const KEY = "online";
/** 소식이 이만큼 없으면 나간 것으로 본다(한 번은 놓쳐도 남는다) */
const ALIVE_MS = 130_000;
/** 있는 곳. 0은 제자의 대화창이 아닌 곳 */
const PLACES: readonly (DiscipleId | null)[] = [null, ...DISCIPLE_IDS];

/** 날짜(서울)마다 하나씩 */
export const visitKey = (at: Date): string => `visit:${seoulDay(at)}`;
const VISIT_TTL = 2 * 24 * 60 * 60;

/** 제자마다 그 대화창을 열어 둔 사람 수, total: 사이트 전체(나를 포함해서), today: 오늘 다녀간 사람, visits: 제자마다 오늘 그 대화창에 다녀간 사람 */
export type OnlineCount = Record<DiscipleId, number> & { total: number; today: number; visits: Record<DiscipleId, number> };
export type OnlineInfo = OnlineCount & { popular: DiscipleId | null };

/** 나 여기 있다고 적고, 지금 있는 사람과 오늘 다녀간 사람(전체와 제자별)을 센다. visitor: 브라우저에 저장해 둔 번호(없으면 오늘 다녀간 사람에는 넣지 않는다) */
export async function markOnline(id: string, where: DiscipleId | null, nowMs: number, visitor?: string): Promise<OnlineCount> {
  const now = new Date(nowMs);
  const day = visitKey(now);
  const placeKey = (who: DiscipleId) => `${day}:${who}`;
  const tx = getRedis()
    .multi()
    .zadd(KEY, { score: nowMs * 10 + PLACES.indexOf(where), member: id })
    .zrange(KEY, 0, -1, { withScores: true })
    .expire(KEY, 300);
  if (visitor) {
    for (const key of where ? [day, placeKey(where)] : [day]) {
      tx.pfadd(key, visitor);
      tx.expire(key, VISIT_TTL);
    }
  }
  // 세는 것은 맨 뒤에: 전체, 그다음 제자 차례
  for (const key of [day, ...DISCIPLE_IDS.map(placeKey)]) tx.pfcount(key);
  const out = (await tx.exec()) as unknown[];
  const rows = out[1] as (string | number)[];
  const [all, ...each] = out.slice(-1 - DISCIPLE_IDS.length).map(Number);
  // 세기 시작한 날(config/visit-base.ts)만: 전체에는 그 전에 다녀간 사람을 더하고, 제자별은 그 전부터 센 '첫 화면에서 누른 수'가 더 크면 그 수를 쓴다
  const first = seoulDay(now) === VISIT_BASE.day;
  const today = all + (first ? VISIT_BASE.count : 0);
  const clicks = first ? await getRedis().hgetall<Record<string, number>>(metricKey(now)) : null;
  const visit = (who: DiscipleId) => Math.max(each[DISCIPLE_IDS.indexOf(who)] ?? 0, Number(clicks?.[`home_click:${who}`] ?? 0));
  const gone = (nowMs - ALIVE_MS) * 10;
  // [번호, 점수, 번호, 점수, …]
  const scores = rows.filter((_, i) => i % 2).map(Number);
  const here = scores.filter((s) => s >= gone);
  if (here.length < scores.length) await getRedis().zremrangebyscore(KEY, 0, gone - 1);
  const at = (who: DiscipleId) => here.filter((s) => PLACES[s % 10] === who).length;
  return { hong: at("hong"), daon: at("daon"), baek: at("baek"), total: here.length, today, visits: { hong: visit("hong"), daon: visit("daon"), baek: visit("baek") } };
}

const DAY_MS = 86_400_000;
/** 이만큼은 눌려야 '인기'를 붙인다(한두 명이 누른 것으로 정하지 않게) */
const POPULAR_MIN = 10;

/** 최근 7일(서울 날짜) 동안 첫 화면에서 가장 많이 눌린 제자. 아직 적게 눌렸거나 똑같이 눌렸으면 없다 */
export async function popularDisciple(nowMs: number): Promise<DiscipleId | null> {
  const days = await Promise.all(Array.from({ length: 7 }, (_, i) => getRedis().hgetall<Record<string, number>>(metricKey(new Date(nowMs - i * DAY_MS)))));
  const [first, second] = DISCIPLE_IDS.map((id) => ({ id, n: days.reduce((sum, d) => sum + Number(d?.[`home_click:${id}`] ?? 0), 0) })).sort((a, b) => b.n - a.n);
  return first.n >= POPULAR_MIN && first.n > second.n ? first.id : null;
}
