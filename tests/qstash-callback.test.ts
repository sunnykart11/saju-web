import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { handleFailed } from "../src/lib/jobs/handlers.ts";
import { extractJobPayloadFromFailureCallback } from "../src/lib/qstash-callback.ts";
import {
  createViewToken,
  getOrder,
  getReport,
  initReport,
  markWatchdogAttempted,
  saveOrder,
  setRedisForTest,
  type OrderRecord,
} from "../src/lib/store.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

function b64(obj: object): string {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
}

describe("extractJobPayloadFromFailureCallback", () => {
  it("공식 sourceBody(base64)에서 orderId·jobId를 꺼낸다", () => {
    const body = {
      status: 500,
      url: "http://127.0.0.1:3000/api/jobs/section",
      sourceBody: b64({
        orderId: "ord-source-body",
        jobId: "love",
        publishedAt: "2026-11-22T10:00:00.000Z",
      }),
      body: b64({ error: "anthropic empty section" }),
    };
    const got = extractJobPayloadFromFailureCallback(body);
    assert.equal(got.orderId, "ord-source-body");
    assert.equal(got.jobId, "love");
    assert.equal(got.publishedAt, "2026-11-22T10:00:00.000Z");
    assert.equal(got.stepFromUrl, "section");
  });

  it("구형 sourceMessage.body도 허용", () => {
    const got = extractJobPayloadFromFailureCallback({
      url: "https://example.com/api/jobs/core",
      sourceMessage: {
        body: b64({ orderId: "ord-legacy", publishedAt: "2026-01-01T00:00:00.000Z" }),
      },
    });
    assert.equal(got.orderId, "ord-legacy");
    assert.equal(got.stepFromUrl, "core");
  });

  it("sourceBody가 없으면 missing", () => {
    const got = extractJobPayloadFromFailureCallback({
      status: 500,
      url: "http://x/api/jobs/failed",
    });
    assert.equal(got.orderId, undefined);
    assert.equal(got.jobId, undefined);
  });
});

describe("handleFailed section / watchdog", () => {
  let mem: MemoryRedis;

  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
  });

  afterEach(() => {
    setRedisForTest(null);
    mem.clear();
  });

  async function seed(orderId: string): Promise<void> {
    const order: OrderRecord = {
      orderId,
      productId: "lifetime",
      amount: 0,
      email: "a@b.c",
      status: "generating",
      viewToken: createViewToken(),
      yearRoles: { review: 2026, main: 2027, next: 2028 },
      createdAt: new Date().toISOString(),
    };
    await saveOrder(order);
    await initReport(orderId);
  }

  it("section 재시도 소진 시 주문 failed가 아니라 exhausted만 기록", async () => {
    const orderId = "fail-sec-1";
    await seed(orderId);
    await handleFailed({ orderId, step: "section", jobId: "love" });
    const order = await getOrder(orderId);
    assert.equal(order?.status, "generating");
    assert.match(order?.failReason ?? "", /awaiting watchdog/);
    const report = await getReport(orderId);
    assert.deepEqual(report?.exhaustedJobIds, ["love"]);
    assert.equal(report?.status !== "failed", true);
  });

  it("watchdog 이후 section 실패면 주문 failed", async () => {
    const orderId = "fail-sec-2";
    await seed(orderId);
    await markWatchdogAttempted(orderId);
    await handleFailed({ orderId, step: "section", jobId: "love" });
    const order = await getOrder(orderId);
    assert.equal(order?.status, "failed");
    assert.match(order?.failReason ?? "", /watchdog section failed/);
  });

  it("orderId 없으면 로그만 (crash 없음)", async () => {
    const r = await handleFailed({});
    assert.equal(r.ok, true);
  });
});
