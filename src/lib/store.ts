import { Redis } from "@upstash/redis";
import { decryptPayload, encryptPayload } from "./crypto";
import type { ChartFacts, ComputeInput } from "./saju/compute";
import type { CoreInsight } from "./ai/types";
import type { ReportYears } from "./years";

/** job 키·미발송 report 키 TTL (초) — 72시간 */
export const JOB_TTL_SECONDS = 72 * 60 * 60;
/** 발송 후 report 키 TTL (초) — 1시간 */
export const REPORT_SENT_TTL_SECONDS = 60 * 60;

export type OrderStatus = "paid" | "generating" | "sent" | "failed";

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
  durationMs: number;
  jobId: string;
  /** QStash 발행 시각 */
  publishedAt: string;
  /** 핸들러 시작 시각 */
  startedAt: string;
  /** 핸들러 완료·저장 시각 */
  completedAt: string;
};

export type CoreTiming = {
  publishedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
};

export type ReportRecord = {
  orderId: string;
  status: "pending" | "core_done" | "sections_done" | "sent" | "failed";
  core: CoreInsight | null;
  coreTiming: CoreTiming;
  /** 저장 키 → 장 결과 (threeYears_a/b, intro_letter 등) — getReport가 sec 키에서 조립 */
  sections: Record<string, SectionResult>;
  /** 완료된 section 작업 수 (최대 SECTION_JOB_COUNT) */
  completedJobs: number;
  chart: ChartFacts | null;
  /** section 일괄 발행 시각 (batch) */
  sectionsPublishedAt: string | null;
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
  patch: Partial<Pick<OrderRecord, "status" | "sentAt" | "failReason">>,
): Promise<OrderRecord | null> {
  const order = await getOrder(orderId);
  if (!order) return null;
  const next = { ...order, ...patch };
  await saveOrder(next);
  return next;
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
  return { publishedAt: null, startedAt: null, completedAt: null, durationMs: null };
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
  await redis.set(reportMetaKey(meta.orderId), meta, { ex: ttlSeconds });
}

export async function getReport(
  orderId: string,
  sectionKeys: string[] = [],
): Promise<ReportRecord | null> {
  const redis = getRedis();
  const meta = await redis.get<ReportMeta>(reportMetaKey(orderId));
  if (!meta) return null;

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

  return {
    ...meta,
    coreTiming: meta.coreTiming ?? emptyCoreTiming(),
    sectionsPublishedAt: meta.sectionsPublishedAt ?? null,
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
    createdAt: now,
    updatedAt: now,
  };
  await saveReportMeta(meta);
  return { ...meta, sections: {}, completedJobs: 0 };
}

export async function setReportCore(
  orderId: string,
  core: CoreInsight,
  chart: ChartFacts,
  timing: CoreTiming,
): Promise<ReportRecord> {
  const report = (await getReport(orderId)) ?? (await initReport(orderId));
  if (report.core) return report;
  const meta: ReportMeta = {
    orderId: report.orderId,
    status: "core_done",
    core,
    coreTiming: timing,
    chart,
    sectionsPublishedAt: report.sectionsPublishedAt,
    createdAt: report.createdAt,
    updatedAt: new Date().toISOString(),
  };
  await saveReportMeta(meta);
  return { ...meta, sections: report.sections, completedJobs: report.completedJobs };
}

export async function markSectionsPublished(orderId: string, publishedAt: string): Promise<void> {
  const report = (await getReport(orderId)) ?? (await initReport(orderId));
  if (report.sectionsPublishedAt) return;
  const meta: ReportMeta = {
    orderId: report.orderId,
    status: report.status,
    core: report.core,
    coreTiming: report.coreTiming,
    chart: report.chart,
    sectionsPublishedAt: publishedAt,
    createdAt: report.createdAt,
    updatedAt: new Date().toISOString(),
  };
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

  if (inserted && completedJobs >= totalJobs) {
    const meta: ReportMeta = {
      orderId: report.orderId,
      status: "sections_done",
      core: report.core,
      coreTiming: report.coreTiming,
      chart: report.chart,
      sectionsPublishedAt: report.sectionsPublishedAt,
      createdAt: report.createdAt,
      updatedAt: new Date().toISOString(),
    };
    await saveReportMeta(meta);
    return {
      report: { ...meta, sections, completedJobs },
      inserted,
    };
  }

  return {
    report: { ...report, sections, completedJobs },
    inserted,
  };
}

/** 발송 후: job 삭제, report TTL을 1시간으로 축소, status=sent */
export async function markSent(orderId: string, knownSectionKeys: string[] = []): Promise<void> {
  await deleteJob(orderId);
  const redis = getRedis();
  const report = await getReport(orderId, knownSectionKeys);
  if (report) {
    const meta: ReportMeta = {
      orderId: report.orderId,
      status: "sent",
      core: report.core,
      coreTiming: report.coreTiming,
      chart: report.chart,
      sectionsPublishedAt: report.sectionsPublishedAt,
      createdAt: report.createdAt,
      updatedAt: new Date().toISOString(),
    };
    await saveReportMeta(meta, REPORT_SENT_TTL_SECONDS);
    for (const key of Object.keys(report.sections)) {
      await redis.expire(reportSecKey(orderId, key), REPORT_SENT_TTL_SECONDS);
    }
    await redis.expire(reportDoneKey(orderId), REPORT_SENT_TTL_SECONDS);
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
