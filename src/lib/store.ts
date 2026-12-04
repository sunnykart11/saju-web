import { Redis } from "@upstash/redis";
import { decryptPayload, encryptPayload } from "./crypto";
import type { ChartFacts, ComputeInput } from "./saju/compute";
import type { CoreInsight } from "./ai/types";
import type { ReportYears } from "./years";

/** job 키·미발송 report 키 TTL (초) — 72시간 */
export const JOB_TTL_SECONDS = 72 * 60 * 60;
/** 발송 후 report 키 TTL (초) — 운영 30일(메일 링크가 열려 있는 기간, 지나면 Redis가 자동 삭제) */
export const REPORT_SENT_TTL_SECONDS = 30 * 24 * 60 * 60;
/** 개발 환경 발송 후 report 키 TTL (초) — 24시간 */
export const DEV_REPORT_SENT_TTL_SECONDS = 24 * 60 * 60;

export function reportSentTtlSeconds(nodeEnv = process.env.NODE_ENV): number {
  return nodeEnv === "development" ? DEV_REPORT_SENT_TTL_SECONDS : REPORT_SENT_TTL_SECONDS;
}

/** watchdog: 생성 후 이 시간이 지난 미완 주문만 재처리 */
export const WATCHDOG_AGE_MS = 10 * 60 * 1000;

/** held: 마지막 관문에서 치명이 남았거나 MANUAL_APPROVAL=true라 발송을 멈춘 주문(운영자가 확인 뒤 scripts/release-held.ts로 발송) */
export type OrderStatus = "paid" | "generating" | "sent" | "failed" | "held";

export type OrderRecord = {
  orderId: string;
  productId: string;
  amount: number;
  email: string;
  status: OrderStatus;
  viewToken: string;
  yearRoles: ReportYears;
  createdAt: string;
  sentAt?: string;
  paymentKey?: string;
  failReason?: string;
  /** held 사유(항목 코드·장·건수만. 고객 정보 없음) */
  heldReason?: string;
  /** held가 된 시각 / 12시간 재알림을 보낸 시각 / 환불 필요로 표시한 시각(새 Redis 키 없이 주문 기록에 둔다) */
  heldAt?: string;
  heldReminderAt?: string;
  refundNeededAt?: string;
  /** watchdog가 이 주문을 재발행한 시각 */
  watchdogAt?: string;
};

export type JobPayload = {
  orderId: string;
  productId: string;
  input: ComputeInput;
  previewText: string;
  email: string;
  /** 개발용: 특정 section jobId를 첫 시도에서만 실패 */
  failOnceJobId?: string;
};

export type SectionResult = {
  markdown: string;
  /** 개발용: 교정(style-rewrite) 전 원문 */
  rawBody?: string;
  durationMs: number;
  jobId: string;
  /** QStash 발행 시각 */
  publishedAt: string;
  /** 핸들러 시작 시각 */
  startedAt: string;
  /** 핸들러 완료·저장 시각 */
  completedAt: string;
  inputTokens: number | null;
  outputTokens: number | null;
  stopReason: string | null;
  /** 개발용 문장 규칙 경고 (교정 후 남은 것) */
  styleIssues: { kind: string; match: string; line: number }[];
  /** Haiku 문장 교정 전후 */
  styleRewrites: { before: string; after: string }[];
  /** 저장 본문 글자 수(후처리 후, 공백·마크다운 포함) */
  charCount: number;
  /** 모델 text 블록 합 글자 수(후처리 전) */
  rawCharCount: number;
  /** content 블록 type별 개수 (thinking/text 등) */
  contentBlockCounts: Record<string, number>;
  /** 이 장 핸들러 시도 횟수(QStash 재시도 포함) */
  attempts: number;
  /** max_tokens 이어쓰기 1회를 했는지 */
  continued: boolean;
  /** 감사 치명 → 그 장만 1회 재생성(pending: 새 본문을 기다리는 중이라 고객에게 아직 보이지 않는다) */
  regen?: SectionRegen;
};

export type RegenTrigger = { code: string; section: string; line: number; snippet: string; note?: string };
export type SectionRegen = {
  state: "pending" | "done" | "gaveup";
  /** 첫 본문에서 나온 재생성 트리거 */
  triggers: RegenTrigger[];
  /** 재생성 뒤에도 남은 트리거(안전망 적용 후 운영자 알림 대상) */
  remaining?: RegenTrigger[];
  requestedAt: string;
  finishedAt?: string;
  safetyNet?: boolean;
  /** 재생성 뒤에도 같은 오류 코드가 그대로 남았다(성공으로 보지 않고, AI 재시도를 멈춰 마지막 관문으로 넘긴다) */
  repeated?: boolean;
};

/** 주문당 재생성 장 수 상한 */
export const REGEN_MAX_PER_ORDER = 4;

export type UsageLedgerEntry = {
  jobId: string;
  attempt: number;
  phase: "primary" | "continue" | "repair" | "rewrite" | "regen";
  /** 비용 집계. 없으면 jobId/phase로 추론 */
  model?: "claude-haiku-5-5" | "claude-sonnet-5-5";
  inputTokens: number | null;
  outputTokens: number | null;
  /** 캐시에 새로 쓴 입력 토큰 (cache_creation_input_tokens) */
  cacheCreationInputTokens?: number | null;
  /** 캐시에서 읽은 입력 토큰 (cache_read_input_tokens) */
  cacheReadInputTokens?: number | null;
  stopReason: string | null;
  at: string;
  /** 읽을 때 붙는 표시: 리스트 키(report:{id}:ledger)에서 온 항목. 메타에는 저장하지 않는다 */
  viaList?: boolean;
};

export type SectionProgress = {
  jobId: string;
  attempts: number;
  status: "running" | "retrying" | "done" | "failed";
  lastReason: string | null;
  startedAt: string | null;
  updatedAt: string;
};

export type CoreTiming = {
  publishedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  stopReason: string | null;
};

export type ReportRecord = {
  orderId: string;
  status: "pending" | "core_done" | "sections_done" | "sent" | "failed";
  core: CoreInsight | null;
  coreTiming: CoreTiming;
  /** 저장 키 → 장 결과 (threeYears, intro_letter 등) — getReport가 sec 키에서 조립 */
  sections: Record<string, SectionResult>;
  /** 완료된 section 작업 수 (최대 SECTION_JOB_COUNT) */
  completedJobs: number;
  chart: ChartFacts | null;
  /** section 일괄 발행 시각 (batch) */
  sectionsPublishedAt: string | null;
  /** QStash 재시도 소진 후 watchdog 대기 중인 jobId */
  exhaustedJobIds: string[];
  /** watchdog가 한 번이라도 재발행했는지 */
  watchdogAttempted: boolean;
  /** 실패·잘림·이어쓰기 포함 모든 API 호출 */
  usageLedger: UsageLedgerEntry[];
  /** 장별 진행(재시도 UI) */
  sectionProgress: Record<string, SectionProgress>;
  createdAt: string;
  updatedAt: string;
};

const ORDER_PREFIX = "order:";
const JOB_PREFIX = "job:";
const REPORT_PREFIX = "report:";

let redisSingleton: Redis | null = null;

function encryptionKey(): string {
  const key = process.env.PAYLOAD_ENCRYPTION_KEY;
  if (!key) throw new Error("PAYLOAD_ENCRYPTION_KEY missing");
  return key;
}

function reportMetaKey(orderId: string) {
  return `${REPORT_PREFIX}${orderId}`;
}

function reportSecKey(orderId: string, storageKey: string) {
  return `${REPORT_PREFIX}${orderId}:sec:${storageKey}`;
}

function reportDoneKey(orderId: string) {
  return `${REPORT_PREFIX}${orderId}:done`;
}

/** 호출 원장: 병렬 장이 동시에 끝나도 덮어쓰지 않게 메타와 분리한 리스트(RPUSH) */
function reportLedgerKey(orderId: string) {
  return `${REPORT_PREFIX}${orderId}:ledger`;
}

/** 후처리 전 각 장 원문(dev 전용 해시, 필드=jobId). 리포트와 같은 TTL */
function reportRawKey(orderId: string) {
  return `${REPORT_PREFIX}${orderId}:raw`;
}

export async function saveRawBody(orderId: string, jobId: string, original: string): Promise<void> {
  const redis = getRedis();
  await redis.hset(reportRawKey(orderId), { [jobId]: original });
  await redis.expire(reportRawKey(orderId), JOB_TTL_SECONDS);
}

export async function getRawBodies(orderId: string): Promise<Record<string, string>> {
  const raw = await getRedis().hgetall<Record<string, string>>(reportRawKey(orderId));
  return raw ?? {};
}

export function getRedis(): Redis {
  if (redisSingleton) return redisSingleton;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("UPSTASH_REDIS_REST_URL/TOKEN missing");
  redisSingleton = new Redis({ url, token });
  return redisSingleton;
}

/** 테스트에서 Redis 싱글톤 교체 */
export function setRedisForTest(client: Redis | null) {
  redisSingleton = client;
}

export async function saveOrder(order: OrderRecord): Promise<void> {
  const redis = getRedis();
  await redis.set(`${ORDER_PREFIX}${order.orderId}`, order);
}

export async function getOrder(orderId: string): Promise<OrderRecord | null> {
  const redis = getRedis();
  return redis.get<OrderRecord>(`${ORDER_PREFIX}${orderId}`);
}

export async function updateOrderStatus(
  orderId: string,
  patch: Partial<Pick<OrderRecord, "status" | "sentAt" | "failReason" | "heldReason" | "heldAt" | "heldReminderAt" | "refundNeededAt" | "watchdogAt">>,
): Promise<OrderRecord | null> {
  const order = await getOrder(orderId);
  if (!order) return null;
  const next = { ...order, ...patch };
  await saveOrder(next);
  return next;
}

/** order:* 키에서 orderId 목록 (watchdog용). 새 키 prefix 없음. */
export async function listOrderIds(): Promise<string[]> {
  const redis = getRedis();
  const keys = (await redis.keys(`${ORDER_PREFIX}*`)) as string[];
  return keys
    .filter((k) => /^order:[^:]+$/.test(k))
    .map((k) => k.slice(ORDER_PREFIX.length));
}

export async function saveJob(payload: JobPayload, ttlSeconds = JOB_TTL_SECONDS): Promise<void> {
  const redis = getRedis();
  const sealed = encryptPayload(JSON.stringify(payload), encryptionKey());
  await redis.set(`${JOB_PREFIX}${payload.orderId}`, sealed, { ex: ttlSeconds });
}

export async function getJob(orderId: string): Promise<JobPayload | null> {
  const redis = getRedis();
  const sealed = await redis.get<string>(`${JOB_PREFIX}${orderId}`);
  if (!sealed) return null;
  const plain = decryptPayload(sealed, encryptionKey());
  return JSON.parse(plain) as JobPayload;
}

export async function deleteJob(orderId: string): Promise<void> {
  const redis = getRedis();
  await redis.del(`${JOB_PREFIX}${orderId}`);
}

export async function getJobTtl(orderId: string): Promise<number> {
  const redis = getRedis();
  return redis.ttl(`${JOB_PREFIX}${orderId}`);
}

type ReportMeta = Omit<ReportRecord, "sections" | "completedJobs">;

function emptyCoreTiming(): CoreTiming {
  return {
    publishedAt: null,
    startedAt: null,
    completedAt: null,
    durationMs: null,
    inputTokens: null,
    outputTokens: null,
    stopReason: null,
  };
}

function normalizeMeta(meta: ReportMeta): ReportMeta {
  const ct = meta.coreTiming ?? emptyCoreTiming();
  return {
    ...meta,
    coreTiming: {
      ...emptyCoreTiming(),
      ...ct,
      inputTokens: ct.inputTokens ?? null,
      outputTokens: ct.outputTokens ?? null,
      stopReason: ct.stopReason ?? null,
    },
    sectionsPublishedAt: meta.sectionsPublishedAt ?? null,
    exhaustedJobIds: meta.exhaustedJobIds ?? [],
    watchdogAttempted: meta.watchdogAttempted ?? false,
    usageLedger: meta.usageLedger ?? [],
    sectionProgress: meta.sectionProgress ?? {},
  };
}

async function loadSections(orderId: string, storageKeys: string[]): Promise<Record<string, SectionResult>> {
  const redis = getRedis();
  if (storageKeys.length === 0) return {};
  const keys = storageKeys.map((k) => reportSecKey(orderId, k));
  const values = await redis.mget<(SectionResult | null)[]>(...keys);
  const sections: Record<string, SectionResult> = {};
  storageKeys.forEach((k, i) => {
    const v = values[i];
    if (v) sections[k] = v;
  });
  return sections;
}

export async function saveReportMeta(meta: ReportMeta, ttlSeconds = JOB_TTL_SECONDS): Promise<void> {
  const redis = getRedis();
  await redis.set(reportMetaKey(meta.orderId), normalizeMeta(meta), { ex: ttlSeconds });
}

export async function getReport(
  orderId: string,
  sectionKeys: string[] = [],
): Promise<ReportRecord | null> {
  const redis = getRedis();
  const raw = await redis.get<ReportMeta>(reportMetaKey(orderId));
  if (!raw) return null;
  const meta = normalizeMeta(raw);

  const keys =
    sectionKeys.length > 0
      ? sectionKeys
      : // 호출자가 키 목록을 안 넘기면 done 카운트만으로 개수 확인 + 알려진 키는 폴링 쪽에서 넘김
        [];

  let sections: Record<string, SectionResult> = {};
  if (keys.length > 0) {
    sections = await loadSections(orderId, keys);
  }

  const doneRaw = await redis.get<number | string>(reportDoneKey(orderId));
  const completedJobs = Number(doneRaw ?? Object.keys(sections).length);

  const listed = ((await redis.lrange(reportLedgerKey(orderId), 0, -1)) ?? []) as UsageLedgerEntry[];
  const usageLedger = [
    ...(meta.usageLedger ?? []),
    ...listed.map((e) => ({ ...e, viaList: true })),
  ];

  return {
    ...meta,
    usageLedger,
    sections,
    completedJobs,
  };
}

export async function getReportTtl(orderId: string): Promise<number> {
  const redis = getRedis();
  return redis.ttl(reportMetaKey(orderId));
}

export async function initReport(orderId: string): Promise<ReportRecord> {
  const existing = await getReport(orderId);
  if (existing) return existing;
  const now = new Date().toISOString();
  const meta: ReportMeta = {
    orderId,
    status: "pending",
    core: null,
    coreTiming: emptyCoreTiming(),
    chart: null,
    sectionsPublishedAt: null,
    exhaustedJobIds: [],
    watchdogAttempted: false,
    usageLedger: [],
    sectionProgress: {},
    createdAt: now,
    updatedAt: now,
  };
  await saveReportMeta(meta);
  return { ...meta, sections: {}, completedJobs: 0 };
}

function metaFromReport(
  report: ReportRecord,
  patch: Partial<ReportMeta> = {},
): ReportMeta {
  return normalizeMeta({
    orderId: report.orderId,
    status: patch.status ?? report.status,
    core: patch.core !== undefined ? patch.core : report.core,
    coreTiming: patch.coreTiming ?? report.coreTiming,
    chart: patch.chart !== undefined ? patch.chart : report.chart,
    sectionsPublishedAt:
      patch.sectionsPublishedAt !== undefined
        ? patch.sectionsPublishedAt
        : report.sectionsPublishedAt,
    exhaustedJobIds: patch.exhaustedJobIds ?? report.exhaustedJobIds ?? [],
    watchdogAttempted: patch.watchdogAttempted ?? report.watchdogAttempted ?? false,
    usageLedger: (patch.usageLedger ?? report.usageLedger ?? []).filter((e) => !e.viaList),
    sectionProgress: patch.sectionProgress ?? report.sectionProgress ?? {},
    createdAt: report.createdAt,
    updatedAt: new Date().toISOString(),
  });
}

/** API 호출 비용을 ledger에 누적 (실패·잘림 포함). 리스트에 원자적으로 추가한다. */
export async function appendUsageLedger(
  orderId: string,
  jobId: string,
  attempt: number,
  calls: {
    phase: UsageLedgerEntry["phase"];
    model?: "claude-haiku-5-5" | "claude-sonnet-5-5";
    inputTokens: number | null;
    outputTokens: number | null;
    cacheCreationInputTokens?: number | null;
    cacheReadInputTokens?: number | null;
    stopReason: string | null;
  }[],
): Promise<void> {
  if (calls.length === 0) return;
  const redis = getRedis();
  const at = new Date().toISOString();
  const key = reportLedgerKey(orderId);
  const entries: UsageLedgerEntry[] = calls.map((c) => ({
    jobId,
    attempt,
    phase: c.phase,
    model: c.model,
    inputTokens: c.inputTokens,
    outputTokens: c.outputTokens,
    cacheCreationInputTokens: c.cacheCreationInputTokens ?? null,
    cacheReadInputTokens: c.cacheReadInputTokens ?? null,
    stopReason: c.stopReason,
    at,
  }));
  await redis.rpush(key, ...entries);
  await redis.expire(key, JOB_TTL_SECONDS);
}

/** 장 시작/재시도/실패 진행 상태 */
export async function markSectionProgress(
  orderId: string,
  jobId: string,
  patch: Partial<Pick<SectionProgress, "status" | "lastReason" | "startedAt">> & {
    bumpAttempt?: boolean;
  },
): Promise<SectionProgress> {
  const report = (await getReport(orderId)) ?? (await initReport(orderId));
  const prev = report.sectionProgress[jobId];
  const attempts = (prev?.attempts ?? 0) + (patch.bumpAttempt ? 1 : 0);
  let status: SectionProgress["status"] =
    patch.status ?? prev?.status ?? "running";
  if (patch.bumpAttempt && patch.status !== "done" && patch.status !== "failed") {
    status = attempts > 1 ? "retrying" : "running";
  }
  const next: SectionProgress = {
    jobId,
    attempts: Math.max(attempts, prev?.attempts ?? 0, patch.bumpAttempt ? 1 : 0),
    status,
    lastReason: patch.lastReason !== undefined ? patch.lastReason : (prev?.lastReason ?? null),
    startedAt: patch.startedAt !== undefined ? patch.startedAt : (prev?.startedAt ?? null),
    updatedAt: new Date().toISOString(),
  };
  const meta = metaFromReport(report, {
    sectionProgress: { ...report.sectionProgress, [jobId]: next },
  });
  await saveReportMeta(meta);
  return next;
}

export async function setReportCore(
  orderId: string,
  core: CoreInsight,
  chart: ChartFacts,
  timing: CoreTiming,
): Promise<ReportRecord> {
  const report = (await getReport(orderId)) ?? (await initReport(orderId));
  if (report.core) return report;
  const meta = metaFromReport(report, {
    status: "core_done",
    core,
    coreTiming: timing,
    chart,
  });
  await saveReportMeta(meta);
  return { ...meta, sections: report.sections, completedJobs: report.completedJobs };
}

export async function markSectionsPublished(orderId: string, publishedAt: string): Promise<void> {
  const report = (await getReport(orderId)) ?? (await initReport(orderId));
  if (report.sectionsPublishedAt) return;
  const meta = metaFromReport(report, { sectionsPublishedAt: publishedAt });
  await saveReportMeta(meta);
}

export async function recordExhaustedJob(orderId: string, jobId: string): Promise<void> {
  const report = (await getReport(orderId)) ?? (await initReport(orderId));
  if (report.exhaustedJobIds.includes(jobId)) return;
  const meta = metaFromReport(report, {
    exhaustedJobIds: [...report.exhaustedJobIds, jobId],
  });
  await saveReportMeta(meta);
}

export async function markWatchdogAttempted(orderId: string): Promise<void> {
  const now = new Date().toISOString();
  await updateOrderStatus(orderId, { watchdogAt: now });
  const report = await getReport(orderId);
  if (!report) return;
  const meta = metaFromReport(report, { watchdogAttempted: true });
  await saveReportMeta(meta);
}

export async function markOrderFailed(orderId: string, failReason: string): Promise<void> {
  await updateOrderStatus(orderId, {
    status: "failed",
    failReason: failReason.slice(0, 500),
  });
  const report = await getReport(orderId);
  if (!report) return;
  const meta = metaFromReport(report, { status: "failed" });
  await saveReportMeta(meta);
}

/**
 * 장 결과를 원자적으로 저장 (SET NX). 병렬 작업이 서로 덮어쓰지 않는다.
 * @returns { report, inserted } inserted=false면 이미 있던 장(멱등)
 */
export async function setReportSection(
  orderId: string,
  storageKey: string,
  result: SectionResult,
  totalJobs: number,
  knownSectionKeys: string[],
): Promise<{ report: ReportRecord; inserted: boolean }> {
  const redis = getRedis();
  const secKey = reportSecKey(orderId, storageKey);
  const placed = await redis.set(secKey, result, { nx: true, ex: JOB_TTL_SECONDS });
  const inserted = placed === "OK";

  let completedJobs: number;
  if (inserted) {
    completedJobs = await redis.incr(reportDoneKey(orderId));
    await redis.expire(reportDoneKey(orderId), JOB_TTL_SECONDS);
  } else {
    const doneRaw = await redis.get<number | string>(reportDoneKey(orderId));
    completedJobs = Number(doneRaw ?? 0);
  }

  const report = (await getReport(orderId, knownSectionKeys)) ?? (await initReport(orderId));
  const sections = { ...report.sections, [storageKey]: result };
  if (!inserted && !report.sections[storageKey]) {
    // NX 실패인데 get에 없으면 동시성 타이밍 — 다시 읽기
    const again = await redis.get<SectionResult>(secKey);
    if (again) sections[storageKey] = again;
  }

  // 성공한 장은 exhausted 목록에서 제거
  const exhaustedJobIds = report.exhaustedJobIds.filter((id) => id !== result.jobId);

  if (inserted && completedJobs >= totalJobs) {
    const meta = metaFromReport(report, {
      status: "sections_done",
      exhaustedJobIds,
    });
    await saveReportMeta(meta);
    return {
      report: { ...meta, sections, completedJobs },
      inserted,
    };
  }

  if (inserted && exhaustedJobIds.length !== report.exhaustedJobIds.length) {
    await saveReportMeta(metaFromReport(report, { exhaustedJobIds }));
  }

  return {
    report: { ...report, sections, completedJobs, exhaustedJobIds },
    inserted,
  };
}

/**
 * 개발용: 한 장만 지우고 다시 생성할 수 있게 한다.
 * sec 키 삭제 + done 카운터 감소. 메타 status는 sections_done이어도 core_done으로 되돌린다.
 */
/** 재생성 결과로 장 본문을 덮어쓴다(완료 카운터는 그대로) */
export async function replaceReportSection(orderId: string, storageKey: string, result: SectionResult): Promise<void> {
  await getRedis().set(reportSecKey(orderId, storageKey), result, { ex: JOB_TTL_SECONDS });
}

/** 주문당 재생성 횟수 예약(lock:regen:{orderId} INCR). 상한을 넘으면 false */
export async function reserveRegen(orderId: string, max = REGEN_MAX_PER_ORDER): Promise<boolean> {
  const redis = getRedis();
  const key = `lock:regen:${orderId}`;
  const n = await redis.incr(key);
  await redis.expire(key, JOB_TTL_SECONDS);
  return n <= max;
}

/** send 작업 중복 발행 방지(lock:send:{orderId} SET NX) */
export async function claimSendEnqueue(orderId: string): Promise<boolean> {
  const placed = await getRedis().set(`lock:send:${orderId}`, "1", { nx: true, ex: 60 * 60 });
  return placed === "OK";
}

/** 이 주문에서 재생성 중(pending)인 장의 jobId 목록 */
export function pendingRegenJobIds(report: Pick<ReportRecord, "sections">): string[] {
  return Object.values(report.sections)
    .filter((s) => s.regen?.state === "pending")
    .map((s) => s.jobId);
}

export async function clearReportSection(
  orderId: string,
  storageKey: string,
  jobId: string,
): Promise<boolean> {
  const redis = getRedis();
  const secKey = reportSecKey(orderId, storageKey);
  const existed = await redis.get<SectionResult>(secKey);
  if (!existed) return false;
  await redis.del(secKey);
  await redis.hdel(reportRawKey(orderId), jobId);
  const doneRaw = await redis.get<number | string>(reportDoneKey(orderId));
  const done = Math.max(0, Number(doneRaw ?? 1) - 1);
  await redis.set(reportDoneKey(orderId), done, { ex: JOB_TTL_SECONDS });

  const report = await getReport(orderId);
  if (report) {
    const progress = { ...report.sectionProgress };
    delete progress[jobId];
    const meta = metaFromReport(report, {
      status: report.core ? "core_done" : "pending",
      sectionProgress: progress,
    });
    await saveReportMeta(meta, JOB_TTL_SECONDS);
  }
  return true;
}

/** 발송 후: 운영은 job 삭제·report TTL 30일, 개발은 job 72시간 유지·report TTL 24시간 */
export async function markSent(orderId: string, knownSectionKeys: string[] = []): Promise<void> {
  const isDev = process.env.NODE_ENV === "development";
  if (!isDev) {
    await deleteJob(orderId);
  }
  const ttl = reportSentTtlSeconds();
  const redis = getRedis();
  const report = await getReport(orderId, knownSectionKeys);
  if (report) {
    const meta = metaFromReport(report, { status: "sent" });
    await saveReportMeta(meta, ttl);
    for (const key of Object.keys(report.sections)) {
      await redis.expire(reportSecKey(orderId, key), ttl);
    }
    await redis.expire(reportDoneKey(orderId), ttl);
    await redis.expire(reportLedgerKey(orderId), ttl);
    await redis.expire(reportRawKey(orderId), ttl);
  }
  await updateOrderStatus(orderId, {
    status: "sent",
    sentAt: new Date().toISOString(),
  });
}

export function createViewToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64url");
}
