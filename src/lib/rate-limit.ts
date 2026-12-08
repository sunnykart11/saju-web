import { getRedis } from "./store";

/** 같은 키(예: IP)에서 1분에 max번까지. 넘으면 false. 키(rl:{용도}:{id}:{분})는 2분 뒤 사라진다 */
export async function allowPerMinute(scope: string, id: string, max: number, now = new Date()): Promise<boolean> {
  const minute = now.toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const key = `rl:${scope}:${id}:${minute}`;
  const n = await getRedis().incr(key);
  if (n === 1) await getRedis().expire(key, 120);
  return n <= max;
}

/** 요청 IP(프록시 뒤면 x-forwarded-for 첫 값). 로그에 남기지 않는다 */
export function clientIp(request: Request): string {
  const xf = request.headers.get("x-forwarded-for");
  return (xf ? xf.split(",")[0] : request.headers.get("x-real-ip") ?? "unknown").trim() || "unknown";
}
