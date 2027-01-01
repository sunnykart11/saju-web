import { DISCIPLE_IDS, isDiscipleId, type DiscipleId } from "@/config/disciples";
import { json, refuse } from "@/lib/member/api";
import { sameOrigin } from "@/lib/member/http";
import { markVisit, popularDisciple, roomBase, type OnlineInfo, type TalkCount } from "@/lib/online";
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

/** 세기 전의 몫은 한 번 정해지면 바뀌지 않아 이 서버가 기억해 둔다 */
let before: TalkCount | null = null;
const beforeNow = async (): Promise<TalkCount> => (before ??= await roomBase());

const ID = /^[a-z0-9-]{16,40}$/;

/** 열어 둔 화면이 보내는 소식. 지금까지 다녀간 사람 수와 제자마다 그 대화창에 들어온 사람 수를 돌려준다(lib/online.ts). 누구인지 알 수 있는 것은 받지 않는다 */
export async function POST(request: Request) {
  const nowMs = Date.now();
  if (!sameOrigin(request)) return refuse("origin", 403);
  if (tooMany(clientIp(request), nowMs)) return refuse("busy", 429);
  const body = (await request.json().catch(() => null)) as { visitor?: unknown; where?: unknown } | null;
  // 브라우저에 저장해 둔 번호가 제대로 왔을 때만 다녀간 사람에 넣는다. where: 지금 있는 대화창의 제자
  const visitor = typeof body?.visitor === "string" && ID.test(body.visitor) ? body.visitor : undefined;
  try {
    const [count, base, id] = await Promise.all([markVisit(visitor, isDiscipleId(body?.where) ? body.where : null, nowMs), beforeNow(), popularNow(nowMs)]);
    const talks = Object.fromEntries(DISCIPLE_IDS.map((who) => [who, base[who] + count.rooms[who]])) as TalkCount;
    return json({ visited: count.visited, talks, popular: id } satisfies OnlineInfo);
  } catch {
    return refuse("down", 503);
  }
}
