import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderReportA4Html } from "../src/lib/report-a4/a4-html";
import { pdfAttachmentEnabled } from "../src/lib/mail/pdf";

const args = {
  docTitle: "혜안아씨의 2027 신년운세 · 평생사주 총운",
  name: "가명",
  chart: null,
  oneLine: "한 줄",
  toc: [
    { id: "intro", title: "혜안아씨의 첫마디" },
    { id: "money", title: "재물운" },
  ],
  sections: { intro: "## 첫마디\n안녕", money: "## 재물운\n돈 이야기" },
};

describe("A4 리포트 레이아웃", () => {
  it("@page A4·쪽 번호·표지·목차·장 구분이 들어 있다", () => {
    const html = renderReportA4Html(args);
    assert.match(html, /@page\{size:A4/);
    assert.match(html, /counter\(page\)/);
    assert.match(html, /a4-cover/);
    assert.match(html, /a4-toc/);
    assert.equal((html.match(/class="a4-ch"/g) ?? []).length, 2);
    assert.match(html, /CHAPTER 02/);
    assert.ok(!html.includes("fonts.googleapis.com"));
  });
  it("PDF용은 웹폰트 링크를 넣는다", () => {
    assert.match(renderReportA4Html(args, { webFonts: true }), /fonts\.googleapis\.com/);
  });
  it("테스트 환경에서는 브라우저를 띄우지 않는다(메일은 HTML 첨부 그대로)", () => {
    assert.equal(pdfAttachmentEnabled(), false);
  });
});
