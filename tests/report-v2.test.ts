/**
 * 새 생성 구조(report-v2): 명식 데이터 표 → 프롬프트 → AI 1회(JSON) → 화면 양식.
 * 실제 AI는 부르지 않는다(MOCK_AI=1 또는 가짜 스트림).
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Client } from "@upstash/qstash";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { buildDataTable } from "../src/lib/report-v2/data-table.ts";
import { buildUserPrompt, SYSTEM_PROMPT } from "../src/lib/report-v2/prompt.ts";
import { buildReportSchema, validateContent } from "../src/lib/report-v2/schema.ts";
import { chapterSpecs } from "../src/lib/report-v2/outline.ts";
import { coreOf, renderSections } from "../src/lib/report-v2/render.ts";
import { mockReportContent } from "../src/lib/report-v2/mock.ts";
import { generateReport, GenerationFailedError, progressOf, type StreamFn } from "../src/lib/report-v2/generate.ts";
import { parseSection } from "../src/lib/delivery/parse-section.ts";
import { introPrefixOf } from "../src/lib/saju/first-words-bank.ts";
import { SECTION_ORDER } from "../src/lib/saju/preview.ts";
import { setQstashForTest } from "../src/lib/queue.ts";
import { createViewToken, getOrder, getReport, initReport, saveJob, saveOrder, setRedisForTest, type OrderRecord } from "../src/lib/store.ts";
import { handleGenerate, handleSend } from "../src/lib/jobs/handlers.ts";
import { composeOrderMail } from "../src/lib/mail/send.ts";
import { GET } from "../src/app/api/report/[orderId]/route.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const base: ComputeInput = { name: "가명", gender: "M", calendar: "solar", year: 1962, month: 8, day: 3, hour: 10, minute: 20, concern: "방향", question: null, maritalStatus: "married", asOf: "2027-02-10T12:00:00+09:00" };
const widow: ComputeInput = { ...base, gender: "F", year: 1960, month: 11, day: 26, hour: 6, minute: 15, concern: "사랑", maritalStatus: "widowed", asOf: "2027-04-12T12:00:00+09:00" };
const asked: ComputeInput = { ...base, year: 1991, month: 3, day: 9, hour: 21, minute: 10, maritalStatus: "single", question: "이직은 언제쯤 하는 게 좋을까?", concern: "일" };

describe("명식 데이터 표", () => {
  const chart = computeChart(base);
  const t = buildDataTable(chart, new Date("2027-02-10T03:00:00Z"));
  it("요청한 항목이 모두 들어 있다", () => {
    for (const k of ["[기본 정보]", "[사주팔자]", "지장간(십신)", "천간 십신", "지지 십신", "십이운성", "납음", "12신살(연지 기준)", "[월령]", "[오행 분포]", "[강약과 용신]", "[원국 안의 관계]", "[신살]", "[공망]", "[대운]", "[세운]", "월운 12개", "[개운]"]) assert.ok(t.includes(k), k);
    for (const k of ["결제일: 2027년 2월 10일", "오늘 날짜(작성일): 2027년 2월 10일", "성별: 남성", `지금 나이: 만 ${chart.age}세`, "혼인 상태: 기혼", "자녀: 말하지 않을래", "고민 분야: 방향", "질문: 없음"]) assert.ok(t.includes(k), k);
  });
  it("세운은 복기 해부터 6년, 월운은 신년 12개, 대운은 전부", () => {
    for (let y = chart.yearRoles.review; y < chart.yearRoles.review + 6; y++) assert.ok(t.includes(`- ${y}년`), String(y));
    assert.equal((t.match(/^- \d{4}년 \d{1,2}월 · /gm) ?? []).length, 12);
    assert.equal((t.match(/^- \d+번 /gm) ?? []).length, chart.daewoon.length);
  });
  it("결제일 이전 달은 지난 달로 표시된다", () => {
    assert.match(t, /2027년 1월 · .* 지난 달\(돌아보는 말로만\)/);
    assert.match(t, /2027년 2월 · .* 결제일이 든 달/);
  });
  it("시주·일주·월주·연주 순", () => {
    assert.match(t, /\| 항목 \| 시주 \| 일주 \| 월주 \| 연주 \|/);
  });
});

describe("프롬프트·스키마", () => {
  it("프롬프트는 짧고, 첫마디 앞부분(은행 본문 + 다리)을 그대로 넘긴다", () => {
    const chart = computeChart(base);
    assert.ok(SYSTEM_PROMPT.length < 600, `system ${SYSTEM_PROMPT.length}자`);
    assert.ok(buildUserPrompt(chart).includes(introPrefixOf(chart)));
  });
  it("스키마는 장마다 소제목 순서(화면 구조)를 설명으로 알려 준다(혼인 상태별)", () => {
    for (const c of [base, widow, asked]) {
      const chart = computeChart(c);
      const s = buildReportSchema(chart) as { properties: Record<string, { description: string }> };
      for (const spec of chapterSpecs(chart)) for (const h of spec.headings) assert.ok(s.properties[spec.key].description.includes(`'${h}'`), `${spec.key} ${h}`);
    }
    const w = chapterSpecs(computeChart(widow));
    assert.ok(w.find((x) => x.key === "love")!.headings.includes("마음 기댈 곳이 생기는 시기"));
    assert.ok(w.find((x) => x.key === "marriage")!.headings.includes("자녀·아랫세대와의 인연"));
    assert.equal(chapterSpecs(computeChart(asked)).find((x) => x.key === "answer")!.headings[0], "질문에 대한 답");
  });
  it("모든 객체가 additionalProperties:false (구조화 출력 조건)", () => {
    const walk = (n: unknown): void => {
      if (!n || typeof n !== "object") return;
      const o = n as Record<string, unknown>;
      if (o.type === "object") assert.equal(o.additionalProperties, false);
      for (const v of Object.values(o)) walk(v);
    };
    walk(buildReportSchema(computeChart(base)));
  });
});

describe("화면 양식에 끼워 넣기", () => {
  for (const c of [base, widow, asked]) {
    it(`장 13개가 화면 블록으로 읽힌다 (${c.maritalStatus})`, () => {
      const chart = computeChart(c);
      const content = mockReportContent(chart);
      assert.deepEqual(validateContent(chart, content), []);
      const s = renderSections(chart, content);
      assert.deepEqual(Object.keys(s), [...SECTION_ORDER]);
      const ty = parseSection(s.threeYears).parts[0].blocks;
      assert.equal(ty.find((b) => b.type === "months")?.type === "months" && (ty.find((b) => b.type === "months") as { items: unknown[] }).items.length, 12);
      assert.ok(ty.some((b) => b.type === "yearRows"));
      const dw = parseSection(s.daewoon).parts[0].blocks.find((b) => b.type === "daewoon") as { rows: { now: boolean }[] };
      assert.equal(dw.rows.length, chart.daewoon.length);
      assert.equal(dw.rows.filter((r) => r.now).length, chart.currentDaewoonIndex >= 0 ? 1 : 0);
      assert.ok(s.intro.includes(introPrefixOf(chart).split(" 근데 진짜")[0]), "첫마디 앞부분이 그대로 붙는다");
      if (c.question) assert.ok(s.answer.includes(`「${c.question}」`));
      const core = coreOf(chart, content);
      assert.equal(core.months.length, 12);
      assert.ok(core.months.every((m) => m.ym.startsWith(`${chart.yearRoles.main}-`)));
    });
  }
});

describe("AI 1회 호출과 1회 재호출", () => {
  const chart = computeChart(base);
  const good = JSON.stringify(mockReportContent(chart));
  const res = (text: string, stopReason = "end_turn") => ({ text, model: "claude-sonnet-5-5", stopReason, usage: { inputTokens: 9000, outputTokens: 25000, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 }, durationMs: 1 });
  beforeEach(() => delete process.env.MOCK_AI);
  it("JSON이 정상이면 1회로 끝난다", async () => {
    let n = 0;
    const stream: StreamFn = async () => (n++, res(good));
    const out = await generateReport(chart, { stream });
    assert.equal(n, 1);
    assert.equal(out.calls.length, 1);
  });
  it("JSON이 깨지면 1회만 다시 부르고 성공하면 쓴다(호출 2건 기록)", async () => {
    let n = 0;
    const stream: StreamFn = async () => (n++ === 0 ? res('{"oneLine": "끊김') : res(good));
    const out = await generateReport(chart, { stream });
    assert.equal(n, 2);
    assert.deepEqual(out.calls.map((c) => c.phase), ["primary", "retry"]);
  });
  it("두 번 다 깨지면 생성 실패(환불 대상), 호출 비용은 남긴다", async () => {
    const stream: StreamFn = async () => res("not json");
    await assert.rejects(generateReport(chart, { stream }), (e: unknown) => e instanceof GenerationFailedError && e.usageCalls.length === 2);
  });
  it("소제목 수가 다르면 받은 소제목을 그대로 쓰고, 같으면 코드 소제목을 쓴다", () => {
    const c = mockReportContent(chart);
    c.money.sections = [{ heading: "AI가 붙인 제목", paragraphs: ["문단"] }];
    assert.match(renderSections(chart, c).money, /### AI가 붙인 제목/);
    const d = mockReportContent(chart);
    d.money.sections = d.money.sections.map((x) => ({ ...x, heading: "다른 이름" }));
    assert.doesNotMatch(renderSections(chart, d).money, /다른 이름/);
  });
  it("열두 달이 다 오지 않으면 형식 실패로 본다", async () => {
    const bad = mockReportContent(chart);
    bad.months = bad.months.slice(0, 11);
    assert.ok(validateContent(chart, bad).includes("months(12)"));
  });
  it("진행률: 받은 글에 나타난 장 키 수", () => {
    assert.equal(progressOf('{"oneLine":"a","intro":{"paragraphs":[]},"myeongsik":{'), 2);
  });
});

describe("MOCK 전체 흐름: 결제 → 작성 중(첫마디 즉시) → 리포트 → 메일", () => {
  let mem: MemoryRedis;
  const published: string[] = [];
  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    process.env.MOCK_AI = "1";
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    published.length = 0;
    setQstashForTest({ publishJSON: async (o: { url: string }) => (published.push(o.url), { messageId: "m" }) } as unknown as Client);
  });
  afterEach(() => {
    setRedisForTest(null);
    setQstashForTest(null);
    delete process.env.MOCK_AI;
    delete process.env.MANUAL_APPROVAL;
  });

  async function seed(orderId: string, input: ComputeInput, email = "dev@localhost") {
    const order: OrderRecord = { orderId, productId: "lifetime", amount: 34900, email, status: "paid", viewToken: createViewToken(), yearRoles: computeChart(input).yearRoles, createdAt: new Date().toISOString() };
    await saveOrder(order);
    await saveJob({ orderId, productId: "lifetime", input, email });
    await initReport(orderId, computeChart(input));
    return order;
  }
  const call = async (order: OrderRecord) => (await GET(new Request(`http://x/api/report/${order.orderId}?t=${order.viewToken}`), { params: Promise.resolve({ orderId: order.orderId }) })).json();

  it("작성 중에도 첫마디가 오고, 생성이 끝나면 13장이 열리고 send 뒤 sent", async () => {
    const order = await seed("o-1", base);
    const before = await call(order);
    assert.equal(before.status, "paid");
    assert.ok(before.firstWords.sentences.length >= 6);
    assert.match(before.firstWords.bridge, /진짜 이야기는 여기서부터야/);
    assert.equal(before.tocReadyCount, 0);

    await handleGenerate("o-1");
    assert.ok(published.some((u) => u.endsWith("/api/jobs/send")));
    const mid = await call(order);
    assert.equal(mid.completedJobs, mid.totalJobs);
    assert.equal(mid.tocReadyCount, 13, "dev에서는 생성이 끝나면 바로 보인다");

    await handleSend("o-1");
    assert.equal((await getOrder("o-1"))?.status, "sent");
    const after = await call(order);
    assert.equal(after.status, "sent");
    assert.ok(after.calendar === null || typeof after.calendar.ics === "string");
    assert.equal(after.core.months.length, 12);
  });

  it("다시 불러도 생성은 한 번만(멱등)", async () => {
    await seed("o-2", base);
    await handleGenerate("o-2");
    const r = await handleGenerate("o-2");
    assert.equal(r.skipped, true);
  });

  it("MANUAL_APPROVAL=true면 held로 두고 보내지 않는다", async () => {
    process.env.MANUAL_APPROVAL = "true";
    await seed("o-3", widow);
    await handleGenerate("o-3");
    await handleSend("o-3");
    assert.equal((await getOrder("o-3"))?.status, "held");
    const rep = await getReport("o-3");
    assert.ok(rep?.content);
  });

  it("메일 구성: 첨부(리포트·달력)와 요약 본문이 만들어진다", async () => {
    await seed("o-4", asked, "customer@example.com");
    await handleGenerate("o-4");
    const mail = await composeOrderMail("o-4");
    assert.ok(!("skipReason" in mail && mail.skipReason));
    const m = mail as { attachments: { filename: string }[]; text: string; html: string };
    assert.ok(m.attachments.some((a) => /\.html$|\.pdf$/.test(a.filename)));
    assert.match(m.text, /34,900원/);
  });
});
