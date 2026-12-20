import assert from "node:assert/strict";
import fs from "node:fs";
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

describe("2차 개정(무료 상담 국외 이전·변경 공지 방식, 공지 즉시 시행)", () => {
  it("2차는 12-21 0시부터, 1차(12-22)와 따로 켜진다", async () => {
    const { privacyRevision2InEffect, chatConsentRequired } = await import("../src/config/privacy-revision.ts");
    assert.equal(privacyRevision2InEffect(seoul("2026-12-20T23:59:59")), false);
    assert.equal(privacyRevision2InEffect(seoul("2026-12-21T00:00:00")), true);
    assert.equal(privacyRevisionInEffect(seoul("2026-12-21T12:00:00")), false, "1차는 아직");
    assert.equal(chatConsentRequired(seoul("2026-12-20T12:00:00")), true, "시행 전 무료 상담은 별도 동의");
    assert.equal(chatConsentRequired(seoul("2026-12-21T00:00:00")), false);
  });
  it("처리방침에서 '7일 전' 공지 약속을 없앤다(2차 시행 뒤 13조)", () => {
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8");
    const art13 = page.slice(page.indexOf("const art13New"), page.indexOf("export default function PrivacyPage"));
    assert.ok(!art13.includes("7일"));
    assert.ok(art13.includes("바뀌기 전과 후를 비교해 볼 수 있게"));
  });
  it("대화 화면 동의 문구에 법이 정한 알릴 사항이 다 있다(2차 시행 전용)", async () => {
    const { CHAT_CONSENT_ITEMS } = await import("../src/lib/chat/lines.ts");
    const all = CHAT_CONSENT_ITEMS.join(" ");
    for (const k of ["생년월일", "Anthropic, PBC", "미국", "보낼 때", "30일", "동의하지 않아도"]) assert.ok(all.includes(k), k);
  });
});
