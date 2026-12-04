/** 메일 PDF 생성 시험(AI 0회): golden A4 HTML → renderPdfFromHtml(운영과 같은 함수). 시간·크기·쪽 수 출력. 사용: npx tsx scripts/pdf-check.ts */
import fs from "node:fs";
import path from "node:path";
import { renderPdfFromHtml } from "../src/lib/mail/pdf";

async function main() {
  const html = fs.readFileSync(path.join(__dirname, "..", "docs/compare/ui/a4/golden-a4.html"), "utf8");
  const out = path.join(__dirname, "..", "docs/compare/ui/a4/golden-mail.pdf");
  for (let i = 1; i <= 2; i++) {
    const r = await renderPdfFromHtml(html);
    if (!r) throw new Error("PDF 생성 실패(null) — 메일은 HTML 첨부로 되돌아간다");
    fs.writeFileSync(out, r.pdf);
    const pages = (r.pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    console.log(`${i}회차: ${r.ms}ms · ${(r.pdf.length / 1024).toFixed(0)}KB · ${pages}쪽`);
  }
}
main();
