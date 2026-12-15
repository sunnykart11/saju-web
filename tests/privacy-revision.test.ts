import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PRIVACY_REVISION, privacyRevisionInEffect } from "../src/config/privacy-revision.ts";
import { BUSINESS } from "../src/config/business.ts";

const seoul = (isoLocal: string) => new Date(`${isoLocal}+09:00`);

describe("privacyRevisionInEffect", () => {
  it("시행 전날 밤(한국 시간 23:59:59)까지는 이전 처리방침", () => {
    assert.equal(privacyRevisionInEffect(seoul("2026-12-21T23:59:59")), false);
  });
  it("시행일 0시(한국 시간)부터 새 처리방침", () => {
    assert.equal(privacyRevisionInEffect(seoul("2026-12-22T00:00:00")), true);
  });
  it("공지 기간이 7일 이상(이전 시행일 → 개정 시행일)", () => {
    const prev = BUSINESS.effectiveDate.match(/(\d+)년 (\d+)월 (\d+)일/);
    assert.ok(prev);
    const prevAt = seoul(`${prev[1]}-${prev[2].padStart(2, "0")}-${prev[3].padStart(2, "0")}T00:00:00`);
    const days = (new Date(PRIVACY_REVISION.effectiveAt).getTime() - prevAt.getTime()) / 86_400_000;
    assert.ok(days >= 7, `공지 기간 ${days}일`);
  });
});
