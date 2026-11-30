import assert from "node:assert/strict";
import { getBrief } from "../src/lib/report/briefs.ts";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  SECTION_JOB_COUNT,
  SECTION_JOBS,
  sectionJobsLongestFirst,
  sectionStorageKey,
} from "../src/lib/ai/sections.ts";
import { isMockAi, mockCoreInsight, mockDelayMs, mockSectionMarkdown } from "../src/lib/ai/mock.ts";
import { HAIKU_MODEL, SONNET_MODEL } from "../src/lib/ai/types.ts";
import {
  buildCoreUserPrompt,
  buildDaewoonPromptItems,
  buildSectionUserPrompt,
  sanitizePreviewForPrompt,
  chartForPrompt,
  SYSTEM_PROMPT,
} from "../src/lib/ai/prompts.ts";
import { decryptPayload, encryptPayload } from "../src/lib/crypto.ts";
import { computeChart } from "../src/lib/saju/compute.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";
import {
  buildFixedCoreMonths,
  monthTagToCustomerLabel,
  selectMainYearMonths,
} from "../src/lib/saju/month-scores.ts";
import { buildPreview, findLowestEnergyMonth } from "../src/lib/saju/preview.ts";
import {
  DEV_REPORT_SENT_TTL_SECONDS,
  JOB_TTL_SECONDS,
  REPORT_SENT_TTL_SECONDS,
  createViewToken,
  getJob,
  getJobTtl,
  getReport,
  getReportTtl,
  initReport,
  markSent,
  reportSentTtlSeconds,
  saveJob,
  saveOrder,
  setRedisForTest,
  setReportCore,
  setReportSection,
  type JobPayload,
  type OrderRecord,
  type SectionResult,
} from "../src/lib/store.ts";
import { handleSection } from "../src/lib/jobs/handlers.ts";
import { QSTASH_RETRIES, QSTASH_RETRY_DELAY } from "../src/lib/queue.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const ALL_KEYS = SECTION_JOBS.map((j) => sectionStorageKey(j));

function secResult(jobId: string, key: string): SectionResult {
  const now = new Date().toISOString();
  const markdown = `## ${key}`;
  return {
    markdown,
    durationMs: 10,
    jobId,
    publishedAt: now,
    startedAt: now,
    completedAt: now,
    inputTokens: null,
    outputTokens: null,
    stopReason: "end_turn",
    styleIssues: [],
    styleRewrites: [],
    charCount: markdown.length,
    rawCharCount: markdown.length,
    contentBlockCounts: { text: 1 },
    attempts: 1,
    continued: false,
  };
}

const SECRET = "test-payload-encryption-key-32b!!";

function sampleInput(asOf = "2026-11-18T03:00:00.000Z") {
  return {
    name: "테스트",
    gender: "M" as const,
    calendar: "solar" as const,
    year: 1990,
    month: 5,
    day: 15,
    hour: 10,
    minute: 30,
    concern: "방향",
    question: "이직?",
    maritalStatus: "single" as const,
    asOf,
  };
}

describe("report pipeline constants", () => {
  it("Sonnet 섹션 작업이 정확히 11개", () => {
    assert.equal(SECTION_JOB_COUNT, 11);
    assert.equal(SECTION_JOBS.length, 11);
    assert.equal(SECTION_JOBS.some((j) => j.jobId === "threeYears_next"), false);
  });

  it("모델 ID는 PRD 값 그대로", () => {
    assert.equal(HAIKU_MODEL, "claude-haiku-5-5");
    assert.equal(SONNET_MODEL, "claude-sonnet-5-5");
  });

  it("TTL 상수는 job 72h · report 발송 후 운영 1h / 개발 24h", () => {
    assert.equal(JOB_TTL_SECONDS, 72 * 3600);
    assert.equal(REPORT_SENT_TTL_SECONDS, 3600);
    assert.equal(DEV_REPORT_SENT_TTL_SECONDS, 24 * 3600);
    assert.equal(reportSentTtlSeconds("production"), 3600);
    assert.equal(reportSentTtlSeconds("development"), 24 * 3600);
  });

  it("QStash 재시도 간격은 첫 재시도 10초 이내 식 · 최대 2회 추가", () => {
    assert.equal(QSTASH_RETRY_DELAY, "pow(2, retried) * 2000");
    assert.equal(QSTASH_RETRIES, 2);
  });

  it("section 발행 순서는 긴 장 먼저 (Free Max Parallelism 대비)", () => {
    const ordered = sectionJobsLongestFirst();
    assert.equal(ordered.length, 11);
    for (let i = 1; i < ordered.length; i++) {
      assert.ok(
        ordered[i - 1].targetChars >= ordered[i].targetChars,
        `${ordered[i - 1].jobId} >= ${ordered[i].jobId}`,
      );
    }
  });

  it("장별 글자 목표·max_tokens는 브리프 값이고, 합계는 약 32,000자", () => {
    let sum = 0;
    for (const job of SECTION_JOBS) {
      assert.ok(job.outline.items.length >= 1);
      const brief = getBrief(job.jobId);
      assert.equal(job.targetChars, brief.targetChars);
      assert.equal(job.maxTokens, brief.maxTokens);
      // 이어쓰기·잘림이 없도록 목표 토큰(글자 × 1.07)보다 충분히 큰 안전선
      assert.ok(job.maxTokens >= brief.targetChars * 1.07 * 1.0, job.jobId);
      sum += job.targetChars;
    }
    assert.ok(sum >= 31_000 && sum <= 33_500, String(sum));
  });
});

describe("mock core months without line", () => {
  it("mockCoreInsight months는 ym·score·tag만", async () => {
    process.env.MOCK_AI = "1";
    process.env.MOCK_AI_FAST = "1";
    const chart = computeChart(sampleInput());
    const core = await mockCoreInsight(chart);
    assert.equal(core.months.length, 24);
    assert.equal(core.yearThemes.length, 2);
    assert.equal(chart.yearly.length, 2);
    assert.equal(chart.monthly.length, 24);
    for (const m of core.months) {
      assert.equal("line" in m, false);
      assert.ok(m.ym);
      assert.ok(m.score >= 1 && m.score <= 5);
      assert.ok(m.tag);
    }
    // 미리보기·복기 달 값은 chart 기반이라 그대로
    assert.ok(findLowestEnergyMonth(chart) >= 1);
    delete process.env.MOCK_AI_FAST;
  });
});

describe("prompts 미리보기 문장 · 복기 달 · 한국어 자료명", () => {
  it("시스템 프롬프트에 미리보기 문장·tense·핵심 결론 모순 금지·미래 단정 금지 포함", () => {
    assert.match(SYSTEM_PROMPT, /미리보기 문장/);
    assert.match(SYSTEM_PROMPT, /사주 데이터/);
    assert.match(SYSTEM_PROMPT, /핵심 결론/);
    assert.match(SYSTEM_PROMPT, /모순/);
    assert.match(SYSTEM_PROMPT, /tense/);
    assert.match(SYSTEM_PROMPT, /점수/);
    assert.match(SYSTEM_PROMPT, /하기 쉬워/);
    assert.match(SYSTEM_PROMPT, /오행 한자/);
  });

  it("코어·섹션 프롬프트에 한국어 자료명·복기 달이 들어가고 D-day·판정 용어 숫자는 빠진다", () => {
    const chart = computeChart(sampleInput());
    const ilju = getIljuProfile(chart.ilju);
    const preview = buildPreview(chart, ilju);
    const month = findLowestEnergyMonth(chart);
    const corePrompt = buildCoreUserPrompt(chart, ilju, `${preview.previewText}\n물길까지 D-278`);
    assert.ok(corePrompt.includes(sanitizePreviewForPrompt(preview.previewText)));
    assert.ok(corePrompt.includes(`${chart.yearRoles.review}년 ${month}월`));
    assert.ok(corePrompt.includes("미리보기 문장:"));
    assert.ok(corePrompt.includes("사주 데이터:"));
    assert.doesNotMatch(corePrompt, /\bD-\s*\d+/);
    assert.doesNotMatch(corePrompt, /supportScore|drainScore|strengthScore|득령|설기/);

    const job = SECTION_JOBS[0];
    const sectionPrompt = buildSectionUserPrompt({
      chart,
      core: {
        oneLine: "x",
        keywords: ["a", "b", "c"],
        strength: "balanced",
        usefulElement: "토",
        yearThemes: [],
        months: [],
        peakMoneyYm: "2027-03",
        cautionYms: [],
        questionTiming: "이동 최적 2027년 4월 전후, 차선 6~7월",
        luckyColor: "남색",
        luckyNumber: 7,
        luckyDirection: "북",
      },
      ilju,
      previewText: `${preview.previewText}\n물길까지 D-278`,
      job,
    });
    // 첫마디에는 미리보기 문구(고민 첫 줄·hookLines)를 주지 않는다: 담당 장이 따로 있다
    assert.equal(sectionPrompt.includes(preview.open.hookLines[0]), false);
    assert.equal(sectionPrompt.includes("2026년 ○월 무렵"), false);
    assert.ok(sectionPrompt.includes("모순 금지"));
    // 첫마디에는 구체적인 달 자료를 넘기지 않는다(달은 복기·신년운·질문 장·질문 분야 장에서만)
    assert.doesNotMatch(sectionPrompt.replace(/\d{4}년 12월 31일의 나에게서/g, ""), /\d{4}년\s*\d{1,2}월/);
    assert.ok(!sectionPrompt.includes("추천 달:"));
    assert.ok(sectionPrompt.includes("고정 구조"));
    assert.ok(sectionPrompt.includes("달·시기 기준"));
    assert.ok(sectionPrompt.includes("근거 재료"));
    assert.ok(sectionPrompt.includes("사주 데이터:"));
    assert.doesNotMatch(sectionPrompt, /^CORE:/m);
    assert.doesNotMatch(sectionPrompt, /^CHART:/m);
    assert.doesNotMatch(sectionPrompt, /\bD-\s*\d+/);
    assert.doesNotMatch(sectionPrompt, /supportScore|drainScore|strengthScore|득령|설기/);
    assert.match(sectionPrompt, /미래 단정 금지/);
    assert.match(sectionPrompt, /할 거야/);
    assert.match(sectionPrompt, /하는 편이 좋은 달이야/);
    assert.match(sectionPrompt, /근거 재료/);
    assert.match(sectionPrompt, /구체적인 달·날짜를 쓰지 않는다/);
    assert.match(sectionPrompt, /대운의 오행·시점은 사주 데이터 daewoon의 라벨만 따르고 추측하지 마/);
    assert.match(sectionPrompt, /현재 대운 = 2017년에 시작한 대운\(2017년~2027년\)/);
    assert.match(sectionPrompt, /현재 나이 36세/);
    assert.match(sectionPrompt, /"N세 대운"이라 쓰지 마/);
    // 공유 자료가 앞, 장별 브리프가 뒤
    assert.ok(sectionPrompt.indexOf("사주 데이터:") < sectionPrompt.indexOf("[이 장 브리프"));
    assert.ok(!sectionPrompt.includes("일주론 자료"));
    // 개운법 장이 아니므로 개운 구체 목록 제한 문구 포함 (고객용 목차 제목 사용)
    assert.match(sectionPrompt, /개운 색·방향·숫자·계절의 구체 목록은 '개운법'에서만/);
    // 고객용 목차 제목 목록 및 규칙 누출·추천 시기 제한·용신 대운·계절 포함
    assert.match(sectionPrompt, /고객용 목차 제목 목록:/);
    assert.match(sectionPrompt, /\[장별 브리프\]/);
    assert.doesNotMatch(sectionPrompt, /물 기운이 들어오는 대운/); // 용신 대운 자료는 대운 장에만
    assert.doesNotMatch(sectionPrompt, /오행 개수\(이 값만\)/);
    assert.match(sectionPrompt, /태어난 달 계절: 巳월\(초여름\)/);
    assert.doesNotMatch(sectionPrompt, /"sinsal"/);
    // 주의 달 6월은 추천 달 및 질문 시기 결론에서 제외됨
    assert.doesNotMatch(sectionPrompt, /차선 6~7월/);
    assert.doesNotMatch(sectionPrompt, /주의 달\(조심할 달\)/);

    // 대운 장에서는 질문 시기 구체 날짜를 넘기지 않고 '아씨에게 물은 한 가지' 안내만 포함
    const daewoonJob = SECTION_JOBS.find((j) => j.jobId === "daewoon")!;
    const daewoonPrompt = buildSectionUserPrompt({
      chart,
      core: {
        oneLine: "x",
        keywords: ["a", "b", "c"],
        strength: "weak",
        usefulElement: "수",
        yearThemes: [],
        months: [],
        peakMoneyYm: "2027-07",
        cautionYms: ["2027-03"],
        questionTiming: "이동 최적 2027년 4월 전후",
        luckyColor: "검정",
        luckyNumber: 1,
        luckyDirection: "북쪽",
      },
      ilju,
      previewText: preview.previewText,
      job: daewoonJob,
    });
    assert.match(daewoonPrompt, /구체적인 달·날짜를 쓰지 마/);
    assert.match(daewoonPrompt, /앞으로 처음 물 기운이 들어오는 대운: 2047년 57세 \(丁亥\)/);
    assert.match(daewoonPrompt, /대운 시점은 정확한 나이와 연도로만 말해/);
    assert.match(daewoonPrompt, /이 장에서만 대운을 '27세 대운'처럼/);
    assert.doesNotMatch(daewoonPrompt, /이동 최적 2027년 4월 전후/);

    // 맨 위 별점은 신년(2027) 12개월을 선택하고, 2027년 8월은 좋은 달(별 4 이상)
    const fixedMonths = buildFixedCoreMonths(chart);
    const mainMonths = selectMainYearMonths(fixedMonths, chart.yearRoles.main);
    assert.equal(mainMonths.length, 12);
    assert.ok(mainMonths.every((m) => m.ym.startsWith("2027-")));
    // 달 이름과 별점은 엔진의 상대 순위가 정한다: 좋은 달 4+, 다지기 3, 쉬어 가는 달·조심할 달 2 이하
    for (const m of mainMonths) {
      const label = monthTagToCustomerLabel(m.tag);
      if (label === "좋은 달") assert.ok(m.score >= 4, m.ym);
      else if (label === "다지기 달") assert.equal(m.score, 3, m.ym);
      else assert.ok(m.score <= 2, m.ym);
    }
  });

  it("chartForPrompt 대운 라벨: 庚午·辛巳·庚辰·辛巳 차트의 壬午·癸未·丁亥·戊子가 물 포함으로 나온다", () => {
    // 1990-05-15 10:30 → 庚午·辛巳·庚辰·辛巳, 용신 수(물)
    const chart = computeChart(sampleInput());
    assert.equal(chart.usefulElement, "수");
    const items = buildDaewoonPromptItems(chart);
    const byGz = new Map(items.map((d) => [`${d.stem}${d.branch}`, d]));

    // 壬午·癸未·丁亥·戊子 확인
    for (const gz of ["壬午", "癸未", "丁亥", "戊子"] as const) {
      const item = byGz.get(gz);
      assert.ok(item, `daewoon missing ${gz}`);
      assert.equal(item.includesUsefulElement, true, `${gz} should include water`);
      assert.match(item.label, /물 기운 들어옴/, `${gz} label=${item.label}`);
      assert.match(item.startDate, /^\d{4}-\d{2}-\d{2}$/);
    }
    assert.equal(byGz.get("丁亥")!.label, "丁亥 → 하늘 불 · 땅 물 · 물 기운 들어옴");
    assert.equal(byGz.get("戊子")!.label, "戊子 → 하늘 흙 · 땅 물 · 물 기운 들어옴");
    // 물이 없는 대운(예: 甲申 → 하늘 나무 · 땅 쇠 · 물 없음) 확인
    const nonWater = byGz.get("甲申");
    if (nonWater) {
      assert.equal(nonWater.includesUsefulElement, false);
      assert.equal(nonWater.label, "甲申 → 하늘 나무 · 땅 쇠 · 물 기운 없음");
    }

    // chartForPrompt 결과에도 동일 라벨이 포함된다
    const promptChart = chartForPrompt(chart) as { daewoon: typeof items };
    assert.equal(promptChart.daewoon.length, items.length);
    assert.equal(
      promptChart.daewoon.find((d) => `${d.stem}${d.branch}` === "丁亥")?.label,
      "丁亥 → 하늘 불 · 땅 물 · 물 기운 들어옴",
    );
  });
});

describe("MOCK_AI", () => {
  it("지연은 1~3초 범위", () => {
    for (const seed of ["core:갑자", "section:money:병인", "x"]) {
      const ms = mockDelayMs(seed);
      assert.ok(ms >= 1000 && ms <= 3000, String(ms));
    }
  });

  it("가짜 코어·본문 생성", async () => {
    process.env.MOCK_AI = "1";
    process.env.MOCK_AI_FAST = "1";
    assert.equal(isMockAi(), true);
    const chart = computeChart(sampleInput());
    const core = await mockCoreInsight(chart);
    assert.ok(core.oneLine.length > 0);
    assert.equal(core.months.length, chart.monthly.length);
    const md = await mockSectionMarkdown(chart, SECTION_JOBS[0]);
    assert.match(md, /^## /m);
    delete process.env.MOCK_AI_FAST;
  });
});

describe("crypto", () => {
  it("encrypt/decrypt roundtrip", () => {
    const token = encryptPayload(JSON.stringify({ a: 1 }), SECRET);
    assert.equal(decryptPayload(token, SECRET), '{"a":1}');
  });
});

describe("store TTL · 재시도", () => {
  let mem: MemoryRedis;

  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    process.env.PAYLOAD_ENCRYPTION_KEY = SECRET;
    process.env.MOCK_AI = "1";
    process.env.MOCK_AI_FAST = "1";
  });

  afterEach(() => {
    setRedisForTest(null);
    mem.clear();
    delete process.env.MOCK_AI_FAST;
  });

  it("job 저장 시 TTL ≈ 72시간", async () => {
    const orderId = "ttl-job-1";
    const payload: JobPayload = {
      orderId,
      productId: "lifetime",
      input: sampleInput(),
      previewText: "preview",
      email: "a@b.c",
    };
    await saveJob(payload);
    const ttl = await getJobTtl(orderId);
    assert.ok(ttl > JOB_TTL_SECONDS - 5 && ttl <= JOB_TTL_SECONDS, `ttl=${ttl}`);
    const loaded = await getJob(orderId);
    assert.equal(loaded?.orderId, orderId);
  });

  it("발송 후 report TTL ≈ 1시간, job 삭제", async () => {
    const orderId = "ttl-sent-1";
    const order: OrderRecord = {
      orderId,
      productId: "lifetime",
      amount: 0,
      email: "a@b.c",
      status: "paid",
      viewToken: createViewToken(),
      yearRoles: { review: 2026, main: 2027 },
      createdAt: new Date().toISOString(),
    };
    await saveOrder(order);
    await saveJob({
      orderId,
      productId: "lifetime",
      input: sampleInput(),
      previewText: "p",
      email: "a@b.c",
    });
    await initReport(orderId);
    const chart = computeChart(sampleInput());
    const now = new Date().toISOString();
    await setReportCore(
      orderId,
      {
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
      chart,
      {
        publishedAt: now,
        startedAt: now,
        completedAt: now,
        durationMs: 100,
        inputTokens: null,
        outputTokens: null,
        stopReason: "end_turn",
      },
    );
    for (const job of SECTION_JOBS) {
      await setReportSection(
        orderId,
        sectionStorageKey(job),
        secResult(job.jobId, sectionStorageKey(job)),
        SECTION_JOB_COUNT,
        ALL_KEYS,
      );
    }
    await markSent(orderId, ALL_KEYS);
    assert.equal(await getJob(orderId), null);
    const reportTtl = await getReportTtl(orderId);
    assert.ok(
      reportTtl > REPORT_SENT_TTL_SECONDS - 5 && reportTtl <= REPORT_SENT_TTL_SECONDS,
      `reportTtl=${reportTtl}`,
    );
    const report = await getReport(orderId, ALL_KEYS);
    assert.equal(report?.status, "sent");
  });

  it("개발 환경(development) 발송 후 report TTL ≈ 24시간, job 72시간 유지", async () => {
    const prevEnv = process.env.NODE_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = "development";
    try {
      const orderId = "ttl-sent-dev-1";
      await saveOrder({
        orderId,
        productId: "lifetime",
        amount: 0,
        email: "dev@localhost",
        status: "paid",
        viewToken: createViewToken(),
        yearRoles: { review: 2026, main: 2027 },
        createdAt: new Date().toISOString(),
      });
      await saveJob({
        orderId,
        productId: "lifetime",
        input: sampleInput(),
        previewText: "p",
        email: "dev@localhost",
      });
      await initReport(orderId);
      await markSent(orderId, ALL_KEYS);
      // 개발 환경에서는 job 입력이 삭제되지 않고 72시간 유지
      assert.ok((await getJob(orderId)) !== null);
      const jobTtl = await getJobTtl(orderId);
      assert.ok(jobTtl > JOB_TTL_SECONDS - 5 && jobTtl <= JOB_TTL_SECONDS, `jobTtl=${jobTtl}`);
      // report TTL은 24시간
      const reportTtl = await getReportTtl(orderId);
      assert.ok(
        reportTtl > DEV_REPORT_SENT_TTL_SECONDS - 5 && reportTtl <= DEV_REPORT_SENT_TTL_SECONDS,
        `reportTtl=${reportTtl}`,
      );
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
    }
  });

  it("병렬 setReportSection이 장을 덮어쓰지 않는다", async () => {
    const orderId = "race-1";
    await initReport(orderId);
    await Promise.all(
      SECTION_JOBS.map((job) =>
        setReportSection(
          orderId,
          sectionStorageKey(job),
          secResult(job.jobId, sectionStorageKey(job)),
          SECTION_JOB_COUNT,
          ALL_KEYS,
        ),
      ),
    );
    const report = await getReport(orderId, ALL_KEYS);
    assert.equal(report?.completedJobs, SECTION_JOB_COUNT);
    assert.equal(Object.keys(report?.sections ?? {}).length, SECTION_JOB_COUNT);
  });

  it("DEV_FAIL_INJECT=1 + failOnceJobId면 첫 호출 실패·두 번째 성공", async () => {
    const prev = process.env.DEV_FAIL_INJECT;
    process.env.DEV_FAIL_INJECT = "1";
    try {
      const orderId = "retry-1";
      const chart = computeChart(sampleInput());
      const ilju = getIljuProfile(chart.ilju);
      const preview = buildPreview(chart, ilju);
      const now = new Date().toISOString();

      await saveOrder({
        orderId,
        productId: "lifetime",
        amount: 0,
        email: "a@b.c",
        status: "paid",
        viewToken: createViewToken(),
        yearRoles: chart.yearRoles,
        createdAt: new Date().toISOString(),
      });
      await saveJob({
        orderId,
        productId: "lifetime",
        input: sampleInput(),
        previewText: preview.previewText,
        email: "a@b.c",
        failOnceJobId: "money",
      });
      await initReport(orderId);
      await setReportCore(orderId, await mockCoreInsight(chart), chart, {
        publishedAt: now,
        startedAt: now,
        completedAt: now,
        durationMs: 50,
        inputTokens: null,
        outputTokens: null,
        stopReason: "end_turn",
      });

      await assert.rejects(() => handleSection(orderId, "money", now), /intentional_fail_once/);
      const second = await handleSection(orderId, "money", now);
      assert.equal(second.ok, true);
      const report = await getReport(orderId, ALL_KEYS);
      assert.ok(report?.sections.money);
      assert.equal(typeof report?.sections.money.rawBody, "string");
      assert.ok((report?.sections.money.rawBody ?? "").length > 0);
    } finally {
      if (prev === undefined) delete process.env.DEV_FAIL_INJECT;
      else process.env.DEV_FAIL_INJECT = prev;
    }
  });
});
