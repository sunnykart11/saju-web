import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { assembleTocSections } from "../src/lib/ai/section-split.ts";
import { parseSection } from "../src/lib/delivery/parse-section.ts";
import { sendViaResend } from "../src/lib/mail/send.ts";
import { buildMailSummaryHtml, buildReportHtmlAttachment, reportAttachmentName } from "../src/lib/mail/template.ts";

const g = JSON.parse(fs.readFileSync("tests/fixtures/report-golden.json", "utf8"));
const stored: Record<string, string> = {};
for (const [k, v] of Object.entries(g.jobs as Record<string, { markdown: string }>)) stored[k] = v.markdown;
const sections = assembleTocSections(stored, g.chart.yearRoles.main, g.chart.maritalStatus === "married");

describe("5단계 고객 전달", () => {
  it("대운 목록·열두 달·근거·한마디를 블록으로 나눈다", () => {
    const dw = parseSection(sections.daewoon).parts[0].blocks.find((b) => b.type === "daewoon");
    assert.ok(dw && dw.type === "daewoon");
    assert.equal(dw.rows.length, 8);
    assert.equal(dw.rows.filter((r) => r.now).length, 1);
    const ty = parseSection(sections.threeYears).parts[0].blocks;
    const months = ty.find((b) => b.type === "months");
    assert.ok(months && months.type === "months" && months.items.length === 12);
    assert.ok(ty.some((b) => b.type === "evidence") && ty.some((b) => b.type === "oneliner"));
  });

  it("모든 장에서 표식·서식 기호가 문단에 남지 않는다", () => {
    for (const [id, md] of Object.entries(sections)) {
      for (const part of parseSection(md).parts) {
        for (const b of part.blocks) {
          if (b.type !== "p") continue;
          assert.ok(!/📜|✅|<<<|^### /.test(b.text), `${id}: ${b.text.slice(0, 30)}`);
        }
      }
    }
  });

  it("메일 첨부 HTML: 편지 카드·접기·동작 스크립트가 있고 표식·개발 표시가 없다", () => {
    const html = buildReportHtmlAttachment({ name: "합성", chart: g.chart, core: g.core, sections });
    assert.ok(html.includes("rd-letter") && html.includes("<details") && html.includes("data-rd-root"));
    assert.ok(/<script>\(function/.test(html) || /<script>\(.*installReportDocBehavior|<script>\(/.test(html));
    assert.ok(!/<<<|&lt;&lt;&lt;|개발 전용|MOCK|dev@localhost/.test(html));
    assert.ok(Buffer.byteLength(html) < 400 * 1024);
  });

  it("메일 본문 HTML은 100KB 이하, 첨부 파일명은 안전하다", () => {
    const body = buildMailSummaryHtml({ name: "합성", chart: g.chart, core: g.core, introMarkdown: sections.intro });
    assert.ok(Buffer.byteLength(body) < 100 * 1024);
    assert.equal(reportAttachmentName("홍 길/동", 2027), "혜안아씨_2027_신년운세_홍길동.html");
  });

  it("Resend 호출: 멱등 키·첨부를 보내고, 실패 메시지에 수신자·본문을 담지 않는다", async () => {
    process.env.RESEND_API_KEY = "test-key";
    process.env.MAIL_FROM = "혜안아씨 <t@example.com>";
    let seen: { headers: Record<string, string>; body: { to: string[]; attachments: unknown[] } } | null = null;
    const ok = (async (_u: unknown, init: { headers: Record<string, string>; body: string }) => {
      seen = { headers: init.headers, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ id: "m1" }), { status: 200 });
    }) as unknown as typeof fetch;
    const args = { to: "a@b.co", subject: "s", html: "<p>x</p>", text: "x", attachments: [{ filename: "a.html", content: "QQ==" }], idempotencyKey: "report-1" };
    assert.deepEqual(await sendViaResend(args, ok), { id: "m1" });
    assert.equal(seen!.headers["idempotency-key"], "report-1");
    assert.equal(seen!.body.attachments.length, 1);
    const bad = (async () => new Response("a@b.co secret", { status: 422 })) as unknown as typeof fetch;
    await assert.rejects(sendViaResend(args, bad), (e: Error) => e.message === "resend failed (422)");
  });
});

describe("메일 본문 목차·링크", () => {
  it("목차(장 이름 목록)와 화면 링크가 텍스트·HTML 본문에 들어간다", async () => {
    const { buildMailSummaryBody } = await import("../src/lib/mail/template.ts");
    const args = {
      name: "합성", chart: g.chart, core: g.core, introMarkdown: sections.intro,
      tocTitles: ["혜안아씨의 첫마디", "사주명식풀이"], viewUrl: "https://example.com/report/abc?t=tok",
    };
    const text = buildMailSummaryBody(args);
    assert.ok(text.includes("목차\n1. 혜안아씨의 첫마디\n2. 사주명식풀이"));
    assert.ok(text.includes("리포트 화면으로 바로 보기: https://example.com/report/abc?t=tok"));
    assert.ok(text.includes("링크는 30일간 열려요. 첨부 파일과 배경화면 이미지는 미리 저장해 두세요."));
    const html = buildMailSummaryHtml(args);
    assert.ok(html.includes('<a href="https://example.com/report/abc?t=tok"'));
    assert.ok(Buffer.byteLength(html) < 100 * 1024);
    // 값이 없으면 줄을 넣지 않는다
    assert.ok(!buildMailSummaryBody({ ...args, tocTitles: undefined, viewUrl: undefined }).includes("목차"));
  });
});
