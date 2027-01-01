/**
 * 첫 화면의 초록 불(지금 접속 중인 사람 수)과 '인기' 딱지(2027-01-01). 지어낸 숫자는 쓰지 않는다: 화면을 실제로 열어 둔 사람만 세고, 어느 기기로 봐도 같은 숫자가 나온다.
 * 화면이 보이는 동안 60초마다 소식을 받고(components/OnlinePing.tsx) ALIVE_MS 안에 소식이 있던 사람을 센다. 창마다 새로 만든 번호뿐이라 누구인지는 모른다.
 * 키 `online`(정렬 집합): 번호 → 시각×10 + 있는 곳. 있는 곳을 점수에 넣어 한 사람이 화면을 옮겨 다녀도 한 번만 센다
 */
import { DISCIPLE_IDS, type DiscipleId } from "@/config/disciples";
import { metricKey } from "./metrics";
import { getRedis } from "./store";

const KEY = "online";
/** 소식이 이만큼 없으면 나간 것으로 본다(한 번은 놓쳐도 남는다) */
const ALIVE_MS = 130_000;
/** 있는 곳. 0은 제자의 대화창이 아닌 곳 */
const PLACES: readonly (DiscipleId | null)[] = [null, ...DISCIPLE_IDS];

/** 제자마다 그 대화창을 열어 둔 사람 수, total: 사이트 전체(나를 포함해서) */
export type OnlineCount = Record<DiscipleId, number> & { total: number };
export type OnlineInfo = OnlineCount & { popular: DiscipleId | null };

/** 나 여기 있다고 적고, 지금 있는 사람을 센다 */
export async function markOnline(id: string, where: DiscipleId | null, nowMs: number): Promise<OnlineCount> {
  const [, rows] = (await getRedis()
    .multi()
    .zadd(KEY, { score: nowMs * 10 + PLACES.indexOf(where), member: id })
    .zrange(KEY, 0, -1, { withScores: true })
    .expire(KEY, 300)
    .exec()) as [unknown, (string | number)[], unknown];
  const gone = (nowMs - ALIVE_MS) * 10;
  // [번호, 점수, 번호, 점수, …]
  const scores = rows.filter((_, i) => i % 2).map(Number);
  const here = scores.filter((s) => s >= gone);
  if (here.length < scores.length) await getRedis().zremrangebyscore(KEY, 0, gone - 1);
  const at = (who: DiscipleId) => here.filter((s) => PLACES[s % 10] === who).length;
  return { hong: at("hong"), daon: at("daon"), baek: at("baek"), total: here.length };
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
