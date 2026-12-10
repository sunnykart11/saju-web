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
  it("본문에 나온 사주 용어만 마지막 '용어 풀이' 쪽에 모은다(첫마디·편지 제외)", () => {
    const html = renderReportA4Html({
      ...args,
      toc: [...args.toc, { id: "futureLetters", title: "편지" }],
      sections: { intro: "## 첫마디\n대운 이야기", money: "## 재물운\n편재와 용신 이야기", futureLetters: "## 편지\n신살" },
    });
    assert.match(html, /class="a4-gloss"/);
    const gloss = html.slice(html.indexOf('class="a4-gloss"'));
    assert.match(gloss, /<dt>편재/);
    assert.match(gloss, /<dt>용신/);
    assert.ok(!/<dt>대운/.test(gloss));
    assert.ok(!/<dt>신살/.test(gloss));
  });
  it("본문에 용어가 없어도 '자주 듣는 신살'(도화·역마·화개)은 늘 넣는다", () => {
    const html = renderReportA4Html(args);
    const gloss = html.slice(html.indexOf('class="a4-gloss"'));
    assert.match(gloss, /자주 듣는 신살/);
    for (const t of ["도화", "역마", "화개"]) assert.match(gloss, new RegExp(`<p class="name">${t} `));
    assert.ok(!gloss.includes("천을귀인"), "그 사람 원국에 없는 나머지 신살은 넣지 않는다");
    assert.ok(!gloss.includes("네 사주에 있어"));
    assert.ok(!gloss.includes("<dl>"), "본문 용어가 없으면 용어 목록은 없다");
  });
  it("원국에 있는 신살은 '네 사주에 있어' 표시, 본문 용어 목록에는 겹쳐 싣지 않는다", () => {
    const html = renderReportA4Html({ ...args, sinsalNames: ["역마", "천을귀인"], sections: { ...args.sections, money: "## 재물운\n역마와 편재 이야기" } });
    const gloss = html.slice(html.indexOf('class="a4-gloss"'));
    assert.match(gloss, /<p class="name">천을귀인 /);
    assert.equal((gloss.match(/네 사주에 있어/g) ?? []).length, 2);
    assert.ok(!/<dt>역마/.test(gloss));
    assert.match(gloss, /<dt>편재/);
  });
  it("PDF용은 웹폰트 링크를 넣는다", () => {
    assert.match(renderReportA4Html(args, { webFonts: true }), /fonts\.googleapis\.com/);
  });
  it("테스트 환경에서는 브라우저를 띄우지 않는다(메일은 HTML 첨부 그대로)", () => {
    assert.equal(pdfAttachmentEnabled(), false);
  });
});
