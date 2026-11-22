import { Client } from "@upstash/qstash";

export type JobStep = "core" | "section" | "send" | "failed";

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

export type CoreJobBody = { orderId: string };
export type SectionJobBody = { orderId: string; jobId: string };
export type SendJobBody = { orderId: string };
export type FailedJobBody = { orderId: string; step: string; jobId?: string };

async function publish(step: JobStep, body: object): Promise<void> {
  const q = getQstash();
  const url = `${siteUrl()}/api/jobs/${step}`;
  await q.publishJSON({
    url,
    body,
    retries: 3,
    failureCallback: `${siteUrl()}/api/jobs/failed`,
  });
  console.log("qstash publish", step, "orderId" in body ? (body as { orderId: string }).orderId : "");
}

export async function enqueueCore(orderId: string): Promise<void> {
  await publish("core", { orderId } satisfies CoreJobBody);
}

export async function enqueueSection(orderId: string, jobId: string): Promise<void> {
  await publish("section", { orderId, jobId } satisfies SectionJobBody);
}

export async function enqueueAllSections(orderId: string, jobIds: string[]): Promise<void> {
  await Promise.all(jobIds.map((jobId) => enqueueSection(orderId, jobId)));
}

export async function enqueueSend(orderId: string): Promise<void> {
  await publish("send", { orderId } satisfies SendJobBody);
}
