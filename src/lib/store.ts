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
  completedAt: string;
  jobId: string;
};

export type ReportRecord = {
  orderId: string;
  status: "pending" | "core_done" | "sections_done" | "sent" | "failed";
  core: CoreInsight | null;
  coreDurationMs: number | null;
  /** 저장 키 → 장 결과 (threeYears_a/b, intro_letter 등) */
  sections: Record<string, SectionResult>;
  /** 완료된 section 작업 수 (최대 SECTION_JOB_COUNT) */
  completedJobs: number;
  chart: ChartFacts | null;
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

export async function saveReport(report: ReportRecord, ttlSeconds = JOB_TTL_SECONDS): Promise<void> {
  const redis = getRedis();
  await redis.set(`${REPORT_PREFIX}${report.orderId}`, report, { ex: ttlSeconds });
}

export async function getReport(orderId: string): Promise<ReportRecord | null> {
  const redis = getRedis();
  return redis.get<ReportRecord>(`${REPORT_PREFIX}${orderId}`);
}

export async function getReportTtl(orderId: string): Promise<number> {
  const redis = getRedis();
  return redis.ttl(`${REPORT_PREFIX}${orderId}`);
}

export async function initReport(orderId: string): Promise<ReportRecord> {
  const existing = await getReport(orderId);
  if (existing) return existing;
  const now = new Date().toISOString();
  const report: ReportRecord = {
    orderId,
    status: "pending",
    core: null,
    coreDurationMs: null,
    sections: {},
    completedJobs: 0,
    chart: null,
    createdAt: now,
    updatedAt: now,
  };
  await saveReport(report);
  return report;
}

export async function setReportCore(
  orderId: string,
  core: CoreInsight,
  chart: ChartFacts,
  durationMs: number,
): Promise<ReportRecord> {
  const report = (await getReport(orderId)) ?? (await initReport(orderId));
  if (report.core) return report;
  const next: ReportRecord = {
    ...report,
    status: "core_done",
    core,
    coreDurationMs: durationMs,
    chart,
    updatedAt: new Date().toISOString(),
  };
  await saveReport(next);
  return next;
}

export async function setReportSection(
  orderId: string,
  storageKey: string,
  result: SectionResult,
  totalJobs: number,
): Promise<ReportRecord> {
  const report = (await getReport(orderId)) ?? (await initReport(orderId));
  if (report.sections[storageKey]) return report;

  const sections = { ...report.sections, [storageKey]: result };
  const completedJobs = Object.keys(sections).length;
  const next: ReportRecord = {
    ...report,
    sections,
    completedJobs,
    status: completedJobs >= totalJobs ? "sections_done" : report.status,
    updatedAt: new Date().toISOString(),
  };
  await saveReport(next);
  return next;
}

/** 발송 후: job 삭제, report TTL을 1시간으로 축소, status=sent */
export async function markSent(orderId: string): Promise<void> {
  await deleteJob(orderId);
  const report = await getReport(orderId);
  if (report) {
    const next: ReportRecord = {
      ...report,
      status: "sent",
      updatedAt: new Date().toISOString(),
    };
    await saveReport(next, REPORT_SENT_TTL_SECONDS);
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
