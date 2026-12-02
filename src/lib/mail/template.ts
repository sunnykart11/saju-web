import { formatProductTitle, getProduct } from "@/config/products";
import { stripSectionMarkers } from "../ai/section-split";
import type { CoreInsight } from "../ai/types";
import type { ChartFacts } from "../saju/compute";
import { nameWithAYa } from "../saju/name";
import { SECTION_ORDER, sectionTitle } from "../saju/preview";

function formatPrice(n: number): string {
  return n.toLocaleString("ko-KR");
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** 메일 제목 — PRD 7-5 */
export function mailSubject(name: string, mainYear: number): string {
  return `[혜안아씨] ${name}, 네 ${mainYear} 신년운세 · 평생사주 총운이 도착했다`;
}

/**
 * 메일 요약 본문(텍스트). 풀 리포트는 HTML 첨부.
 * 가격·상품명은 products.ts 기준.
 */
export function buildMailSummaryBody(args: {
  name: string;
  chart: ChartFacts;
  core: CoreInsight;
  introMarkdown?: string;
  productId?: string;
}): string {
  const product = getProduct(args.productId ?? "lifetime");
  const years = args.chart.yearRoles;
  const title = product
    ? formatProductTitle(product.title, years)
    : `혜안아씨의 ${years.main} 신년운세 · 평생사주 총운`;
  const price = product?.price ?? getProduct("lifetime")!.price;

  const peak = args.core.months.filter((m) => m.score >= 4 && m.ym.startsWith(`${years.main}-`));
  const caution = args.core.months.filter((m) => m.score <= 2 && m.ym.startsWith(`${years.main}-`));
  const peakLine =
    peak.length > 0
      ? `기회의 달: ${peak.map((m) => `${m.ym.slice(5)}월(${m.tag})`).join(", ")}`
      : "기회의 달: 첨부 달력을 봐";
  const cautionLine =
    caution.length > 0
      ? `조심할 달: ${caution.map((m) => `${m.ym.slice(5)}월(${m.tag})`).join(", ")}`
      : "조심할 달: 첨부 달력을 봐";

  const intro = stripSectionMarkers(args.introMarkdown ?? args.core.oneLine)
    .replace(/^##\s+.+\n+/, "")
    .trim();
  const gaewoon = args.chart.gaewoon;

  return [
    `${nameWithAYa(args.name)}, ${title}이 도착했어.`,
    "",
    intro.slice(0, 600),
    "",
    peakLine,
    cautionLine,
    `개운: ${gaewoon.colors.join("·")} · ${gaewoon.directions.join("·")} · ${gaewoon.season}`,
    "",
    "자세한 풀이는 HTML 첨부 파일을 폰으로 열어봐.",
    "이 메일을 지우면 다시 볼 수 없어. 보관함에 넣어두렴.",
    "",
    `— 혜안아씨 · ${formatPrice(price)}원`,
  ].join("\n");
}

/**
 * 이메일 첨부용 풀 리포트 HTML — PRD 7-5.
 * 저장·조립된 장 본문에서 표식(<<<...>>>)을 한 번 더 제거한다.
 */
export function buildReportHtmlAttachment(args: {
  name: string;
  chart: ChartFacts;
  core: CoreInsight;
  sections: Record<string, string>;
  productId?: string;
}): string {
  const product = getProduct(args.productId ?? "lifetime");
  const years = args.chart.yearRoles;
  const title = product
    ? formatProductTitle(product.title, years)
    : `혜안아씨의 ${years.main} 신년운세 · 평생사주 총운`;

  const articles = SECTION_ORDER.map((id) => {
    const raw = args.sections[id];
    if (!raw?.trim()) return "";
    const cleaned = stripSectionMarkers(raw);
    const heading = sectionTitle(id, years.main, args.chart.maritalStatus === "married", !args.chart.question?.trim());
    return `<section id="${id}"><h2>${escapeHtml(heading)}</h2><pre style="white-space:pre-wrap;font-family:inherit;line-height:1.75">${escapeHtml(cleaned)}</pre></section>`;
  })
    .filter(Boolean)
    .join("\n");

  return [
    "<!doctype html>",
    '<html lang="ko">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(title)} — ${escapeHtml(args.name)}</title>`,
    "<style>body{max-width:375px;margin:0 auto;padding:20px 16px;background:#1A1228;color:#F5F0E8;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo',sans-serif}h1,h2{color:#C9A35B}section{margin:24px 0;padding-top:16px;border-top:1px solid rgba(255,255,255,.12)}</style>",
    "</head>",
    "<body>",
    `<h1>${escapeHtml(title)}</h1>`,
    `<p>${escapeHtml(stripSectionMarkers(args.core.oneLine))}</p>`,
    articles,
    "</body>",
    "</html>",
  ].join("\n");
}
