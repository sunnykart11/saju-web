import { Client } from "@upstash/qstash";

type JobStep = "generate" | "send" | "failed";

/**
 * QStash 재시도 간격 (ms 식).
 * 기본값(e^(2.5n))은 1차 12초·2차 ~2.5분이라 MOCK/로컬이 분 단위로 늘어남.
 * pow(2,retried)*2000 → 2s, 4s, 8s — 첫 재시도 10초 이내, 운영에서도 안전한 짧은 백오프.
 * @see https://upstash.com/docs/qstash/features/retry
 */
const QSTASH_RETRY_DELAY = "pow(2, retried) * 2000";
/** 최대 2번 더 시도 (첫 시도 + 재시도 2 = 총 3회). 첫 재시도는 2초 후(10초 이내). */
const QSTASH_RETRIES = 2;

let clientSingleton: Client | null = null;

export function isQstashDev(): boolean {
  return process.env.QSTASH_DEV === "true" || process.env.QSTASH_DEV === "1";
}

function getQstash(): Client {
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

function siteUrl(): string {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000";
  return base.replace(/\/$/, "");
}

type GenerateJobBody = { orderId: string; publishedAt: string };
type SendJobBody = { orderId: string; publishedAt: string };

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
  console.log("qstash publish", step, orderId, "publishedAt", publishedAt);
  return publishedAt;
}

/** 리포트 생성 작업 하나(AI 1회 호출, 5~7분). 함수 제한 시간은 /api/jobs/[step]의 maxDuration */
export async function enqueueGenerate(orderId: string): Promise<string> {
  const publishedAt = new Date().toISOString();
  await publish("generate", { orderId, publishedAt } satisfies GenerateJobBody);
  return publishedAt;
}

export async function enqueueSend(orderId: string): Promise<void> {
  const publishedAt = new Date().toISOString();
  await publish("send", { orderId, publishedAt } satisfies SendJobBody);
}
