/* 합치기 점검(2026-12-05): 맛보기 문장은 입력에 없는 사건(자녀·출산·임신)을 전제하지 않는다 — 자녀 입력값 "있음"이 아니면 자녀 문구 금지, 55세 이상 출산 문구 금지 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CHAPTER_TEASERS } from "../src/config/chapter-teasers.ts";
import { CHAPTER_GUIDE } from "../src/config/chapter-guide.ts";

const CHILD_WORDS = /자녀|아이|아들|딸|출산|임신|손주/;

describe("맛보기·장 소개 문구의 전제", () => {
  it("모든 맛보기 문장에 자녀·출산·임신 전제가 없다(자녀 입력값이 있음이어도 화면 맛보기는 자녀를 말하지 않는다)", () => {
    for (const [ch, list] of Object.entries(CHAPTER_TEASERS)) for (const t of list) assert.ok(!CHILD_WORDS.test(t.text), `${ch}/${t.id}: ${t.text}`);
  });
  it("장 소개 문구에도 출산 전제가 없다", () => {
    const text = JSON.stringify(CHAPTER_GUIDE);
    assert.ok(!/출산|임신|아이 인연/.test(text));
  });
  it("지금 할 일 소제목을 약속하는 문구가 없다", () => {
    assert.ok(!/지금 할 일/.test(JSON.stringify(CHAPTER_TEASERS) + JSON.stringify(CHAPTER_GUIDE)));
  });
});
