import type { PriceInfo } from "@/config/pricing";
/**
 * 결제 직전 화면 데이터 캐시(브라우저 sessionStorage). 입력값 해시와 함께 저장해
 * 새로고침·뒤로 가기·결제 화면 이동에서 다시 요청하지 않고, 입력값이 바뀌면(해시가 다르면) 이전 값을 쓰지 않는다.
 * asOf(요청 시각)는 해시에 넣지 않는다 — 매번 달라서 같은 입력도 다른 해시가 되기 때문이다.
 */
import type { PreviewResult } from "./saju/preview";
import type { PrePay } from "./saju/pre-pay";
import type { FirstWords } from "./saju/first-words";

export type PreviewResponse = PreviewResult & { prepay: PrePay; /** 서버가 정한 가격(config/pricing.ts). 예전 캐시에는 없을 수 있다 */ price?: PriceInfo };

const KEY = "saju-web:prepay";
/** 이 시간이 지난 캐시는 버린다(결제 시각 기준 시제가 낡지 않게) */
const PREPAY_CACHE_MAX_MS = 3 * 60 * 60 * 1000;

type PrepayCache = {
  hash: string;
  at: number;
  preview: PreviewResponse;
  firstWords?: FirstWords;
  /** 이 해시로 결제 직전 화면까지 간 적이 있는지(새로고침 때 그 화면으로 복원) */
  onPrepay?: boolean;
  /** 같은 해시로 이미 보낸 측정 이벤트(중복 방지) */
  sent?: string[];
};

/** 입력값(미리보기 요청 본문)에서 asOf를 뺀 정규화 문자열의 해시(FNV-1a 32비트 두 개) */
export function inputHash(body: unknown): string {
  const { asOf: _omit, ...rest } = (body ?? {}) as Record<string, unknown>;
  void _omit;
  const s = JSON.stringify(Object.keys(rest).sort().map((k) => [k, rest[k]]));
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ s.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  return `${a.toString(16)}${b.toString(16)}`;
}

/** 예전 모양(장 카드에 teaser가 없거나 열두 달이 숫자 목록이 아닌 저장본)은 버린다 */
function shapeOk(c: PrepayCache): boolean {
  const ch = c.preview?.prepay?.chapters;
  const months = c.preview?.prepay?.months;
  return Array.isArray(ch) && ch.length > 0 && ch.every((x) => typeof x?.teaser === "string") && Array.isArray(months) && months.every((m) => typeof m === "number") && Array.isArray(c.preview?.prepay?.hookCards);
}

export function loadPrepay(hash: string, now = Date.now()): PrepayCache | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as PrepayCache;
    if (c.hash !== hash || now - c.at > PREPAY_CACHE_MAX_MS || !shapeOk(c)) return null;
    return c;
  } catch {
    return null;
  }
}

/** 해시와 상관없이 마지막으로 저장된 캐시(새로고침 복원용) */
export function loadLastPrepay(now = Date.now()): PrepayCache | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as PrepayCache;
    if (now - c.at > PREPAY_CACHE_MAX_MS || !shapeOk(c)) return null;
    return c;
  } catch {
    return null;
  }
}

export function savePrepay(patch: Partial<PrepayCache> & { hash: string }): void {
  try {
    const cur = loadPrepay(patch.hash);
    const next: PrepayCache = {
      ...(cur ?? { at: Date.now(), preview: patch.preview as PreviewResponse }),
      ...patch,
    };
    if (!next.preview) return;
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore quota / private mode */
  }
}

/** 전환 측정 이벤트를 보낸다(같은 해시에서 같은 이벤트는 한 번만). 개인정보는 보내지 않는다 */
export function trackOnce(hash: string, event: "preview_view" | "chapters_scroll" | "pay_click" | "pay_complete", mode: "bank" | "code"): void {
  const cur = loadPrepay(hash);
  const tag = `${event}:${mode}`;
  // pay_click은 누를 때마다 센다(재시도 포함). 나머지는 한 번만
  if (event !== "pay_click" && cur?.sent?.includes(tag)) return;
  if (cur && event !== "pay_click") savePrepay({ hash, sent: [...(cur.sent ?? []), tag] });
  try {
    void fetch("/api/metrics", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event, mode }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* ignore */
  }
}

const inflight = new Map<string, Promise<FirstWords>>();

/** 첫마디: 저장돼 있으면 그대로, 없으면 한 번만 요청한다(같은 해시의 동시 요청·StrictMode 재실행도 하나로 합친다) */
export function fetchFirstWords(hash: string, body: unknown): Promise<FirstWords> {
  const cached = loadPrepay(hash)?.firstWords;
  if (cached) return Promise.resolve(cached);
  const running = inflight.get(hash);
  if (running) return running;
  const p = (async () => {
    const res = await fetch("/api/preview/first-words", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`first_words_${res.status}`);
    const data = (await res.json()) as FirstWords;
    if (!Array.isArray(data.sentences) || typeof data.bridge !== "string") throw new Error("first_words_shape");
    savePrepay({ hash, firstWords: data });
    return data;
  })().finally(() => inflight.delete(hash));
  inflight.set(hash, p);
  return p;
}
