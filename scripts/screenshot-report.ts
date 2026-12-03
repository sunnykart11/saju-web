/**
 * 5단계 화면 확인(AI 0회, 서버 없음): golden 리포트로 고객 화면과 같은 문서(메일 첨부 HTML)를 만들고,
 * 설치된 Edge/Chrome 헤드리스로 375px 폭 스크린샷을 찍는다.
 * 사용: npx tsx scripts/screenshot-report.ts  → docs/compare/step5/ (커밋 제외)
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { assembleTocSections } from "../src/lib/ai/section-split";
import { buildMailSummaryHtml, buildReportHtmlAttachment } from "../src/lib/mail/template";
import { SECTION_ORDER, sectionTitle } from "../src/lib/saju/preview";

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "docs", "compare", "step5");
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
  const sections = assembleTocSections(stored, g.chart.yearRoles.main, g.chart.maritalStatus === "married");
  const base = { name: "고객", chart: g.chart, core: g.core, sections };

  const shots: { file: string; html: string; h: number }[] = [];
  shots.push({ file: "01-top-collapsed", html: buildReportHtmlAttachment(base), h: 1500 });
  const only = (ids: string[]) => ({ ...base, sections: Object.fromEntries(ids.map((i) => [i, sections[i]])), openIds: ids });
  shots.push({ file: "02-daewoon", html: buildReportHtmlAttachment(only(["daewoon"])), h: 2600 });
  shots.push({ file: "03-three-years-months", html: buildReportHtmlAttachment(only(["threeYears"])), h: 3800 });
  shots.push({ file: "04-answer-letter-card", html: buildReportHtmlAttachment(only(["answer", "futureLetters"])), h: 3400 });
  shots.push({ file: "05-intro-letter-and-evidence", html: buildReportHtmlAttachment(only(["intro", "myeongsik"])), h: 3000 });
  shots.push({ file: "06-all-open", html: buildReportHtmlAttachment({ ...base, openIds: SECTION_ORDER.slice() }), h: 12000 });
  shots.push({
    file: "07-mail-body",
    html: buildMailSummaryHtml({ name: g.chart.name, chart: g.chart, core: g.core, introMarkdown: sections.intro }),
    h: 900,
  });

  const lines = [`# 5단계 화면 확인 (golden · AI 0회)`, "", `- 제목 예: ${sectionTitle("answer", g.chart.yearRoles.main)}`, ""];
  for (const s of shots) {
    const htmlPath = path.join(OUT, `${s.file}.html`);
    const pngPath = path.join(OUT, `${s.file}.png`);
    fs.writeFileSync(htmlPath, s.html, "utf8");
    execFileSync(
      browser,
      ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--window-size=500,${s.h}`, `--screenshot=${pngPath}`, `file:///${htmlPath.replace(/\\/g, "/")}`],
      { stdio: "ignore", timeout: 60_000 },
    );
    lines.push(`- ${path.relative(ROOT, pngPath)} (HTML ${(Buffer.byteLength(s.html) / 1024).toFixed(0)}KB)`);
  }
  fs.writeFileSync(path.join(OUT, "screenshots.md"), lines.join("\n"), "utf8");
  console.log(lines.join("\n"));
}

main();
