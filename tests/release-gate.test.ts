import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { SECTION_JOB_COUNT, SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections.ts";
import { HELD_DEADLINE_MS, HELD_REMIND_MS, heldMailText, releaseHeldOrder, runHeldChecks, runReleaseGate } from "../src/lib/jobs/release-gate.ts";
import { computeChart } from "../src/lib/saju/compute.ts";
import * as store from "../src/lib/store.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const g = JSON.parse(fs.readFileSync("tests/fixtures/report-golden.json", "utf8"));
const keys = SECTION_JOBS.map(sectionStorageKey);
const noRepair = async (a: { markdown: string }) => ({ markdown: a.markdown });

describe("마지막 관문(실제 주문 경로)", () => {
  let mem: MemoryRedis;
  const sent: { to: string[]; subject: string; text: string }[] = [];
  const realFetch = globalThis.fetch;

  async function put(job: (typeof SECTION_JOBS)[number], md: string) {
    const now = new Date().toISOString();
    await store.setReportSection("o1", sectionStorageKey(job), { markdown: md, durationMs: 0, jobId: job.jobId, publishedAt: now, startedAt: now, completedAt: now, inputTokens: null, outputTokens: null, stopReason: "end_turn", styleIssues: [], styleRewrites: [], charCount: md.length, rawCharCount: md.length, contentBlockCounts: {}, attempts: 1, continued: false }, SECTION_JOB_COUNT, keys);
  }

  async function overwrite(job: (typeof SECTION_JOBS)[number], md: string) {
    const key = sectionStorageKey(job);
    const rep = await store.getReport("o1", keys);
    await store.replaceReportSection("o1", key, { ...rep!.sections[key]!, markdown: md, charCount: md.length });
  }

  beforeEach(async () => {
    mem = new MemoryRedis();
    store.setRedisForTest(mem as never);
    process.env.PAYLOAD_ENCRYPTION_KEY = "test-payload-encryption-key-32b!!";
    process.env.RESEND_API_KEY = "test-key";
    process.env.MAIL_FROM = "t <t@example.com>";
    process.env.OPS_EMAIL = "ops@example.com";
    delete process.env.MANUAL_APPROVAL;
    sent.length = 0;
    globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
      sent.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ id: "m1" }), { status: 200 });
    }) as unknown as typeof fetch;
    const chart = computeChart(g.input);
    const now = new Date().toISOString();
    await store.saveOrder({ orderId: "o1", productId: "lifetime", amount: 0, email: "who@example.com", status: "generating", viewToken: "tok", yearRoles: chart.yearRoles, createdAt: now });
    await store.saveJob({ orderId: "o1", productId: "lifetime", input: g.input, previewText: "", email: "who@example.com" });
    await store.initReport("o1");
    await store.setReportCore("o1", g.core, chart, { publishedAt: now, startedAt: now, completedAt: now, durationMs: 0, inputTokens: null, outputTokens: null, stopReason: "end_turn" });
    await store.markSectionsPublished("o1", now);
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    delete process.env.MANUAL_APPROVAL;
    delete process.env.OPS_EMAIL;
    store.setRedisForTest(null);
    mem.clear();
  });

  it("치명이 없으면 통과(held 아님, 알림 없음)", async () => {
    for (const j of SECTION_JOBS) await put(j, g.jobs[j.jobId].markdown);
    const r = await runReleaseGate("o1", noRepair);
    assert.equal(r.held, false);
    assert.equal(sent.length, 0);
    assert.equal((await store.getOrder("o1"))?.status, "generating");
  });

  it("MANUAL_APPROVAL=true면 치명이 없어도 held, 운영자 메일에는 주문번호만(고객 정보·본문 없음)", async () => {
    process.env.MANUAL_APPROVAL = "true";
    for (const j of SECTION_JOBS) await put(j, g.jobs[j.jobId].markdown);
    const r = await runReleaseGate("o1", noRepair);
    assert.equal(r.held, true);
    assert.equal((await store.getOrder("o1"))?.status, "held");
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ["ops@example.com"]);
    assert.ok(sent[0].text.includes("o1"));
    assert.ok(!sent[0].text.includes(g.input.name) && !sent[0].text.includes("who@example.com"));
  });

  it("치명이 남으면 그 장만 1번 고쳐 쓰고, 그래도 남으면 held", async () => {
    for (const j of SECTION_JOBS) await put(j, g.jobs[j.jobId].markdown);
    const money = SECTION_JOBS.find((j) => j.jobId === "money")!;
    // 작성 지시 누출 문장을 넣는다(치명)
    await overwrite(money, `${g.jobs.money.markdown}\n\n이 장에서는 재료 문장을 그대로 옮겼어.`);
    let calls = 0;
    const r = await runReleaseGate("o1", async (a) => {
      calls += 1;
      assert.equal(a.jobId, "money");
      return { markdown: a.markdown };
    });
    assert.equal(calls, 1, "걸린 장만 1번");
    assert.equal(r.held, true);
    assert.ok(r.fatal.some((f) => f.code === "규칙 문장 누출"));
    const o = await store.getOrder("o1");
    assert.equal(o?.status, "held");
    assert.ok(!/이 장에서는|재료 문장/.test(o?.heldReason ?? ""), "사유에는 본문 조각이 없다");
    assert.ok(sent[0].text.includes("규칙 문장 누출"));
  });

  it("고쳐 쓰기로 해결되면 통과하고 고친 본문이 저장된다", async () => {
    for (const j of SECTION_JOBS) await put(j, g.jobs[j.jobId].markdown);
    const money = SECTION_JOBS.find((j) => j.jobId === "money")!;
    await overwrite(money, `${g.jobs.money.markdown}\n\n이 장에서는 재료 문장을 그대로 옮겼어.`);
    const r = await runReleaseGate("o1", async (a) => ({ markdown: a.markdown.replace("\n\n이 장에서는 재료 문장을 그대로 옮겼어.", "") }));
    assert.equal(r.held, false);
    assert.deepEqual(r.repairedJobs, ["money"]);
    assert.equal((await store.getOrder("o1"))?.status, "generating");
  });

  it("releaseHeldOrder: held 주문만 발송하고 sent로 바꾼다", async () => {
    for (const j of SECTION_JOBS) await put(j, g.jobs[j.jobId].markdown);
    assert.equal((await releaseHeldOrder("o1")).ok, false, "held가 아니면 보내지 않는다");
    await store.updateOrderStatus("o1", { status: "held", heldReason: "manual approval" });
    const r = await releaseHeldOrder("o1");
    assert.equal(r.ok, true);
    assert.equal((await store.getOrder("o1"))?.status, "sent");
    assert.equal(sent.filter((s) => s.to.includes("who@example.com")).length, 1);
  });

  it("D13 held 주문은 메일을 보내지 않고(운영자 알림만), 발송 작업(handleSend)도 건너뛴다", async () => {
    process.env.MANUAL_APPROVAL = "true";
    for (const j of SECTION_JOBS) await put(j, g.jobs[j.jobId].markdown);
    await runReleaseGate("o1", noRepair);
    assert.equal(sent.filter((x) => x.to.includes("who@example.com")).length, 0, "고객에게 간 메일 없음");
    const { handleSend } = await import("../src/lib/jobs/handlers.ts");
    const r = await handleSend("o1");
    assert.equal(r.skipped, true);
    assert.equal(sent.filter((x) => x.to.includes("who@example.com")).length, 0);
  });

  it("D15 held가 되면 시각을 남기고, 발송에 필요한 자료(job·report) 보관 시간은 24시간보다 길다", async () => {
    process.env.MANUAL_APPROVAL = "true";
    for (const j of SECTION_JOBS) await put(j, g.jobs[j.jobId].markdown);
    await runReleaseGate("o1", noRepair);
    assert.ok((await store.getOrder("o1"))?.heldAt);
    assert.ok(store.JOB_TTL_SECONDS * 1000 > HELD_DEADLINE_MS + HELD_REMIND_MS);
    assert.ok(await store.getJob("o1"), "발송에 필요한 job이 남아 있다");
  });

  it("D16 12시간 지나면 운영자 재알림 1번, 24시간 지나면 환불 필요 표시 + 알림 1번(되풀이 없음)", async () => {
    process.env.MANUAL_APPROVAL = "true";
    for (const j of SECTION_JOBS) await put(j, g.jobs[j.jobId].markdown);
    await runReleaseGate("o1", noRepair);
    const t0 = Date.parse((await store.getOrder("o1"))!.heldAt!);
    sent.length = 0;
    assert.deepEqual(await runHeldChecks(t0 + HELD_REMIND_MS - 1000), { held: 1, reminded: 0, refundNeeded: 0 });
    assert.deepEqual(await runHeldChecks(t0 + HELD_REMIND_MS + 1000), { held: 1, reminded: 1, refundNeeded: 0 });
    assert.deepEqual(await runHeldChecks(t0 + HELD_REMIND_MS + 2000), { held: 1, reminded: 0, refundNeeded: 0 });
    assert.equal(sent.length, 1);
    assert.deepEqual(await runHeldChecks(t0 + HELD_DEADLINE_MS + 1000), { held: 1, reminded: 0, refundNeeded: 1 });
    assert.deepEqual(await runHeldChecks(t0 + HELD_DEADLINE_MS + 2000), { held: 1, reminded: 0, refundNeeded: 0 });
    assert.ok((await store.getOrder("o1"))?.refundNeededAt);
    assert.equal(sent.length, 2);
    assert.ok(sent.every((x) => !x.text.includes("who@example.com") && !x.text.includes(g.input.name)));
  });

  it("heldMailText에는 항목 코드와 주문번호만 있다", () => {
    const t = heldMailText("abc", { manual: false, fatal: [{ code: "간지 불일치", section: "threeYears", line: 3 }] });
    assert.ok(t.includes("abc") && t.includes("간지 불일치 (threeYears) × 1") && t.includes("release-held.ts abc"));
  });
});
