/** 테스트용 최소 Redis 스텁 (Upstash 클라이언트 모양) */
type Entry = { value: unknown; expiresAt: number | null };

export class MemoryRedis {
  private map = new Map<string, Entry>();

  async set(key: string, value: unknown, opts?: { ex?: number }): Promise<"OK"> {
    const expiresAt = opts?.ex != null ? Date.now() + opts.ex * 1000 : null;
    this.map.set(key, { value, expiresAt });
    return "OK";
  }

  async get<T = unknown>(key: string): Promise<T | null> {
    const e = this.map.get(key);
    if (!e) return null;
    if (e.expiresAt != null && Date.now() >= e.expiresAt) {
      this.map.delete(key);
      return null;
    }
    return e.value as T;
  }

  async del(...keys: string[]): Promise<number> {
    let n = 0;
    for (const k of keys) {
      if (this.map.delete(k)) n++;
    }
    return n;
  }

  async ttl(key: string): Promise<number> {
    const e = this.map.get(key);
    if (!e) return -2;
    if (e.expiresAt == null) return -1;
    const left = Math.ceil((e.expiresAt - Date.now()) / 1000);
    if (left <= 0) {
      this.map.delete(key);
      return -2;
    }
    return left;
  }

  /** 테스트에서 만료를 앞당김 */
  expireNow(key: string) {
    const e = this.map.get(key);
    if (e) e.expiresAt = Date.now() - 1;
  }

  clear() {
    this.map.clear();
  }
}
