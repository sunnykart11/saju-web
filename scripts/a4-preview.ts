/**
 * A4 미리보기(AI 0회, 서버 없음): golden 리포트(가명)를 A4 문서로 그려 PDF로 만들고 쪽 수를 센다.
 * 사용: npx tsx scripts/a4-preview.ts  → docs/compare/ui/a4/golden-a4.html · .pdf
 * 이어서 썸네일: python scripts/a4-thumbs.py (쪽마다 JPG → public/a4/, 일부 쪽은 본문을 흐리게)
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { assembleTocSections } from "../src/lib/ai/section-split";
import { stripSectionMarkers } from "../src/lib/ai/section-split";
import { renderReportA4Html } from "../src/lib/report-a4/a4-html";
import { SECTION_ORDER, sectionTitle } from "../src/lib/saju/preview";
import { formatProductTitle, getProduct } from "../src/config/products";

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "docs", "compare", "ui", "a4");
const BROWSERS = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
];

function main() {
  const browser = BROWSERS.find((b) => fs.existsSync(b));
  if (!browser) throw new Error("Edge/Chrome을 찾지 못했어");
  fs.mkdirSync(OUT, { recursive: true });
  const g = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/report-golden.json"), "utf8"));
  const stored: Record<string, string> = {};
  for (const [k, v] of Object.entries(g.jobs as Record<string, { markdown: string }>)) stored[k] = v.markdown;
  const years = g.chart.yearRoles;
  const sections = assembleTocSections(stored, years.main, g.chart.maritalStatus === "married");
  const toc = SECTION_ORDER.filter((id) => sections[id]?.trim()).map((id) => ({
    id,
    title: sectionTitle(id, years.main, g.chart.maritalStatus === "married", !g.chart.question?.trim()),
  }));
  const product = getProduct("lifetime")!;
  const html = renderReportA4Html({
    docTitle: formatProductTitle(product.title, years),
    name: "가명",
    chart: g.chart,
    oneLine: stripSectionMarkers(g.core.oneLine),
    toc,
    sections,
  });
  const htmlPath = path.join(OUT, "golden-a4.html");
  const pdfPath = path.join(OUT, "golden-a4.pdf");
  fs.writeFileSync(htmlPath, html, "utf8");
  const t0 = Date.now();
  execFileSync(
    browser,
    ["--headless=new", "--disable-gpu", `--user-data-dir=${path.join(OUT, ".profile")}`, "--no-pdf-header-footer", `--print-to-pdf=${pdfPath}`, `file:///${htmlPath.split(path.sep).join("/")}`],
    { stdio: "ignore", timeout: 120_000 },
  );
  const ms = Date.now() - t0;
  const pages = (fs.readFileSync(pdfPath).toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  console.log(`A4 PDF: ${path.relative(ROOT, pdfPath)} · ${pages}쪽 · ${(fs.statSync(pdfPath).size / 1024).toFixed(0)}KB · ${ms}ms`);
}

main();
