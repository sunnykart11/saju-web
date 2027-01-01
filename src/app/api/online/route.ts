import type { DiscipleId } from "@/config/disciples";
import { json, refuse } from "@/lib/member/api";
import { sameOrigin } from "@/lib/member/http";
import { markVisit, popularDisciple, talkCounts, type OnlineInfo, type TalkCount } from "@/lib/online";
import { clientIp } from "@/lib/rate-limit";

/** 같은 IP에서 1분에 받는 소식 수. 통신사 IP는 여럿이 함께 써서 넉넉하게 둔다. 자주 오는 요청이라 Redis 대신 이 서버의 기억으로만 센다 */
const MAX = 200;
let minute = { at: 0, hits: new Map<string, number>() };
function tooMany(ip: string, nowMs: number): boolean {
  const at = Math.floor(nowMs / 60_000);
  if (minute.at !== at) minute = { at, hits: new Map() };
  const n = (minute.hits.get(ip) ?? 0) + 1;
  minute.hits.set(ip, n);
  return n > MAX;
}

/** '인기'는 천천히 바뀌어 30분에 한 번만 다시 센다 */
const POPULAR_MS = 30 * 60_000;
let popular: { id: DiscipleId | null; until: number } = { id: null, until: 0 };
async function popularNow(nowMs: number): Promise<DiscipleId | null> {
  if (nowMs >= popular.until) popular = { id: await popularDisciple(nowMs), until: nowMs + POPULAR_MS };
  return popular.id;
}

/** 대화한 사람 수도 천천히 늘어 5분에 한 번만 다시 센다 */
const TALKS_MS = 5 * 60_000;
let talks: { count: TalkCount; until: number } | null = null;
async function talksNow(nowMs: number): Promise<TalkCount> {
  if (!talks || nowMs >= talks.until) talks = { count: await talkCounts(), until: nowMs + TALKS_MS };
  return talks.count;
}

const ID = /^[a-z0-9-]{16,40}$/;

/** 열어 둔 화면이 보내는 소식. 지금까지 다녀간 사람 수와 제자마다 대화한 사람 수를 돌려준다(lib/online.ts). 누구인지 알 수 있는 것은 받지 않는다 */
export async function POST(request: Request) {
  const nowMs = Date.now();
  if (!sameOrigin(request)) return refuse("origin", 403);
  if (tooMany(clientIp(request), nowMs)) return refuse("busy", 429);
  const body = (await request.json().catch(() => null)) as { visitor?: unknown } | null;
  // 브라우저에 저장해 둔 번호가 제대로 왔을 때만 다녀간 사람에 넣는다. 전에 열어 둔 화면이 함께 보내는 다른 값은 읽지 않는다
  const visitor = typeof body?.visitor === "string" && ID.test(body.visitor) ? body.visitor : undefined;
  try {
    const [visited, count, id] = await Promise.all([markVisit(visitor, nowMs), talksNow(nowMs), popularNow(nowMs)]);
    return json({ visited, talks: count, popular: id } satisfies OnlineInfo);
  } catch {
    return refuse("down", 503);
  }
}
