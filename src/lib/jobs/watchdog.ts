import { getSectionJob, SECTION_JOB_COUNT, SECTION_JOBS, sectionStorageKey } from "../ai/sections";
import { enqueueCore, enqueueSection, enqueueSend } from "../queue";
import {
  getOrder,
  getReport,
  listOrderIds,
  markOrderFailed,
  markWatchdogAttempted,
  WATCHDOG_AGE_MS,
} from "../store";

const ALL_SECTION_KEYS = SECTION_JOBS.map((j) => sectionStorageKey(j));

export type WatchdogResult = {
  checked: number;
  requeued: number;
  failed: number;
  skipped: number;
};

/**
 * PRD 7-2: 10분마다 멈춘 주문의 남은 작업만 다시 발행.
 * 이미 watchdog를 탄 뒤에도 같은 장이 비어 있으면 failed.
 */
export async function runWatchdog(nowMs = Date.now()): Promise<WatchdogResult> {
  const result: WatchdogResult = { checked: 0, requeued: 0, failed: 0, skipped: 0 };
  const orderIds = await listOrderIds();

  for (const orderId of orderIds) {
    const order = await getOrder(orderId);
    if (!order) continue;
    if (order.status === "sent" || order.status === "failed") {
      result.skipped++;
      continue;
    }
    if (order.status !== "paid" && order.status !== "generating") {
      result.skipped++;
      continue;
    }

    const age = nowMs - Date.parse(order.createdAt);
    if (!Number.isFinite(age) || age < WATCHDOG_AGE_MS) {
      result.skipped++;
      continue;
    }

    result.checked++;
    const report = await getReport(orderId, ALL_SECTION_KEYS);

    if (!report || !report.core) {
      if (report?.watchdogAttempted) {
        const since = order.watchdogAt ? nowMs - Date.parse(order.watchdogAt) : age;
        if (since >= WATCHDOG_AGE_MS) {
          await markOrderFailed(orderId, "watchdog: core still missing");
          result.failed++;
        } else {
          result.skipped++;
        }
      } else {
        await enqueueCore(orderId);
        await markWatchdogAttempted(orderId);
        result.requeued++;
        console.log("watchdog requeue core", orderId);
      }
      continue;
    }

    const missing = SECTION_JOBS.filter((j) => !report.sections[sectionStorageKey(j)]);
    if (missing.length > 0) {
      if (report.watchdogAttempted) {
        const since = order.watchdogAt ? nowMs - Date.parse(order.watchdogAt) : age;
        if (since >= WATCHDOG_AGE_MS) {
          await markOrderFailed(
            orderId,
            `watchdog: sections still missing: ${missing.map((m) => m.jobId).join(",")}`,
          );
          result.failed++;
        } else {
          result.skipped++;
        }
      } else {
        const publishedAt = new Date().toISOString();
        await Promise.all(
          missing.map((j) => enqueueSection(orderId, j.jobId, publishedAt)),
        );
        await markWatchdogAttempted(orderId);
        result.requeued += missing.length;
        console.log(
          "watchdog requeue sections",
          orderId,
          missing.map((m) => m.jobId).join(","),
        );
      }
      continue;
    }

    // 11장 완료 · 미발송 → send 재발행 (이미 sent/failed는 위에서 제외)
    if (report.completedJobs >= SECTION_JOB_COUNT) {
      if (report.watchdogAttempted && order.failReason?.includes("send")) {
        const since = order.watchdogAt ? nowMs - Date.parse(order.watchdogAt) : age;
        if (since >= WATCHDOG_AGE_MS) {
          await markOrderFailed(orderId, "watchdog: send still pending");
          result.failed++;
        } else {
          result.skipped++;
        }
      } else {
        await enqueueSend(orderId);
        await markWatchdogAttempted(orderId);
        result.requeued++;
        console.log("watchdog requeue send", orderId);
      }
      continue;
    }

    result.skipped++;
  }

  return result;
}

/** 테스트·핸들러용: 알려진 section jobId인지 */
export function isKnownSectionJobId(jobId: string): boolean {
  return Boolean(getSectionJob(jobId));
}
