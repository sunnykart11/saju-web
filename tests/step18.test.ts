import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { POST as devStartPost } from "../src/app/api/dev/start/route.ts";
import { postprocessSection } from "../src/lib/ai/postprocess.ts";
import { SECTION_JOBS, SECTION_JOB_COUNT, sectionStorageKey } from "../src/lib/ai/sections.ts";
import { devAsOfLocalToIso, isDevAsOfAllowed, resolveAsOf } from "../src/lib/dev-asof.ts";
import { giveUpRegen, handleRegen, handleSection, jobDeps, maybeEnqueueSend } from "../src/lib/jobs/handlers.ts";
import { setQstashForTest } from "../src/lib/queue.ts";
import { isReflected } from "../src/lib/report/audit-depth.ts";
import { inspectGaewoonMismatches, inspectSectionMonthConflicts } from "../src/lib/report/audit-checks.ts";
import { applySafetyNet, buildRegenNotes, dedupeTriggers, opsAlertLine, pickBetter } from "../src/lib/report/regen.ts";
import { auditSectionJob, REGEN_TRIGGER_CODES } from "../src/lib/report/section-audit.ts";
import { buildTimingPlan, FUTURE_CHAPTER_CAP } from "../src/lib/report/timing-plan.ts";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import {
  createViewToken,
  getReport,
  initReport,
  pendingRegenJobIds,
  REGEN_MAX_PER_ORDER,
  reserveRegen,
  saveOrder,
  setRedisForTest,
  setReportCore,
  setReportSection,
  type RegenTrigger,
  type SectionResult,
} from "../src/lib/store.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

/* 합성 입력 — 실제 인물과 무관 */
const BASE: ComputeInput = {
  name: "합성",
  gender: "F",
  calendar: "solar",
  year: 1994,
  month: 11,
  day: 3,
  hour: 14,
  minute: 0,
  concern: "가족",
  question: "자녀가 생길 시기",
  maritalStatus: "married",
  asOf: "2026-12-02T12:00:00+09:00",
};

const here = path.dirname(fileURLToPath(import.meta.url));
const golden = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "report-golden.json"), "utf8")) as { chart: ReturnType<typeof computeChart>; core: Parameters<typeof setReportCore>[1] };

const ALL_KEYS = SECTION_JOBS.map((j) => sectionStorageKey(j));

describe("18차 장 단위 감사 라이브러리", () => {
  const chart = computeChart(BASE);
  it("재생성 트리거는 정밀도 높은 치명만 쓴다(오탐 있던 항목은 제외)", () => {
    for (const code of ["짝이 안 맞는 따옴표", "나이 불일치", "간지 불일치", "대운 날짜 불일치", "달 평가 불일치", "배정 밖 달", "규칙 문장 누출"]) assert.ok(REGEN_TRIGGER_CODES.has(code), code);
    for (const code of ["배우자 성별 단정", "엔진 표현 노출", "개운표", "추천·주의 충돌"]) assert.ok(!REGEN_TRIGGER_CODES.has(code), code);
  });
  it("깨진 따옴표·작성 지시 누출은 트리거, 배우자 성별 단정은 참고로만", () => {
    const md = '## 부부 애정운\n\n네가 야근한 날 "밥은 먹었어? 그런 현실감이 와닿아. 이 장에서는 흐름을 봐. 아내와 상의해.';
    const a = auditSectionJob(chart, "love", md);
    const codes = a.triggers.map((t) => t.code);
    assert.ok(codes.includes("짝이 안 맞는 따옴표"));
    assert.ok(codes.includes("규칙 문장 누출"));
    assert.ok(!codes.includes("배우자 성별 단정"));
    assert.ok(a.findings.some((f) => f.code === "배우자 성별 단정"));
  });
  it("간지 오류·배정 밖 달이 트리거가 된다", () => {
    const m = chart.monthly.find((x) => x.ym === "2027-08")!;
    const wrong = `${m.stem}${m.branch}` === "丁亥" ? "戊申" : "丁亥";
    const a = auditSectionJob(chart, "answer_futureLetters", `<<<SAJU:answer>>>\n## 아씨에게 물은 한 가지\n\n📜 근거: 2027년 8월(${wrong})은 좋아.\n\n<<<SAJU:futureLetters>>>\n## 편지\n\n2027년 12월 31일의 내가 2026년 12월의 나에게 편지를 써.`);
    assert.ok(a.triggers.some((t) => t.code === "간지 불일치"));
    const b = auditSectionJob(chart, "money", "## 재물운\n\n2027년 2월에 큰돈이 들어와.");
    assert.ok(b.triggers.some((t) => t.code === "배정 밖 달" || t.code === "달 언급 불허 장"));
  });
  it("깨끗한 장은 트리거가 없다", () => {
    const a = auditSectionJob(chart, "money", "## 재물운\n\n### 한 줄로 보면\n돈은 꾸준히 쌓는 쪽이 맞아.\n\n✅ 아씨의 한마디: 기준을 먼저 정해.");
    assert.deepEqual(a.triggers, []);
  });
});

describe("18차 재생성 순수 함수", () => {
  const t = (code: string, snippet: string): RegenTrigger => ({ code, section: "love", line: 3, snippet, note: "메모" });
  it("트리거 중복 제거, 수정 지시 줄(최대 8줄), 채택 규칙", () => {
    const list = [t("간지 불일치", "같은 문장"), t("간지 불일치", "같은 문장"), ...Array.from({ length: 12 }, (_, i) => t("나이 불일치", `문장 ${i}`))];
    assert.equal(dedupeTriggers(list).length, 13);
    const notes = buildRegenNotes(list);
    assert.equal(notes.length, 8);
    assert.match(notes[0], /^- \[간지 불일치\] "같은 문장"/);
    assert.equal(pickBetter(2, 1), "second");
    assert.equal(pickBetter(2, 2), "second");
    assert.equal(pickBetter(1, 2), "first");
  });
  it("운영자 알림 줄에는 이름·질문이 없고 코드·장·줄만 있다", () => {
    const line = opsAlertLine("ord1", "love", [t("간지 불일치", "민감한 문장 내용")], "remaining after regen");
    assert.match(line, /^OPS_ALERT /);
    assert.ok(!line.includes("민감한 문장 내용"));
  });
  it("안전망은 배정 밖 달 문장과 작성 지시 문장을 지운다", () => {
    const chart = computeChart(BASE);
    const out = applySafetyNet("돈은 꾸준히 쌓는 쪽이 맞아. 수입을 늘리기보다 기준을 먼저 정해. 2027년 2월에 조심해. 이 장에서는 흐름을 볼게. 가계부를 한 번 정리해 두면 마음이 편해져. 큰 지출은 하루 미뤄서 다시 봐.", chart, "money");
    assert.ok(out.includes("돈은 꾸준히 쌓는 쪽이 맞아.") && out.includes("큰 지출은 하루 미뤄서 다시 봐."));
    assert.ok(!out.includes("2월") && !out.includes("이 장에서는"));
  });
  it("후처리는 이제 삭제형을 기본으로 켜지 않는다(안전망에서만)", () => {
    const md = "이직 이야기야. 이 장에서는 흐름을 볼게. 끝이야.";
    assert.ok(postprocessSection(md, 36, { jobId: "career" }).markdown.includes("이 장에서는"));
    assert.ok(!postprocessSection(md, 36, { jobId: "career", legacyDeletions: true }).markdown.includes("이 장에서는"));
  });
});

describe("18차 재생성 작업 흐름(MemoryRedis·MOCK)", () => {
  let mem: MemoryRedis;
  let published: { url: string; body: Record<string, unknown> }[];
  const prev = { ai: process.env.MOCK_AI, fast: process.env.MOCK_AI_FAST, site: process.env.NEXT_PUBLIC_SITE_URL };
  const realAudit = jobDeps.audit;
  const orderId = "regen-1";

  const trig = (n = 1): RegenTrigger[] => Array.from({ length: n }, (_, i) => ({ code: "간지 불일치", section: "money", line: i + 1, snippet: `문장 ${i}` }));

  async function setup() {
    await saveOrder({ orderId, productId: "lifetime", amount: 0, email: "a@b.c", status: "generating", viewToken: createViewToken(), yearRoles: { review: 2026, main: 2027 }, createdAt: new Date().toISOString() });
    await initReport(orderId);
    await setReportCore(orderId, golden.core, golden.chart, { publishedAt: null, startedAt: null, completedAt: null, durationMs: null, inputTokens: null, outputTokens: null, stopReason: null });
  }
  const base = (jobId: string, md = "## 재물운\n\n본문."): SectionResult => ({
    markdown: md, durationMs: 1, jobId, publishedAt: "", startedAt: "", completedAt: "", inputTokens: 1, outputTokens: 1, stopReason: "end_turn",
    styleIssues: [], styleRewrites: [], charCount: md.length, rawCharCount: md.length, contentBlockCounts: {}, attempts: 1, continued: false,
  });

  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    published = [];
    setQstashForTest({ publishJSON: async (a: { url: string; body: Record<string, unknown> }) => { published.push({ url: a.url, body: a.body }); return { messageId: "m" }; } } as never);
    process.env.MOCK_AI = "1";
    process.env.MOCK_AI_FAST = "1";
    process.env.NEXT_PUBLIC_SITE_URL = "http://127.0.0.1:3000";
  });
  afterEach(() => {
    jobDeps.audit = realAudit;
    setRedisForTest(null);
    setQstashForTest(null);
    mem.clear();
    for (const [k, v] of [["MOCK_AI", prev.ai], ["MOCK_AI_FAST", prev.fast], ["NEXT_PUBLIC_SITE_URL", prev.site]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("치명이 나온 장은 pending으로 저장하고 regen 작업만 발행한다(send는 아직)", async () => {
    await setup();
    // 나머지 10장은 미리 채워 둔다
    for (const j of SECTION_JOBS.filter((x) => x.jobId !== "money")) await setReportSection(orderId, sectionStorageKey(j), base(j.jobId), SECTION_JOB_COUNT, ALL_KEYS);
    jobDeps.audit = () => ({ findings: [], triggers: trig(2) });
    await handleSection(orderId, "money");
    const rep = await getReport(orderId, ALL_KEYS);
    assert.equal(rep?.sections.money.regen?.state, "pending");
    assert.deepEqual(pendingRegenJobIds(rep!), ["money"]);
    assert.ok(published.some((p) => p.url.endsWith("/api/jobs/regen") && p.body.jobId === "money"));
    assert.ok(!published.some((p) => p.url.endsWith("/api/jobs/send")), "재생성 중에는 send를 발행하지 않는다");
  });

  it("재생성이 깨끗하면 새 본문을 채택하고 send가 발행된다", async () => {
    await setup();
    for (const j of SECTION_JOBS.filter((x) => x.jobId !== "money")) await setReportSection(orderId, sectionStorageKey(j), base(j.jobId), SECTION_JOB_COUNT, ALL_KEYS);
    await setReportSection(orderId, "money", { ...base("money"), regen: { state: "pending", triggers: trig(2), requestedAt: new Date().toISOString() } }, SECTION_JOB_COUNT, ALL_KEYS);
    jobDeps.audit = () => ({ findings: [], triggers: [] });
    await handleRegen(orderId, "money");
    const rep = await getReport(orderId, ALL_KEYS);
    assert.equal(rep?.sections.money.regen?.state, "done");
    assert.notEqual(rep?.sections.money.markdown, "## 재물운\n\n본문.");
    assert.ok(published.some((p) => p.url.endsWith("/api/jobs/send")));
  });

  it("재생성 뒤에도 치명이 남으면 안전망을 적용하고 gaveup으로 확정, 그래도 send는 나간다", async () => {
    await setup();
    for (const j of SECTION_JOBS.filter((x) => x.jobId !== "money")) await setReportSection(orderId, sectionStorageKey(j), base(j.jobId), SECTION_JOB_COUNT, ALL_KEYS);
    await setReportSection(orderId, "money", { ...base("money"), regen: { state: "pending", triggers: trig(1), requestedAt: new Date().toISOString() } }, SECTION_JOB_COUNT, ALL_KEYS);
    jobDeps.audit = () => ({ findings: [], triggers: trig(1) });
    await handleRegen(orderId, "money");
    const rep = await getReport(orderId, ALL_KEYS);
    assert.equal(rep?.sections.money.regen?.state, "gaveup");
    // 같은 오류 코드가 그대로 남았다: 성공(done)이 아니고, 삭제형 안전망 없이 마지막 관문으로 넘긴다
    assert.equal(rep?.sections.money.regen?.repeated, true);
    assert.equal(rep?.sections.money.regen?.safetyNet, false);
    assert.equal(rep?.sections.money.regen?.remaining?.length, 1);
    assert.ok(published.some((p) => p.url.endsWith("/api/jobs/send")));
  });

  it("재생성 뒤 다른 오류가 남으면 안전망을 쓰고, 어느 쪽도 done으로 기록하지 않는다", async () => {
    await setup();
    for (const j of SECTION_JOBS.filter((x) => x.jobId !== "money")) await setReportSection(orderId, sectionStorageKey(j), base(j.jobId), SECTION_JOB_COUNT, ALL_KEYS);
    await setReportSection(orderId, "money", { ...base("money"), regen: { state: "pending", triggers: trig(1), requestedAt: new Date().toISOString() } }, SECTION_JOB_COUNT, ALL_KEYS);
    jobDeps.audit = () => ({ findings: [], triggers: [{ code: "다른 오류", section: "money", line: 1, snippet: "다른 문장" }] });
    await handleRegen(orderId, "money");
    const rep = await getReport(orderId, ALL_KEYS);
    assert.equal(rep?.sections.money.regen?.state, "gaveup");
    assert.equal(rep?.sections.money.regen?.repeated, undefined);
    assert.equal(rep?.sections.money.regen?.safetyNet, true);
  });

  it("주문당 재생성 4장 상한: 5번째는 예약이 안 되고 안전망 + 알림", async () => {
    await setup();
    for (let i = 0; i < REGEN_MAX_PER_ORDER; i++) assert.equal(await reserveRegen(orderId), true);
    assert.equal(await reserveRegen(orderId), false);
    jobDeps.audit = () => ({ findings: [], triggers: [{ code: "규칙 문장 누출", section: "money", line: 1, snippet: "이 장에서는" }] });
    await handleSection(orderId, "money");
    const rep = await getReport(orderId, ALL_KEYS);
    assert.equal(rep?.sections.money.regen?.state, "gaveup");
    assert.ok(!published.some((p) => p.url.endsWith("/api/jobs/regen")));
  });

  it("재생성 재시도가 소진되면 giveUpRegen이 첫 본문에 안전망을 적용해 확정한다", async () => {
    await setup();
    await setReportSection(orderId, "money", { ...base("money", "## 재물운\n\n좋아. 이 장에서는 흐름을 봐. 끝."), regen: { state: "pending", triggers: trig(1), requestedAt: new Date().toISOString() } }, SECTION_JOB_COUNT, ALL_KEYS);
    assert.equal(await giveUpRegen(orderId, "money", "regen retries exhausted"), true);
    const rep = await getReport(orderId, ALL_KEYS);
    assert.equal(rep?.sections.money.regen?.state, "gaveup");
    assert.ok(!rep?.sections.money.markdown.includes("이 장에서는"));
    assert.equal(await giveUpRegen(orderId, "money", "again"), false);
  });

  it("send는 모든 장이 끝나고 재생성 중인 장이 없을 때 한 번만 발행한다", async () => {
    await setup();
    for (const j of SECTION_JOBS) await setReportSection(orderId, sectionStorageKey(j), base(j.jobId), SECTION_JOB_COUNT, ALL_KEYS);
    assert.equal(await maybeEnqueueSend(orderId), true);
    assert.equal(await maybeEnqueueSend(orderId), false);
    assert.equal(published.filter((p) => p.url.endsWith("/api/jobs/send")).length, 1);
  });

  it("재생성 호출은 원장에 phase regen으로 남는다(타입)", async () => {
    const { appendUsageLedger } = await import("../src/lib/store.ts");
    await setup();
    await appendUsageLedger(orderId, "money", 1, [{ phase: "regen", model: "claude-sonnet-5-5", inputTokens: 100, outputTokens: 50, stopReason: "end_turn" }]);
    const rep = await getReport(orderId, ALL_KEYS);
    assert.ok(rep?.usageLedger.some((e) => e.phase === "regen"));
  });
});

describe("18차 개발용 결제일(asOf) 입력", () => {
  it("datetime-local 값을 한국 시각 ISO로 바꾸고, 잘못된 값은 null", () => {
    assert.equal(devAsOfLocalToIso("2027-03-15T12:00"), "2027-03-15T12:00:00+09:00");
    assert.equal(devAsOfLocalToIso("2027-03-15"), null);
    assert.equal(devAsOfLocalToIso(""), null);
  });
  it("개발에서는 클라이언트 asOf를 받고 운영에서는 무시한다", () => {
    const now = new Date("2026-12-02T03:00:00.000Z");
    assert.equal(resolveAsOf("2027-03-15T12:00:00+09:00", { NODE_ENV: "development" }, now), "2027-03-15T12:00:00+09:00");
    assert.equal(resolveAsOf("2027-03-15T12:00:00+09:00", { NODE_ENV: "production" }, now), now.toISOString());
    assert.equal(resolveAsOf("2027-03-15T12:00:00+09:00", { NODE_ENV: "production", DEV_NOW: "2027-03-15T12:00:00+09:00" }, now), now.toISOString());
    assert.equal(isDevAsOfAllowed({ NODE_ENV: "production" }), false);
    assert.equal(isDevAsOfAllowed({ NODE_ENV: "test" }), true);
  });
  it("/api/dev/start는 운영 빌드에서 404", async () => {
    const prevEnv = process.env.NODE_ENV;
    (process.env as Record<string, string>).NODE_ENV = "production";
    try {
      const res = await devStartPost(new Request("http://x/api/dev/start", { method: "POST", body: JSON.stringify({ asOf: "2027-03-15T12:00:00+09:00" }) }));
      assert.equal(res.status, 404);
    } finally {
      (process.env as Record<string, string>).NODE_ENV = prevEnv ?? "test";
    }
  });
  it("입력칸은 개발 빌드에서만 보인다(결제 직전 화면은 onDevPay가 있을 때만, ProductFlow는 production이 아닐 때만 넘긴다)", () => {
    const co = fs.readFileSync(path.join(here, "..", "src/components/PrePayScreen.tsx"), "utf8");
    const pf = fs.readFileSync(path.join(here, "..", "src/components/ProductFlow.tsx"), "utf8");
    assert.match(co, /\{onDevPay && process\.env\.NODE_ENV !== "production" \? \(\s*<label[^>]*data-dev-only="asof"/);
    assert.match(pf, /onDevPay=\{process\.env\.NODE_ENV !== "production" \? handleDevPay : undefined\}/);
    const pv = fs.readFileSync(path.join(here, "..", "src/app/api/preview/route.ts"), "utf8");
    assert.match(pv, /parseBirthInput\(raw, resolveAsOf\)/);
  });
});

describe("18차 지난 목록 반영(오탐·상한)", () => {
  it("같은 해를 받은 장은 질문 장이 가져가도 3개 장을 넘지 않는다", () => {
    const qs: [string | null, string][] = [["돈을 모을 수 있을까?", "돈"], ["이직해도 될까?", "일"], ["자녀가 생길 시기", "가족"], ["연애는 언제 할까?", "사랑"], [null, "방향"]];
    for (const [q, c] of qs) {
      for (const ms of ["single", "married"] as const) {
        for (const g of ["F", "M"] as const) {
          const chart = computeChart({ ...BASE, gender: g, question: q, concern: c, maritalStatus: ms });
          const plan = buildTimingPlan(chart);
          for (const y of [2028, 2029, 2030]) assert.ok((plan.futureCount[y] ?? 0) <= FUTURE_CHAPTER_CAP, `${q} ${g} ${ms} ${y}: ${plan.futureCount[y]}`);
        }
      }
    }
  });
  it("개운표: 다른 오행 색이라도 '줄여·부담' 같은 회피 문장이면 권유가 아니라 건너뛴다", () => {
    const gw = { element: "금", colors: ["흰색", "은색"], directions: ["서쪽"], numbers: [4, 9], season: "가을" } as never;
    assert.equal(inspectGaewoonMismatches("## 개운법\n초록빛이 짙은 공간에 오래 머물면 지쳐. 초록은 적당히 줄여.", gw).length, 0);
    assert.ok(inspectGaewoonMismatches("## 개운법\n초록 소품을 가까이 둬.", gw).length > 0);
  });
  it("강도3 근거: '쇠 기운이 필요해'처럼 한 글자 오행 말도 기운과 함께면 반영으로 본다", () => {
    const chart = computeChart(BASE);
    const ev = analysisOf(chart).evidenceIndex["yongshin"];
    const el = ev.keywords[0];
    assert.ok(isReflected(`너한테 필요한 기운은 ${el} 기운이야.`, ev));
    assert.ok(!isReflected("전혀 다른 이야기야.", ev));
  });
  it("추천·주의 충돌: '흔들리기 쉬운 달이라 빡빡하게 채우지 않는 게 좋아'는 추천 문맥이 아니다", () => {
    const md = "반대로 2월과 5월과 12월은 흔들리기 쉬운 달이라 일정을 빡빡하게 채우지 않는 게 좋아.";
    assert.equal(inspectSectionMonthConflicts(md, ["2027-02", "2027-05", "2027-12"]).length, 0);
  });
  it("CLAUDE.md Redis 표에 lock:regen·lock:send가 있다", () => {
    const md = fs.readFileSync(path.join(here, "..", "CLAUDE.md"), "utf8");
    assert.match(md, /`lock:regen:\{orderId\}`/);
    assert.match(md, /`lock:send:\{orderId\}`/);
  });
});
