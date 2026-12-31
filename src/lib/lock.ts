/** Redis 잠금(SET NX). 잡은 쪽만 풀고, 풀지 못해도 정한 시간이 지나면 저절로 풀린다 */
import { randomBytes } from "node:crypto";
import { getRedis } from "./store";

/** 잡으면 푸는 함수를, 이미 누가 잡고 있으면 null을 준다 */
export async function takeLock(key: string, seconds: number): Promise<(() => Promise<void>) | null> {
  const redis = getRedis();
  const token = `t_${randomBytes(9).toString("base64url")}`;
  if ((await redis.set(key, token, { nx: true, ex: seconds })) !== "OK") return null;
  return async () => {
    // 시간이 지나 다른 요청이 새로 잡은 잠금은 건드리지 않는다
    if ((await redis.get(key)) === token) await redis.del(key);
  };
}

/** 잠그고 일한 뒤 푼다. 이미 누가 잡고 있으면 null */
export async function withLock<T>(key: string, seconds: number, work: () => Promise<T>): Promise<T | null> {
  const release = await takeLock(key, seconds);
  if (!release) return null;
  try {
    return await work();
  } finally {
    await release();
  }
}
