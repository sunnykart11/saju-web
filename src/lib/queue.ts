import { Client } from "@upstash/qstash";

export type JobStep = "core" | "section" | "regen" | "send" | "failed";

/**
 * QStash 재시도 간격 (ms 식).
 * 기본값(e^(2.5n))은 1차 12초·2차 ~2.5분이라 MOCK/로컬이 분 단위로 늘어남.
 * pow(2,retried)*2000 → 2s, 4s, 8s — 첫 재시도 10초 이내, 운영에서도 안전한 짧은 백오프.
 * @see https://upstash.com/docs/qstash/features/retry
 */
export const QSTASH_RETRY_DELAY = "pow(2, retried) * 2000";
/** 최대 2번 더 시도 (첫 시도 + 재시도 2 = 총 3회). 첫 재시도는 2초 후(10초 이내). */
export const QSTASH_RETRIES = 2;

let clientSingleton: Client | null = null;

export function isQstashDev(): boolean {
  return process.env.QSTASH_DEV === "true" || process.env.QSTASH_DEV === "1";
}

export function getQstash(): Client {
  if (clientSingleton) return clientSingleton;
  if (isQstashDev()) {
    clientSingleton = new Client({ token: process.env.QSTASH_TOKEN ?? "local", devMode: true });
  } else {
    const token = process.env.QSTASH_TOKEN;
    if (!token) throw new Error("QSTASH_TOKEN missing");
    clientSingleton = new Client({ token });
  }
  return clientSingleton;
}

export function setQstashForTest(client: Client | null) {
  clientSingleton = client;
}

export function siteUrl(): string {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000";
  return base.replace(/\/$/, "");
}

export type CoreJobBody = { orderId: string; publishedAt: string };
export type SectionJobBody = { orderId: string; jobId: string; publishedAt: string };
export type RegenJobBody = { orderId: string; jobId: string; publishedAt: string };
export type SendJobBody = { orderId: string; publishedAt: string };
export type FailedJobBody = { orderId: string; step: string; jobId?: string };

async function publish(step: JobStep, body: object): Promise<string> {
  const q = getQstash();
  const url = `${siteUrl()}/api/jobs/${step}`;
  const publishedAt =
    typeof (body as { publishedAt?: string }).publishedAt === "string"
      ? (body as { publishedAt: string }).publishedAt
      : new Date().toISOString();
  await q.publishJSON({
    url,
    body: { ...body, publishedAt },
    retries: QSTASH_RETRIES,
    retryDelay: QSTASH_RETRY_DELAY,
    failureCallback: `${siteUrl()}/api/jobs/failed`,
  });
  const orderId = "orderId" in body ? String((body as { orderId: string }).orderId) : "";
  const jobId = "jobId" in body ? String((body as { jobId?: string }).jobId ?? "") : "";
  console.log("qstash publish", step, orderId, jobId, "publishedAt", publishedAt);
  return publishedAt;
}

export async function enqueueCore(orderId: string): Promise<string> {
  const publishedAt = new Date().toISOString();
  await publish("core", { orderId, publishedAt } satisfies CoreJobBody);
  return publishedAt;
}

export async function enqueueSection(
  orderId: string,
  jobId: string,
  publishedAt: string,
): Promise<void> {
  await publish("section", { orderId, jobId, publishedAt } satisfies SectionJobBody);
}

/**
 * core 직후 section 12개를 같은 publishedAt으로 한 번에 발행.
 * jobIds 순서가 곧 발행·대기열 우선순위(긴 장 먼저 넣는 쪽을 호출자가 정렬).
 */
export async function enqueueAllSections(orderId: string, jobIds: string[]): Promise<string> {
  const publishedAt = new Date().toISOString();
  console.log(
    "qstash batch publish sections",
    orderId,
    "count",
    jobIds.length,
    "order",
    jobIds.join(","),
    "publishedAt",
    publishedAt,
  );
  // 순차 publish → QStash 대기열에 긴 장이 앞에 쌓임. 배달은 병렬.
  for (const jobId of jobIds) {
    await enqueueSection(orderId, jobId, publishedAt);
  }
  return publishedAt;
}

/** 감사 치명이 나온 장 하나만 다시 생성하는 별도 작업(함수 시간 제한을 따로 받는다) */
export async function enqueueRegen(orderId: string, jobId: string): Promise<void> {
  const publishedAt = new Date().toISOString();
  await publish("regen", { orderId, jobId, publishedAt } satisfies RegenJobBody);
}

export async function enqueueSend(orderId: string): Promise<void> {
  const publishedAt = new Date().toISOString();
  await publish("send", { orderId, publishedAt } satisfies SendJobBody);
}
