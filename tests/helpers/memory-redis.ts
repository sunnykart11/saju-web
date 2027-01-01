/** 테스트용 최소 Redis 스텁 (Upstash 클라이언트 모양) */
type Entry = { value: unknown; expiresAt: number | null };

export class MemoryRedis {
  private map = new Map<string, Entry>();

  async set(
    key: string,
    value: unknown,
    opts?: { ex?: number; nx?: boolean },
  ): Promise<"OK" | null> {
    const existing = this.map.get(key);
    if (existing && existing.expiresAt != null && Date.now() >= existing.expiresAt) {
      this.map.delete(key);
    }
    if (opts?.nx && this.map.has(key)) return null;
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

  async mget<T = unknown>(...keys: string[]): Promise<(T | null)[]> {
    return Promise.all(keys.map((k) => this.get<T>(k)));
  }

  async rpush(key: string, ...values: unknown[]): Promise<number> {
    const e = this.map.get(key);
    const list = Array.isArray(e?.value) ? (e!.value as unknown[]) : [];
    list.push(...values);
    this.map.set(key, { value: list, expiresAt: e?.expiresAt ?? null });
    return list.length;
  }

  async lrange<T = unknown>(key: string, start: number, stop: number): Promise<T[]> {
    const e = this.map.get(key);
    if (!e || !Array.isArray(e.value)) return [];
    const end = stop < 0 ? e.value.length + stop + 1 : stop + 1;
    return e.value.slice(start, end) as T[];
  }

  async incr(key: string): Promise<number> {
    // await 없이 동기 읽기·쓰기 — 병렬 Promise.all에서도 카운터가 덮이지 않게
    const e = this.map.get(key);
    if (e && e.expiresAt != null && Date.now() >= e.expiresAt) {
      this.map.delete(key);
    }
    const cur = Number(this.map.get(key)?.value ?? 0);
    const next = cur + 1;
    const expiresAt = this.map.get(key)?.expiresAt ?? null;
    this.map.set(key, { value: next, expiresAt });
    return next;
  }

  async incrby(key: string, by: number): Promise<number> {
    const cur = Number(this.map.get(key)?.value ?? 0);
    this.map.set(key, { value: cur + by, expiresAt: this.map.get(key)?.expiresAt ?? null });
    return cur + by;
  }

  async decr(key: string): Promise<number> {
    return this.incrby(key, -1);
  }

  async decrby(key: string, by: number): Promise<number> {
    return this.incrby(key, -by);
  }

  async getdel<T = unknown>(key: string): Promise<T | null> {
    const v = await this.get<T>(key);
    this.map.delete(key);
    return v;
  }

  async ltrim(key: string, start: number, stop: number): Promise<"OK"> {
    const e = this.map.get(key);
    if (Array.isArray(e?.value)) {
      const n = e.value.length;
      const from = start < 0 ? Math.max(0, n + start) : start;
      e.value = e.value.slice(from, stop < 0 ? n + stop + 1 : stop + 1);
    }
    return "OK";
  }

  /** 값이 같은 항목을 count개 지운다(음수면 뒤에서부터, 0이면 모두). 실제처럼 JSON 글자로 견준다 */
  async lrem(key: string, count: number, value: unknown): Promise<number> {
    const e = this.map.get(key);
    if (!Array.isArray(e?.value)) return 0;
    const want = JSON.stringify(value);
    const at = e.value.map((v, i) => (JSON.stringify(v) === want ? i : -1)).filter((i) => i >= 0);
    const drop = new Set(count === 0 ? at : count > 0 ? at.slice(0, count) : at.slice(count));
    e.value = e.value.filter((_, i) => !drop.has(i));
    return drop.size;
  }

  /** 한 묶음으로 실행(MULTI/EXEC): 적어 둔 차례대로 실행하고 결과를 모아 준다 */
  multi() {
    const jobs: (() => Promise<unknown>)[] = [];
    const chain = {
      incrby: (key: string, by: number) => (jobs.push(() => this.incrby(key, by)), chain),
      decrby: (key: string, by: number) => (jobs.push(() => this.decrby(key, by)), chain),
      rpush: (key: string, ...values: unknown[]) => (jobs.push(() => this.rpush(key, ...values)), chain),
      ltrim: (key: string, start: number, stop: number) => (jobs.push(() => this.ltrim(key, start, stop)), chain),
      lrem: (key: string, count: number, value: unknown) => (jobs.push(() => this.lrem(key, count, value)), chain),
      set: (key: string, value: unknown, opts?: { ex?: number; nx?: boolean }) => (jobs.push(() => this.set(key, value, opts)), chain),
      zadd: (key: string, item: { score: number; member: string }) => (jobs.push(() => this.zadd(key, item)), chain),
      zrange: (key: string, start: number, stop: number, opts?: { rev?: boolean; withScores?: boolean }) => (jobs.push(() => this.zrange(key, start, stop, opts)), chain),
      expire: (key: string, seconds: number) => (jobs.push(() => this.expire(key, seconds)), chain),
      pfadd: (key: string, ...elements: string[]) => (jobs.push(() => this.pfadd(key, ...elements)), chain),
      pfcount: (key: string) => (jobs.push(() => this.pfcount(key)), chain),
      pfmerge: (dest: string, ...sources: string[]) => (jobs.push(() => this.pfmerge(dest, ...sources)), chain),
      exec: async () => {
        const out: unknown[] = [];
        for (const job of jobs) out.push(await job());
        return out;
      },
    };
    return chain;
  }

  /** HyperLogLog는 겹치지 않는 것의 수만 어림한다. 여기서는 모아 둔 것을 센다 */
  async pfadd(key: string, ...elements: string[]): Promise<number> {
    const e = this.map.get(key);
    const set = e?.value instanceof Set ? (e.value as Set<string>) : new Set<string>();
    const before = set.size;
    for (const x of elements) set.add(x);
    this.map.set(key, { value: set, expiresAt: e?.expiresAt ?? null });
    return set.size > before ? 1 : 0;
  }

  async pfcount(key: string): Promise<number> {
    const v = this.map.get(key)?.value;
    return v instanceof Set ? v.size : 0;
  }

  /** sources를 dest에 합친다(dest에 있던 것도 남는다). 없는 키는 빈 것으로 본다 */
  async pfmerge(dest: string, ...sources: string[]): Promise<"OK"> {
    const e = this.map.get(dest);
    const set = e?.value instanceof Set ? (e.value as Set<string>) : new Set<string>();
    for (const key of sources) {
      const v = this.map.get(key)?.value;
      if (v instanceof Set) for (const x of v as Set<string>) set.add(x);
    }
    this.map.set(dest, { value: set, expiresAt: e?.expiresAt ?? null });
    return "OK";
  }

  /** 정렬 집합(점수 순): 값은 { member: score } */
  async zadd(key: string, item: { score: number; member: string }): Promise<number> {
    const e = this.map.get(key);
    const z = (e?.value && typeof e.value === "object" ? e.value : {}) as Record<string, number>;
    const added = item.member in z ? 0 : 1;
    z[item.member] = item.score;
    this.map.set(key, { value: z, expiresAt: e?.expiresAt ?? null });
    return added;
  }

  /** withScores면 [번호, 점수, 번호, 점수, …](Upstash와 같다) */
  async zrange(key: string, start: number, stop: number, opts?: { rev?: boolean; withScores?: boolean }): Promise<(string | number)[]> {
    const z = (this.map.get(key)?.value ?? {}) as Record<string, number>;
    const sorted = Object.entries(z).sort((a, b) => (opts?.rev ? b[1] - a[1] : a[1] - b[1]));
    const end = stop < 0 ? sorted.length + stop + 1 : stop + 1;
    return sorted.slice(start, end).flatMap(([m, s]) => (opts?.withScores ? [m, s] : [m]));
  }

  async zrem(key: string, ...members: string[]): Promise<number> {
    const z = (this.map.get(key)?.value ?? {}) as Record<string, number>;
    return members.filter((m) => m in z && delete z[m]).length;
  }

  async zremrangebyscore(key: string, min: number, max: number): Promise<number> {
    const z = (this.map.get(key)?.value ?? {}) as Record<string, number>;
    return this.zrem(key, ...Object.keys(z).filter((m) => z[m] >= min && z[m] <= max));
  }

  async expire(key: string, seconds: number): Promise<number> {
    const e = this.map.get(key);
    if (!e) return 0;
    e.expiresAt = Date.now() + seconds * 1000;
    return 1;
  }

  async hset(key: string, fields: Record<string, unknown>): Promise<number> {
    const e = this.map.get(key);
    const cur = (e?.value && typeof e.value === "object" ? (e.value as Record<string, unknown>) : {}) as Record<string, unknown>;
    this.map.set(key, { value: { ...cur, ...fields }, expiresAt: e?.expiresAt ?? null });
    return Object.keys(fields).length;
  }

  async hincrby(key: string, field: string, by: number): Promise<number> {
    const n = Number((this.map.get(key)?.value as Record<string, unknown> | undefined)?.[field] ?? 0) + by;
    await this.hset(key, { [field]: n });
    return n;
  }

  async hsetnx(key: string, field: string, value: unknown): Promise<0 | 1> {
    const cur = this.map.get(key)?.value as Record<string, unknown> | undefined;
    if (cur && field in cur) return 0;
    await this.hset(key, { [field]: value });
    return 1;
  }

  async hgetall<T = Record<string, unknown>>(key: string): Promise<T | null> {
    const e = this.map.get(key);
    return e && typeof e.value === "object" ? (e.value as T) : null;
  }

  async hdel(key: string, ...fields: string[]): Promise<number> {
    const e = this.map.get(key);
    if (!e || typeof e.value !== "object") return 0;
    let n = 0;
    for (const f of fields) if (delete (e.value as Record<string, unknown>)[f]) n++;
    return n;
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

  async keys(pattern: string): Promise<string[]> {
    this.purgeExpired();
    const re = globToRegExp(pattern);
    return [...this.map.keys()].filter((k) => re.test(k));
  }

  private purgeExpired() {
    const now = Date.now();
    for (const [k, e] of this.map) {
      if (e.expiresAt != null && now >= e.expiresAt) this.map.delete(k);
    }
  }

  clear() {
    this.map.clear();
  }
}

function globToRegExp(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`);
}
