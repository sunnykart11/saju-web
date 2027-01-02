import { Redis } from "@upstash/redis";
import { decryptPayload, encryptPayload } from "./crypto";
import type { ChartFacts, ComputeInput } from "./saju/compute";
import type { ReportContent, ReportCore } from "./report-v2/types";
import type { ErrorUsageCall } from "./report-v2/errors";
import type { DiscipleId } from "@/config/disciples";
import type { ReportYears } from "./years";

/** job 키·미발송 report 키 TTL (초) — 72시간 */
const JOB_TTL_SECONDS = 72 * 60 * 60;
/** 발송 후 report 키 TTL (초) — 운영 30일(메일 링크가 열려 있는 기간, 지나면 Redis가 자동 삭제) */
const REPORT_SENT_TTL_SECONDS = 30 * 24 * 60 * 60;
/** 개발 환경 발송 후 report 키 TTL (초) — 24시간 */
const DEV_REPORT_SENT_TTL_SECONDS = 24 * 60 * 60;

function reportSentTtlSeconds(nodeEnv = process.env.NODE_ENV): number {
  return nodeEnv === "development" ? DEV_REPORT_SENT_TTL_SECONDS : REPORT_SENT_TTL_SECONDS;
}

/** watchdog: 생성 후 이 시간이 지난 미완 주문만 재처리(생성 한 번이 5~7분 걸린다) */
export const WATCHDOG_AGE_MS = 15 * 60 * 1000;

/**
 * pending: 주문만 만들고 아직 결제 승인 전(24시간 뒤 자동 삭제)
 * held: MANUAL_APPROVAL=true라 발송을 멈춘 주문(운영자가 확인 뒤 scripts/release-held.ts로 발송)
 * refunded: 토스 결제 취소(환불)까지 끝난 주문
 * ready: 리포트가 완성돼 화면에 공개됐고 메일은 아직(이메일이 없거나 보내는 중). 메일을 보내면 sent(2026-12-24)
 * credited: 복주머니 주문에서 결제한 복주머니를 회원에게 넣어 준 상태(리포트를 만들지 않는다)
 * answered: 질문 하나를 산 주문에서 답을 들려준 상태(2027-01-02)
 */
export type OrderStatus = "pending" | "paid" | "generating" | "ready" | "sent" | "failed" | "held" | "refunded" | "credited" | "answered";

/** 고객 화면에 본문을 보여 줘도 되는 상태(완성·공개 또는 메일 발송 끝) */
export const isReleased = (status: OrderStatus | string | undefined): boolean => status === "ready" || status === "sent";

/** 미결제 주문 보관 시간(초) — 24시간 */
export const PENDING_ORDER_TTL_SECONDS = 24 * 60 * 60;

export type OrderRecord = {
  orderId: string;
  productId: string;
  amount: number;
  /** 결제 전에 이메일을 받던 시절(~2026-12-24)의 주문만 값이 있다. 지금은 ""이고 결제 뒤 받은 이메일은 order:{id}:email(getOrderEmail) */
  email: string;
  status: OrderStatus;
  viewToken: string;
  yearRoles: ReportYears;
  createdAt: string;
  sentAt?: string;
  /** 리포트를 화면에 공개한(ready) 시각 */
  releasedAt?: string;
  /** watchdog가 메일 발송을 다시 건 시각(이메일은 있는데 ready에 멈춘 주문, 한 번만) */
  mailRetryAt?: string;
  paymentKey?: string;
  /** 토스에 승인을 요청한 결제 키와 시각. 응답을 못 받아도 감시 작업이 이 키로 결제가 됐는지 찾는다. 승인·거절이 분명해지면 지운다 */
  confirming?: { key: string; at: string };
  /** 토스 승인 시각(리포트 연도·시제 기준 asOf) */
  approvedAt?: string;
  failReason?: string;
  /** 환불(결제 취소) 완료 시각과 사유 코드(고객 정보 없음) */
  refundedAt?: string;
  refundReason?: string;
  /** held 사유(고객 정보 없음) */
  heldReason?: string;
  /** held가 된 시각 / 12시간 재알림을 보낸 시각 / 환불 필요로 표시한 시각(생성 실패도 여기에 표시) */
  heldAt?: string;
  heldReminderAt?: string;
  refundNeededAt?: string;
  /** watchdog가 이 주문을 재발행한 시각 */
  watchdogAt?: string;
  /** 초대 링크 주문이면 그 코드(0원, 결제 없음). 후기에 '초대 주문' 표시를 남기는 데 쓴다 */
  invite?: string;
  /** 복주머니 주문이면 산 회원·개수·결제 뒤 돌아갈 화면(deal: 가입 뒤 24시간 할인가). 있으면 리포트를 만들지 않고 복주머니를 넣어 준다(pay/pouch-orders.ts) */
  pouch?: { userId: string; count: number; back: string; deal?: true };
  /** 가입하지 않은 손님이 질문 하나를 산 주문이면 대화 번호와 제자. 답은 손님 화면이 받아 간다(disciple/guest.ts, 2027-01-02). 질문과 생일은 적지 않는다 */
  ask?: { guest: string; who: DiscipleId };
  /** 복주머니 환불을 진행 중: 거둔 개수·돌려줄 금액·멱등 키. 중간에 끊겨도 이 값으로 이어서 한다 */
  refunding?: { n: number; amount: number; key: string; at: string; reason: string };
  /** 실제로 돌려준 금액(복주머니는 쓴 만큼 빼고 돌려준다) */
  refundAmount?: number;
  /** 토스 상점관리자에서 일부만 취소한 것을 운영자에게 알린 시각(한 번만 알린다) */
  partialAt?: string;
};

export type JobPayload = {
  orderId: string;
  productId: string;
  input: ComputeInput;
  email: string;
};

type UsageLedgerEntry = ErrorUsageCall & {
  jobId: string;
  at: string;
};

type ReportStatus = "pending" | "generating" | "done" | "failed" | "sent";

type ReportRecord = {
  orderId: string;
  status: ReportStatus;
  /** 주문을 만들 때 저장한다(작성 중 화면이 첫마디를 바로 보여 주는 데 쓴다) */
  chart: ChartFacts | null;
  core: ReportCore | null;
  /** AI가 돌려준 JSON 그대로 */
  content: ReportContent | null;
  /** 받는 중인 장 수(진행률) */
  progress: { done: number; total: number };
  generation: { startedAt: string | null; completedAt: string | null; durationMs: number | null; model: string | null };
  watchdogAttempted: boolean;
  /** 호출 원장(실패·재호출 포함). report:{id}:ledger 리스트에서 읽는다 */
  usageLedger: UsageLedgerEntry[];
  createdAt: string;
  updatedAt: string;
};

type ReportMeta = Omit<ReportRecord, "usageLedger">;

const ORDER_PREFIX = "order:";
const JOB_PREFIX = "job:";
const REPORT_PREFIX = "report:";

let redisSingleton: Redis | null = null;
let redisOnce: Redis | null = null;

function encryptionKey(): string {
  const key = process.env.PAYLOAD_ENCRYPTION_KEY;
  if (!key) throw new Error("PAYLOAD_ENCRYPTION_KEY missing");
  return key;
}

export const orderKey = (orderId: string) => `${ORDER_PREFIX}${orderId}`;
const reportKey = (orderId: string) => `${REPORT_PREFIX}${orderId}`;
/** 호출 원장: 메타와 분리한 리스트(RPUSH) */
const ledgerKey = (orderId: string) => `${REPORT_PREFIX}${orderId}:ledger`;

function redisConfig(): { url: string; token: string } {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("UPSTASH_REDIS_REST_URL/TOKEN missing");
  return { url, token };
}
export function getRedis(): Redis {
  return (redisSingleton ??= new Redis(redisConfig()));
}

/** 같은 명령이 두 번 들어가면 안 되는 곳(복주머니 잔액)에 쓴다. getRedis는 답을 못 받으면 같은 명령을 저절로 다시 보낸다 */
export function getRedisOnce(): Redis {
  return (redisOnce ??= new Redis({ ...redisConfig(), retry: { retries: 0 } }));
}

/** 테스트에서 Redis 싱글톤 교체 */
export function setRedisForTest(client: Redis | null) {
  redisSingleton = client;
  redisOnce = client;
}

/** 미결제(pending) 주문만 24시간 TTL을 건다. 그 밖의 상태로 저장하면 TTL이 없어진다(법정 보관) */
export async function saveOrder(order: OrderRecord): Promise<void> {
  if (order.status === "pending") await getRedis().set(orderKey(order.orderId), order, { ex: PENDING_ORDER_TTL_SECONDS });
  else await getRedis().set(orderKey(order.orderId), order);
}

export async function getOrder(orderId: string): Promise<OrderRecord | null> {
  return getRedis().get<OrderRecord>(orderKey(orderId));
}

export async function updateOrderStatus(
  orderId: string,
  patch: Partial<Pick<OrderRecord, "status" | "releasedAt" | "mailRetryAt" | "sentAt" | "failReason" | "heldReason" | "heldAt" | "heldReminderAt" | "refundNeededAt" | "watchdogAt" | "paymentKey" | "confirming" | "approvedAt" | "refundedAt" | "refundReason" | "refundAmount" | "partialAt" | "yearRoles">>,
): Promise<OrderRecord | null> {
  const order = await getOrder(orderId);
  if (!order) return null;
  const next = { ...order, ...patch };
  await saveOrder(next);
  return next;
}

/**
 * 결제 뒤 받은 이메일(결제 완료·리포트 화면). 주문 기록과 따로 둔다 — 생성 작업이 주문 기록을 고쳐 쓰는 순간에 이메일이 들어와도 덮어써지지 않게.
 * 보관은 주문 기록과 같다(TTL 없음, 결제 기록과 함께 법정 보존)
 */
const orderEmailKey = (orderId: string) => `${ORDER_PREFIX}${orderId}:email`;

export async function setOrderEmail(orderId: string, email: string): Promise<void> {
  await getRedis().set(orderEmailKey(orderId), { email, at: new Date().toISOString() });
}

/** 보낼 이메일: 결제 뒤 받은 것 → 없으면 예전 주문의 결제 전 이메일 → 없으면 "" */
export async function getOrderEmail(order: Pick<OrderRecord, "orderId" | "email">): Promise<string> {
  const v = await getRedis().get<{ email?: string }>(orderEmailKey(order.orderId));
  return v?.email || order.email || "";
}

/** order:* 키에서 orderId 목록 (watchdog용) */
export async function listOrderIds(): Promise<string[]> {
  const keys = (await getRedis().keys(`${ORDER_PREFIX}*`)) as string[];
  return keys.filter((k) => /^order:[^:]+$/.test(k)).map((k) => k.slice(ORDER_PREFIX.length));
}

/** 할 일이 남았을 수 있는 주문만(감시·보류 점검용). 끝난 주문이 많이 쌓여도 100개씩 한 번에 읽어 거른다 */
export async function listOpenOrderIds(): Promise<string[]> {
  const ids = await listOrderIds();
  const open: string[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const orders = await getRedis().mget<(OrderRecord | null)[]>(...chunk.map(orderKey));
    chunk.forEach((id, j) => {
      const o = orders[j];
      if (o && (["paid", "generating", "ready", "held"].includes(o.status) || o.refunding || o.confirming)) open.push(id);
    });
  }
  return open;
}

/** since(ms) 뒤에 결제돼 환불되지 않은 주문(토스에서 취소됐는지 점검용) */
export async function listPaidOrders(since: number): Promise<OrderRecord[]> {
  const ids = await listOrderIds();
  const paid: OrderRecord[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const orders = await getRedis().mget<(OrderRecord | null)[]>(...ids.slice(i, i + 100).map(orderKey));
    for (const o of orders) if (o?.paymentKey && !o.refunding && o.status !== "refunded" && Date.parse(o.approvedAt ?? o.createdAt) >= since) paid.push(o);
  }
  return paid;
}

export async function saveJob(payload: JobPayload, ttlSeconds = JOB_TTL_SECONDS): Promise<void> {
  const sealed = encryptPayload(JSON.stringify(payload), encryptionKey());
  await getRedis().set(`${JOB_PREFIX}${payload.orderId}`, sealed, { ex: ttlSeconds });
}

export async function getJob(orderId: string): Promise<JobPayload | null> {
  const sealed = await getRedis().get<string>(`${JOB_PREFIX}${orderId}`);
  if (!sealed) return null;
  return JSON.parse(decryptPayload(sealed, encryptionKey())) as JobPayload;
}

async function deleteJob(orderId: string): Promise<void> {
  await getRedis().del(`${JOB_PREFIX}${orderId}`);
}

async function saveMeta(meta: ReportMeta, ttlSeconds = JOB_TTL_SECONDS): Promise<void> {
  await getRedis().set(reportKey(meta.orderId), meta, { ex: ttlSeconds });
}

export async function getReport(orderId: string): Promise<ReportRecord | null> {
  const redis = getRedis();
  const meta = await redis.get<ReportMeta>(reportKey(orderId));
  if (!meta) return null;
  const usageLedger = ((await redis.lrange(ledgerKey(orderId), 0, -1)) ?? []) as UsageLedgerEntry[];
  return { ...meta, usageLedger };
}

export async function initReport(orderId: string, chart: ChartFacts | null = null): Promise<ReportRecord> {
  const existing = await getReport(orderId);
  if (existing) return existing;
  const now = new Date().toISOString();
  const meta: ReportMeta = {
    orderId,
    status: "pending",
    chart,
    core: null,
    content: null,
    progress: { done: 0, total: 0 },
    generation: { startedAt: null, completedAt: null, durationMs: null, model: null },
    watchdogAttempted: false,
    createdAt: now,
    updatedAt: now,
  };
  await saveMeta(meta);
  return { ...meta, usageLedger: [] };
}

/** 메타 일부를 고친다(원장은 건드리지 않는다) */
export async function patchReport(orderId: string, patch: Partial<ReportMeta>, ttlSeconds = JOB_TTL_SECONDS): Promise<ReportRecord | null> {
  const cur = await getReport(orderId);
  if (!cur) return null;
  const { usageLedger, ...meta } = cur;
  const next: ReportMeta = { ...meta, ...patch, updatedAt: new Date().toISOString() };
  await saveMeta(next, ttlSeconds);
  return { ...next, usageLedger };
}

/** API 호출 비용을 원장에 누적(실패·재호출 포함) */
export async function appendUsageLedger(orderId: string, jobId: string, calls: ErrorUsageCall[]): Promise<void> {
  if (calls.length === 0) return;
  const at = new Date().toISOString();
  const redis = getRedis();
  await redis.rpush(ledgerKey(orderId), ...calls.map((c) => ({ ...c, jobId, at })));
  await redis.expire(ledgerKey(orderId), JOB_TTL_SECONDS);
}

export async function markWatchdogAttempted(orderId: string): Promise<void> {
  await updateOrderStatus(orderId, { watchdogAt: new Date().toISOString() });
  await patchReport(orderId, { watchdogAttempted: true });
}

export async function markOrderFailed(orderId: string, failReason: string, opts: { refundNeeded?: boolean } = {}): Promise<void> {
  await updateOrderStatus(orderId, {
    status: "failed",
    failReason: failReason.slice(0, 500),
    ...(opts.refundNeeded ? { refundNeededAt: new Date().toISOString() } : {}),
  });
  await patchReport(orderId, { status: "failed" });
}

/** 완성·공개(ready): 메일과 상관없이 화면에서 본문이 열린다. report 보관은 발송 뒤와 같다(운영 30일, 개발 24시간). job은 메일을 보낼 때까지 남긴다(72시간) */
export async function markReleased(orderId: string): Promise<void> {
  const ttl = reportSentTtlSeconds();
  await patchReport(orderId, {}, ttl);
  await getRedis().expire(ledgerKey(orderId), ttl);
  await updateOrderStatus(orderId, { status: "ready", releasedAt: new Date().toISOString() });
}

/** 발송 후: 운영은 job 삭제·report TTL 30일, 개발은 job 72시간 유지·report TTL 24시간 */
export async function markSent(orderId: string): Promise<void> {
  if (process.env.NODE_ENV !== "development") await deleteJob(orderId);
  const ttl = reportSentTtlSeconds();
  await patchReport(orderId, { status: "sent" }, ttl);
  await getRedis().expire(ledgerKey(orderId), ttl);
  await updateOrderStatus(orderId, { status: "sent", sentAt: new Date().toISOString() });
}

export function createViewToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64url");
}
