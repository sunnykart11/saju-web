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
  it("2차는 12-20 0시부터, 1차(12-22)와 따로 켜진다", async () => {
    const { privacyRevision2InEffect } = await import("../src/config/privacy-revision.ts");
    assert.equal(privacyRevision2InEffect(seoul("2026-12-19T23:59:59")), false);
    assert.equal(privacyRevision2InEffect(seoul("2026-12-20T00:00:00")), true);
    assert.equal(privacyRevisionInEffect(seoul("2026-12-21T12:00:00")), false, "1차는 아직");
  });
  it("처리방침에서 '7일 전' 공지 약속을 없앤다(2차 시행 뒤 13조)", () => {
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8");
    const art13 = page.slice(page.indexOf("const art13New"), page.indexOf("export default function PrivacyPage"));
    assert.ok(!art13.includes("7일"));
    assert.ok(art13.includes("바뀌기 전과 후를 비교해 볼 수 있게"));
  });
  it("무료 상담 화면에는 동의 칸이 없고, 국외 전송 안내는 하단 맨 아래 옅은 글씨", () => {
    const chat = fs.readFileSync("src/components/FreeChat.tsx", "utf8");
    assert.ok(!/type="checkbox"/.test(chat));
    assert.ok(!chat.includes("chat-transfer-note"));
    const footer = fs.readFileSync("src/components/SiteFooter.tsx", "utf8");
    assert.ok(footer.indexOf('data-testid="chat-transfer-note"') > footer.indexOf("</address>"), "하단 맨 아래(사업자 정보 뒤)");
    assert.match(footer, /text-white\/30" data-testid="chat-transfer-note"/);
    assert.ok(footer.includes("Anthropic(미국)"));
  });
});

describe("4차 개정(Meta 장바구니 담기·무료 상담 대화 저장, 공지 즉시 시행)", () => {
  it("제1·5·9조 Meta 항목에 '전체 풀이 선택(장바구니 담기)', 제9조에 대화 내용 브라우저 저장(7일)", async () => {
    const { PRIVACY_REVISION_4 } = await import("../src/config/privacy-revision.ts");
    assert.equal(PRIVACY_REVISION_4.effectiveAt, "2026-12-25T00:00:00+09:00");
    const fs = await import("node:fs");
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8");
    assert.match(page, /전체 풀이 선택\(장바구니 담기\)/);
    assert.ok(page.includes("ART9_R4_LINE"), "제9조에 대화 저장 줄");
    assert.match(page, /대화 내용\(질문과 답\)[\s\S]{0,200}7일 동안 보관/);
    assert.match(page, /CHANGE_LIST_4/);
  });
});
