import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections.ts";
import { runWatchdog } from "../src/lib/jobs/watchdog.ts";
import { QSTASH_RETRIES, setQstashForTest } from "../src/lib/queue.ts";
import {
  createViewToken,
  getOrder,
  getReport,
  initReport,
  markWatchdogAttempted,
  saveOrder,
  saveReportMeta,
  setRedisForTest,
  setReportSection,
  WATCHDOG_AGE_MS,
  type OrderRecord,
  type SectionResult,
} from "../src/lib/store.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const ALL_KEYS = SECTION_JOBS.map((j) => sectionStorageKey(j));

describe("watchdog · retries", () => {
  let mem: MemoryRedis;
  let published: { url: string; body: unknown }[];

  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    published = [];
    setQstashForTest({
      publishJSON: async (args: { url: string; body: unknown }) => {
        published.push({ url: args.url, body: args.body });
        return { messageId: "msg-test" };
      },
    } as never);
    process.env.NEXT_PUBLIC_SITE_URL = "http://127.0.0.1:3000";
  });

  afterEach(() => {
    setRedisForTest(null);
    setQstashForTest(null);
    mem.clear();
  });

  it("QSTASH_RETRIES는 최대 2번 추가 시도", () => {
    assert.equal(QSTASH_RETRIES, 2);
  });

  it("10분 지난 미완 section만 재발행하고 watchdogAttempted 표시", async () => {
    const orderId = "wd-1";
    const createdAt = new Date(Date.now() - WATCHDOG_AGE_MS - 1000).toISOString();
    const order: OrderRecord = {
      orderId,
      productId: "lifetime",
      amount: 0,
      email: "a@b.c",
      status: "generating",
      viewToken: createViewToken(),
      yearRoles: { review: 2026, main: 2027 },
      createdAt,
    };
    await saveOrder(order);
    await initReport(orderId);

    // core 있다고 가정 — setReportCore 없이 meta만으로는 section missing 전부
    // core 없으면 core 재발행. core 없는 경로 검증:
    const r = await runWatchdog();
    assert.ok(r.checked >= 1);
    assert.ok(r.requeued >= 1);
    assert.ok(published.some((p) => String(p.url).includes("/api/jobs/core")));
    const after = await getOrder(orderId);
    assert.ok(after?.watchdogAt);
    const report = await getReport(orderId);
    assert.equal(report?.watchdogAttempted, true);
  });

  it("watchdog 이후에도 비어 있으면 failed", async () => {
    const orderId = "wd-2";
    const createdAt = new Date(Date.now() - WATCHDOG_AGE_MS * 2 - 1000).toISOString();
    await saveOrder({
      orderId,
      productId: "lifetime",
      amount: 0,
      email: "a@b.c",
      status: "generating",
      viewToken: createViewToken(),
      yearRoles: { review: 2026, main: 2027 },
      createdAt,
    });
    await initReport(orderId);
    await markWatchdogAttempted(orderId);
    // watchdogAt을 10분 전으로
    const o = await getOrder(orderId);
    assert.ok(o);
    await saveOrder({
      ...o,
      watchdogAt: new Date(Date.now() - WATCHDOG_AGE_MS - 1000).toISOString(),
    });

    const r = await runWatchdog();
    assert.ok(r.failed >= 1);
    assert.equal((await getOrder(orderId))?.status, "failed");
  });

  it("10분 미만이면 건너뜀", async () => {
    const orderId = "wd-fresh";
    await saveOrder({
      orderId,
      productId: "lifetime",
      amount: 0,
      email: "a@b.c",
      status: "generating",
      viewToken: createViewToken(),
      yearRoles: { review: 2026, main: 2027 },
      createdAt: new Date().toISOString(),
    });
    await initReport(orderId);
    const r = await runWatchdog();
    assert.equal(r.requeued, 0);
    assert.equal(r.failed, 0);
    assert.equal(published.length, 0);
  });

  it("빠진 장만 재발행", async () => {
    const orderId = "wd-partial";
    const createdAt = new Date(Date.now() - WATCHDOG_AGE_MS - 1000).toISOString();
    await saveOrder({
      orderId,
      productId: "lifetime",
      amount: 0,
      email: "a@b.c",
      status: "generating",
      viewToken: createViewToken(),
      yearRoles: { review: 2026, main: 2027 },
      createdAt,
    });
    const report = await initReport(orderId);
    await saveReportMeta({
      orderId,
      status: "core_done",
      core: {
        oneLine: "x",
        keywords: ["a", "b", "c"],
        strength: "balanced",
        usefulElement: "토",
        yearThemes: [],
        months: [],
        peakMoneyYm: "2027-03",
        cautionYms: [],
        questionTiming: "이동 최적 2027년 4월 전후",
        luckyColor: "남색",
        luckyNumber: 7,
        luckyDirection: "북",
      },
      coreTiming: {
        publishedAt: createdAt,
        startedAt: createdAt,
        completedAt: createdAt,
        durationMs: 1,
        inputTokens: null,
        outputTokens: null,
        stopReason: "end_turn",
      },
      chart: null,
      sectionsPublishedAt: createdAt,
      exhaustedJobIds: ["love"],
      watchdogAttempted: false,
      usageLedger: [],
      sectionProgress: {},
      createdAt: report.createdAt,
      updatedAt: createdAt,
    });

    const now = new Date().toISOString();
    const doneJobs = SECTION_JOBS.filter((j) => j.jobId !== "love");
    for (const job of doneJobs) {
      const key = sectionStorageKey(job);
      const result: SectionResult = {
        markdown: "## x",
        durationMs: 1,
        jobId: job.jobId,
        publishedAt: now,
        startedAt: now,
        completedAt: now,
        inputTokens: null,
        outputTokens: null,
        stopReason: "end_turn",
        styleIssues: [],
        styleRewrites: [],
        charCount: 4,
        rawCharCount: 4,
        contentBlockCounts: { text: 1 },
        attempts: 1,
        continued: false,
      };
      await setReportSection(orderId, key, result, SECTION_JOBS.length, ALL_KEYS);
    }

    published.length = 0;
    const r = await runWatchdog();
    assert.ok(r.requeued >= 1);
    const sectionPubs = published.filter((p) => String(p.url).includes("/api/jobs/section"));
    assert.equal(sectionPubs.length, 1);
    assert.equal((sectionPubs[0].body as { jobId: string }).jobId, "love");
  });
});
