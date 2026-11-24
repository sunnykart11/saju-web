import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createReportPoller,
  isReportTerminal,
  shouldScheduleNextPoll,
  type ReportPollStatus,
} from "../src/lib/report-poll.ts";

function status(partial: Partial<ReportPollStatus>): ReportPollStatus {
  return {
    status: "generating",
    reportStatus: "core_done",
    completedJobs: 0,
    totalJobs: 12,
    ...partial,
  };
}

describe("isReportTerminal", () => {
  it("sent·failed·모든 장 완료면 true", () => {
    assert.equal(isReportTerminal(status({ status: "sent" })), true);
    assert.equal(isReportTerminal(status({ reportStatus: "sent" })), true);
    assert.equal(isReportTerminal(status({ status: "failed" })), true);
    assert.equal(isReportTerminal(status({ reportStatus: "failed" })), true);
    assert.equal(
      isReportTerminal(
        status({ completedJobs: 12, totalJobs: 12, tocReadyCount: 14, tocTotal: 14 }),
      ),
      true,
    );
  });

  it("저장은 끝났어도 목차 본문이 비면 폴링 계속", () => {
    assert.equal(
      isReportTerminal(
        status({ completedJobs: 11, totalJobs: 11, tocReadyCount: 12, tocTotal: 14 }),
      ),
      false,
    );
  });

  it("진행 중이면 false", () => {
    assert.equal(isReportTerminal(status({ completedJobs: 10, totalJobs: 12 })), false);
  });
});

describe("shouldScheduleNextPoll", () => {
  it("cancelled면 false", () => {
    assert.equal(shouldScheduleNextPoll(true, status({ completedJobs: 0 })), false);
  });

  it("단말 상태면 false, 아니면 true", () => {
    assert.equal(shouldScheduleNextPoll(false, status({ status: "sent" })), false);
    assert.equal(shouldScheduleNextPoll(false, status({ completedJobs: 3 })), true);
    assert.equal(shouldScheduleNextPoll(false, null), true);
  });
});

describe("createReportPoller", () => {
  it("완료(sent) 후 추가 폴링 요청이 0건", async () => {
    let responses = 0;
    const poller = createReportPoller({
      pollMs: 20,
      fetchReport: async () => {
        responses += 1;
        if (responses === 1) {
          return status({ completedJobs: 5, totalJobs: 12 });
        }
        return status({ status: "sent", reportStatus: "sent", completedJobs: 12, totalJobs: 12 });
      },
      onUpdate: () => undefined,
    });

    poller.start();
    await wait(80);
    const afterTerminal = poller.getPollCount();
    await wait(80);
    assert.equal(poller.getPollCount(), afterTerminal, "완료 후 폴링 수가 늘면 안 됨");
    assert.equal(responses, afterTerminal);
    assert.ok(afterTerminal >= 2);
    poller.stop();
    const frozen = poller.getPollCount();
    await wait(60);
    assert.equal(poller.getPollCount(), frozen, "stop 이후에도 폴링이 없어야 함");
  });

  it("모든 장 도착만으로도 폴링 중단", async () => {
    let responses = 0;
    const poller = createReportPoller({
      pollMs: 15,
      fetchReport: async () => {
        responses += 1;
        return status({
          status: "generating",
          reportStatus: "sections_done",
          completedJobs: 12,
          totalJobs: 12,
          tocReadyCount: 14,
          tocTotal: 14,
        });
      },
      onUpdate: () => undefined,
    });
    poller.start();
    await wait(50);
    assert.equal(responses, 1);
    await wait(50);
    assert.equal(responses, 1);
    poller.stop();
  });

  it("completedJobs 가득해도 tocReady가 부족하면 폴링 계속", async () => {
    let responses = 0;
    const poller = createReportPoller({
      pollMs: 20,
      fetchReport: async () => {
        responses += 1;
        if (responses < 3) {
          return status({
            completedJobs: 11,
            totalJobs: 11,
            tocReadyCount: 12,
            tocTotal: 14,
          });
        }
        return status({
          completedJobs: 11,
          totalJobs: 11,
          tocReadyCount: 14,
          tocTotal: 14,
        });
      },
      onUpdate: () => undefined,
    });
    poller.start();
    await wait(100);
    assert.ok(responses >= 3, `expected continued polling, got ${responses}`);
    poller.stop();
  });

  it("failed면 폴링 중단", async () => {
    let responses = 0;
    const poller = createReportPoller({
      pollMs: 15,
      fetchReport: async () => {
        responses += 1;
        return status({ status: "failed", reportStatus: "failed" });
      },
      onUpdate: () => undefined,
    });
    poller.start();
    await wait(50);
    assert.equal(responses, 1);
    await wait(50);
    assert.equal(responses, 1);
    poller.stop();
  });

  it("stop() 호출 시 대기 중인 예약 폴링이 실행되지 않는다 (언마운트·페이지 이탈)", async () => {
    let responses = 0;
    const poller = createReportPoller({
      pollMs: 30,
      fetchReport: async () => {
        responses += 1;
        return status({ completedJobs: 1, totalJobs: 12 });
      },
      onUpdate: () => undefined,
    });
    poller.start();
    await wait(5);
    assert.equal(responses, 1);
    poller.stop();
    await wait(80);
    assert.equal(responses, 1, "stop 후 추가 fetch 없어야 함");
  });
});

function wait(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
