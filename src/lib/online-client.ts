/** 첫 화면 숫자의 브라우저 쪽(lib/online.ts): 다녀갔다고 알리고, 받은 숫자를 첫 화면이 읽게 둔다 */
import { isDiscipleId, type DiscipleId } from "@/config/disciples";
import type { OnlineInfo } from "./online";

/** 숫자를 다시 받는 간격(천천히 쌓이는 수라 자주 받지 않는다) */
export const PING_MS = 5 * 60_000;

let info: OnlineInfo | null = null;
const readers = new Set<() => void>();
export const onlineNow = (): OnlineInfo | null => info;
export function onOnline(read: () => void): () => void {
  readers.add(read);
  return () => void readers.delete(read);
}

/** 세지 않는 화면(운영자·개발용) */
export const countable = (pathname: string): boolean => !/^\/(admin|dev)(\/|$)/.test(pathname);

/** 이 주소가 제자의 대화창이면 그 제자 */
export function placeOf(pathname: string): DiscipleId | null {
  const who = pathname.match(/^\/ask\/([a-z]+)\/?$/)?.[1];
  return isDiscipleId(who) ? who : null;
}

const newId = () => Array.from({ length: 3 }, () => Math.random().toString(36).slice(2, 10).padEnd(8, "0")).join("-");

/** 다녀간 사람을 세는 번호. 창을 닫아도 남겨 같은 사람을 두 번 세지 않는다. 적지 못하는 브라우저는 화면을 열어 둔 동안만 같은 번호를 쓴다 */
const VISITOR_KEY = "saju-web:visitor";
let spare: string | null = null;
function visitorId(): string {
  try {
    const saved = localStorage.getItem(VISITOR_KEY);
    if (saved) return saved;
    const made = newId();
    localStorage.setItem(VISITOR_KEY, made);
    return made;
  } catch {
    return (spare ??= newId());
  }
}

/** 다녀갔다고 알리고 지금 숫자를 받는다. where: 지금 있는 대화창의 제자(그 제자의 "N명 대화"에 한 번 들어간다). 못 받으면 앞서 받은 숫자를 둔다 */
export async function pingOnline(where: DiscipleId | null): Promise<void> {
  try {
    const res = await fetch("/api/online", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitor: visitorId(), where }) });
    if (!res.ok) return;
    info = (await res.json()) as OnlineInfo;
    for (const read of readers) read();
  } catch {
    // 다음 차례에 다시 보낸다
  }
}

/** 첫 화면에서 이 제자를 눌렀다고 센다('인기' 딱지). 같은 손님이 여러 번 눌러도 한 번(창을 닫을 때까지) */
export function countHomeClick(who: DiscipleId): void {
  try {
    const key = `saju-web:home-click:${who}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // 적지 못하면 보내고 끝
  }
  void fetch("/api/metrics", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event: "home_click", mode: who }), keepalive: true }).catch(() => undefined);
}
