import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { Redis } from "@upstash/redis";
import { estimateUsd } from "../src/lib/report-v2/pricing.ts";
import { appendUsageLedger, initReport, getReport, setRedisForTest } from "../src/lib/store.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

describe("pricing (공식 단가)", () => {
  it("Sonnet 5.5: 입력 $2 · 출력 $10 · 캐시 쓰기 $2.50 · 캐시 읽기 $0.10 /MTok", () => {
    const usd = estimateUsd({
      model: "claude-sonnet-5-5",
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      cacheCreationInputTokens: 1_000_000,
      cacheReadInputTokens: 1_000_000,
    });
    assert.equal(usd, 2 + 10 + 2.5 + 0.1);
  });

  it("표에 없는 모델은 Sonnet 5.5 단가로 어림한다", () => {
    assert.equal(estimateUsd({ model: "claude-sonnet-5", inputTokens: 1_000_000, outputTokens: 0 }), 2);
  });

  it("Haiku 5.5: 입력 $0.10 · 출력 $0.50 · 캐시 쓰기 $0.125 · 캐시 읽기 $0.01 /MTok", () => {
    const usd = estimateUsd({
      model: "claude-haiku-5-5",
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      cacheCreationInputTokens: 1_000_000,
      cacheReadInputTokens: 1_000_000,
    });
    assert.ok(Math.abs(usd - (0.1 + 0.5 + 0.125 + 0.01)) < 1e-9);
  });
});

describe("호출 원장", () => {
  beforeEach(() => setRedisForTest(new MemoryRedis() as unknown as Redis));

  it("여러 호출이 동시에 기록해도 한 건도 유실되지 않고 캐시 토큰이 남는다", async () => {
    await initReport("o1");
    const ids = Array.from({ length: 11 }, (_, i) => `job${i}`);
    await Promise.all(
      ids.map((id) =>
        appendUsageLedger("o1", id, [
          {
            phase: "primary",
            model: "claude-sonnet-5-5",
            inputTokens: 1300,
            outputTokens: 4000,
            cacheCreationInputTokens: 0,
            cacheReadInputTokens: 6300,
            stopReason: "end_turn",
          },
        ]),
      ),
    );
    const report = await getReport("o1");
    assert.equal(report?.usageLedger.length, 11);
    assert.deepEqual(new Set(report?.usageLedger.map((e) => e.jobId)), new Set(ids));
    assert.ok(report?.usageLedger.every((e) => e.cacheReadInputTokens === 6300));
  });
});
