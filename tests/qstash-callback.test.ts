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
  it("공식 sourceBody(base64)에서 orderId를 꺼낸다", () => {
    const body = {
      status: 500,
      url: "http://127.0.0.1:3000/api/jobs/generate",
      sourceBody: b64({
        orderId: "ord-source-body",
        publishedAt: "2026-11-22T10:00:00.000Z",
      }),
      body: b64({ error: "anthropic empty section" }),
    };
    const got = extractJobPayloadFromFailureCallback(body);
    assert.equal(got.orderId, "ord-source-body");
    assert.equal(got.publishedAt, "2026-11-22T10:00:00.000Z");
    assert.equal(got.stepFromUrl, "generate");
  });

  it("구형 sourceMessage.body도 허용", () => {
    const got = extractJobPayloadFromFailureCallback({
      url: "https://example.com/api/jobs/send",
      sourceMessage: {
        body: b64({ orderId: "ord-legacy", publishedAt: "2026-01-01T00:00:00.000Z" }),
      },
    });
    assert.equal(got.orderId, "ord-legacy");
    assert.equal(got.stepFromUrl, "send");
  });

  it("sourceBody가 없으면 missing", () => {
    const got = extractJobPayloadFromFailureCallback({
      status: 500,
      url: "http://x/api/jobs/failed",
    });
    assert.equal(got.orderId, undefined);
  });
});

describe("handleFailed generate / watchdog", () => {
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
    const order: OrderRecord = { orderId, productId: "lifetime", amount: 0, email: "a@b.c", status: "generating", viewToken: createViewToken(), yearRoles: { review: 2026, main: 2027 }, createdAt: new Date().toISOString() };
    await saveOrder(order);
    await initReport(orderId);
  }

  it("generate 재시도 소진 시 주문 failed가 아니라 watchdog 대기만 기록", async () => {
    await seed("g1");
    await handleFailed({ orderId: "g1", step: "generate" });
    const order = await getOrder("g1");
    assert.equal(order?.status, "generating");
    assert.match(order?.failReason ?? "", /awaiting watchdog/);
    assert.notEqual((await getReport("g1"))?.status, "failed");
  });

  it("watchdog 이후 generate 실패면 주문 failed + 환불 필요 표시", async () => {
    await seed("g2");
    await markWatchdogAttempted("g2");
    await handleFailed({ orderId: "g2", step: "generate" });
    const order = await getOrder("g2");
    assert.equal(order?.status, "failed");
    assert.ok(order?.refundNeededAt);
  });

  it("orderId 없으면 로그만 (crash 없음)", async () => {
    const r = await handleFailed({});
    assert.equal(r.ok, true);
  });
});
