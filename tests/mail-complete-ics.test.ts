import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { SECTION_JOB_COUNT, SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections.ts";
import { buildIcs, buildOrderIcs, foldIcsLine, pickIcsMonths } from "../src/lib/mail/ics.ts";
import { composeOrderMail, deliverReportMail } from "../src/lib/mail/send.ts";
import { computeChart } from "../src/lib/saju/compute.ts";
import * as store from "../src/lib/store.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const g = JSON.parse(fs.readFileSync("tests/fixtures/report-golden.json", "utf8"));
const asOfYmd = g.chart.asOf.slice(0, 10);

function unfold(ics: string): string[] {
  return ics.replace(/\r\n[ \t]/g, "").split("\r\n");
}

describe(".ics — 초대장이 아니라 게시용 달력 파일", () => {
  const months = pickIcsMonths(g.chart, g.core, asOfYmd);
  const ics = buildIcs({ mainYear: g.chart.yearRoles.main, months, uidSeed: "abc123", now: new Date("2026-12-04T01:02:03Z") });

  it("METHOD:PUBLISH이고 ORGANIZER·ATTENDEE·REQUEST가 없다", () => {
    assert.ok(months.length > 0);
    assert.ok(ics.includes("METHOD:PUBLISH\r\n"));
    assert.ok(!/ORGANIZER|ATTENDEE|METHOD:REQUEST|METHOD:REPLY/.test(ics));
  });

  it("일정은 종일(DTSTART;VALUE=DATE, 다음 날 DTEND), UID는 고유하고 주문 값을 담는다", () => {
    const lines = unfold(ics);
    const starts = lines.filter((l) => l.startsWith("DTSTART"));
    const ends = lines.filter((l) => l.startsWith("DTEND"));
    assert.equal(starts.length, months.length);
    assert.equal(ends.length, months.length);
    for (const l of starts) assert.match(l, /^DTSTART;VALUE=DATE:\d{8}$/);
    for (let i = 0; i < starts.length; i++) {
      const s = starts[i].slice(-8);
      const e = ends[i].slice(-8);
      const next = new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      assert.equal(e, next.toISOString().slice(0, 10).replace(/-/g, ""));
    }
    const uids = lines.filter((l) => l.startsWith("UID:"));
    assert.equal(new Set(uids).size, months.length);
    assert.ok(uids.every((u) => u.includes("abc123")));
    assert.ok(lines.includes("DTSTAMP:20261204T010203Z"));
  });

  it("줄은 CRLF로 끝나고 75옥텟 이하로 접히며(이어지는 줄은 공백으로 시작) 맨 뒤도 CRLF다", () => {
    assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
    assert.ok(!/(^|[^\r])\n/.test(ics), "CR 없는 줄바꿈이 있다");
    for (const l of ics.split("\r\n")) assert.ok(Buffer.byteLength(l) <= 75, `긴 줄: ${l.slice(0, 20)}`);
    const long = foldIcsLine(`DESCRIPTION:${"가나다라마바사".repeat(20)}`);
    assert.ok(long.includes("\r\n "));
    // 접힌 줄을 펴면 원문이 그대로이고 글자가 깨지지 않는다
    assert.equal(long.replace(/\r\n /g, ""), `DESCRIPTION:${"가나다라마바사".repeat(20)}`);
  });

  it("주문별 달력 파일 이름·UID", () => {
    const a = buildOrderIcs({ orderId: "11111111-aaaa-bbbb-cccc-000000000001", chart: g.chart, core: g.core, asOfYmd });
    const b = buildOrderIcs({ orderId: "22222222-aaaa-bbbb-cccc-000000000002", chart: g.chart, core: g.core, asOfYmd });
    assert.ok(a && b);
    assert.match(a.fileName, /^혜안아씨_\d{4}_운세달력\.ics$/);
    assert.notEqual(unfold(a.ics).find((l) => l.startsWith("UID:")), unfold(b.ics).find((l) => l.startsWith("UID:")));
  });
});

describe("메일은 리포트가 완성(모든 장 저장·발행)된 뒤에만 나간다", () => {
  let mem: MemoryRedis;
  const sent: unknown[] = [];
  const fakeFetch = (async (_u: unknown, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ id: "m1" }), { status: 200 });
  }) as unknown as typeof fetch;
  const keys = SECTION_JOBS.map(sectionStorageKey);

  beforeEach(async () => {
    mem = new MemoryRedis();
    store.setRedisForTest(mem as never);
    process.env.PAYLOAD_ENCRYPTION_KEY = "test-payload-encryption-key-32b!!";
    process.env.RESEND_API_KEY = "test-key";
    process.env.MAIL_FROM = "t <t@example.com>";
    sent.length = 0;
    const chart = computeChart(g.input);
    const now = new Date().toISOString();
    await store.saveOrder({ orderId: "o1", productId: "lifetime", amount: 0, email: "who@example.com", status: "generating", viewToken: "tok", yearRoles: chart.yearRoles, createdAt: now });
    await store.saveJob({ orderId: "o1", productId: "lifetime", input: g.input, previewText: "", email: "who@example.com" });
    await store.initReport("o1");
    await store.setReportCore("o1", g.core, chart, { publishedAt: now, startedAt: now, completedAt: now, durationMs: 0, inputTokens: null, outputTokens: null, stopReason: "end_turn" });
  });
  afterEach(() => {
    store.setRedisForTest(null);
    mem.clear();
  });

  async function putSection(job: (typeof SECTION_JOBS)[number]) {
    const md = g.jobs[job.jobId]?.markdown ?? "## 장\n\n본문이야.";
    const now = new Date().toISOString();
    await store.setReportSection(
      "o1", sectionStorageKey(job),
      { markdown: md, durationMs: 0, jobId: job.jobId, publishedAt: now, startedAt: now, completedAt: now, inputTokens: null, outputTokens: null, stopReason: "end_turn", styleIssues: [], styleRewrites: [], charCount: md.length, rawCharCount: md.length, contentBlockCounts: {}, attempts: 1, continued: false },
      SECTION_JOB_COUNT, keys,
    );
  }

  it("장이 덜 끝났으면 메일을 만들지도, 보내지도 않고 던진다(QStash 재시도)", async () => {
    await store.markSectionsPublished("o1", new Date().toISOString());
    for (const job of SECTION_JOBS.slice(0, SECTION_JOB_COUNT - 1)) await putSection(job);
    const c = await composeOrderMail("o1");
    assert.equal((c as { skipReason?: string }).skipReason, "report not complete");
    await assert.rejects(deliverReportMail("o1", fakeFetch), /mail not ready/);
    assert.equal(sent.length, 0);
  });

  it("장은 다 있어도 발행 표시가 없으면 보내지 않는다", async () => {
    for (const job of SECTION_JOBS) await putSection(job);
    await assert.rejects(deliverReportMail("o1", fakeFetch), /mail not ready/);
    assert.equal(sent.length, 0);
  });

  it("모든 장 + 발행이 끝나면 1통 나가고, 첨부 .ics는 초대장 형식이 아니다", async () => {
    await store.markSectionsPublished("o1", new Date().toISOString());
    for (const job of SECTION_JOBS) await putSection(job);
    assert.equal(await deliverReportMail("o1", fakeFetch), true);
    assert.equal(sent.length, 1);
    const body = sent[0] as { attachments: { filename: string; content: string; content_type?: string }[] };
    const ics = body.attachments.find((a) => a.filename.endsWith(".ics"));
    assert.ok(ics);
    assert.equal(ics.content_type, "application/octet-stream", "text/calendar로 보내면 네이버가 초대장 버튼을 그린다");
    assert.ok(!body.attachments.some((a) => /calendar/i.test(a.content_type ?? "")));
    const text = Buffer.from(ics.content, "base64").toString("utf8");
    assert.ok(text.includes("METHOD:PUBLISH") && !/ORGANIZER|ATTENDEE/.test(text));
    const html = Buffer.from(body.attachments[0].content, "base64").toString("utf8");
    assert.ok(html.includes("캘린더에 추가") && html.includes("download="));
  });

  it("이메일이 없는 개발 주문만 건너뛴다", async () => {
    await store.saveOrder({ orderId: "o2", productId: "lifetime", amount: 0, email: "dev@localhost", status: "generating", viewToken: "t2", yearRoles: computeChart(g.input).yearRoles, createdAt: new Date().toISOString() });
    assert.equal(await deliverReportMail("o2", fakeFetch), false);
  });
});

describe("send 작업 순서", () => {
  it("장 완료 확인 → 메일 발송 → 발송 완료 표시 순서다", () => {
    const src = fs.readFileSync("src/lib/jobs/handlers.ts", "utf8");
    const i = src.indexOf("export async function handleSend");
    const body = src.slice(i);
    const incomplete = body.indexOf("sections incomplete");
    const mail = body.indexOf("deliverReportMail(orderId)");
    const sent = body.indexOf("markSent(orderId");
    assert.ok(incomplete > 0 && mail > incomplete && sent > mail);
  });
});
