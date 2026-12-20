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

describe("2차 개정(결제 전 무료 상담 국외 이전)", () => {
  it("단계: 12-22 전 0, 12-22부터 1, 12-28부터 2(한국 시간)", async () => {
    const { privacyStage } = await import("../src/config/privacy-revision.ts");
    assert.equal(privacyStage(seoul("2026-12-21T23:59:59")), 0);
    assert.equal(privacyStage(seoul("2026-12-22T00:00:00")), 1);
    assert.equal(privacyStage(seoul("2026-12-27T23:59:59")), 1);
    assert.equal(privacyStage(seoul("2026-12-28T00:00:00")), 2);
  });
  it("공지(늦어도 2026-12-21 배포)부터 시행까지 7일 이상", async () => {
    const { PRIVACY_REVISION_2 } = await import("../src/config/privacy-revision.ts");
    const days = (new Date(PRIVACY_REVISION_2.effectiveAt).getTime() - seoul("2026-12-21T00:00:00").getTime()) / 86_400_000;
    assert.ok(days >= 7, `공지 기간 ${days}일`);
  });
  it("대화 화면 동의 문구에 법이 정한 알릴 사항(항목·받는 곳과 국가·시기와 방법·보관·거부)이 다 있다", async () => {
    const { CHAT_CONSENT_ITEMS } = await import("../src/lib/chat/lines.ts");
    const all = CHAT_CONSENT_ITEMS.join(" ");
    for (const k of ["생년월일", "Anthropic, PBC", "미국", "보낼 때", "30일", "동의하지 않아도"]) assert.ok(all.includes(k), k);
    assert.ok(all.includes("이름·이메일은 보내지 않아요"));
  });
});
