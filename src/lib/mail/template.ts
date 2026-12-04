import { formatProductTitle, getProduct } from "@/config/products";
import { stripSectionMarkers } from "../ai/section-split";
import type { CoreInsight } from "../ai/types";
import type { ChartFacts } from "../saju/compute";
import { nameWithAYa } from "../saju/name";
import { SECTION_ORDER, sectionTitle } from "../saju/preview";
import { renderReportHtmlDocument } from "./report-html";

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
  /** 목차(장 이름 목록). 없으면 목차 줄을 넣지 않는다 */
  tocTitles?: string[];
  /** 리포트 화면 링크. 없으면 링크 줄을 넣지 않는다 */
  viewUrl?: string;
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
    ...(args.tocTitles?.length ? ["목차", ...args.tocTitles.map((t, i) => `${i + 1}. ${t}`), ""] : []),
    "자세한 풀이는 HTML 첨부 파일을 폰으로 열어봐.",
    ...(args.viewUrl
      ? [`리포트 화면으로 바로 보기: ${args.viewUrl}`, "링크는 30일간 열려요. 첨부 파일과 배경화면 이미지는 미리 저장해 두세요."]
      : ["첨부 파일과 배경화면 이미지는 미리 저장해 두세요."]),
    "이 메일을 지우면 다시 볼 수 없어. 보관함에 넣어두렴.",
    "",
    `— 혜안아씨 · ${formatPrice(price)}원`,
  ].join("\n");
}

/** 첨부 파일명 — PRD 7-5 (파일명에 쓸 수 없는 글자는 뺀다) */
export function reportAttachmentName(name: string, mainYear: number): string {
  const safe = name.replace(/[\\/:*?"<>|\s]+/g, "").slice(0, 20) || "고객";
  return `혜안아씨_${mainYear}_신년운세_${safe}.html`;
}

/**
 * 이메일 첨부용 풀 리포트 HTML — PRD 7-5.
 * 결과 화면과 같은 문서 컴포넌트(장별 접기·대운 목록·열두 달·편지 카드)를 서버에서 그려 한 파일로 만든다.
 * 저장·조립된 장 본문에서 표식(<<<...>>>)은 파서가 한 번 더 제거한다.
 */
export function buildReportHtmlAttachment(args: {
  name: string;
  chart: ChartFacts;
  core: CoreInsight;
  sections: Record<string, string>;
  productId?: string;
  /** 처음부터 펼쳐 둘 장(기본: 첫 장) */
  openIds?: string[];
  /** 운세 달력(.ics) — 첨부 HTML의 "캘린더에 추가" 버튼용 */
  calendar?: { fileName: string; ics: string };
}): string {
  const product = getProduct(args.productId ?? "lifetime");
  const years = args.chart.yearRoles;
  const title = product
    ? formatProductTitle(product.title, years)
    : `혜안아씨의 ${years.main} 신년운세 · 평생사주 총운`;
  const married = args.chart.maritalStatus === "married";
  const noQuestion = !args.chart.question?.trim();
  const toc = SECTION_ORDER.map((id) => ({
    id,
    title: sectionTitle(id, years.main, married, noQuestion),
    ready: Boolean(args.sections[id]?.trim()),
  })).filter((t) => t.ready);
  return renderReportHtmlDocument({
    docTitle: title,
    pageTitle: `${title} — ${args.name}`,
    subtitle: `${args.name}의 풀이`,
    chart: args.chart,
    core: { oneLine: stripSectionMarkers(args.core.oneLine), months: args.core.months },
    mainYear: years.main,
    toc,
    sections: args.sections,
    openIds: args.openIds,
    calendar: args.calendar,
  });
}

/**
 * 메일 본문(HTML, 인라인 CSS·모바일 단일 컬럼·100KB 이하). 풀 리포트는 첨부 파일이다.
 * 내용은 buildMailSummaryBody(텍스트)와 같다.
 */
export function buildMailSummaryHtml(args: Parameters<typeof buildMailSummaryBody>[0]): string {
  const paras = buildMailSummaryBody(args)
    .split(/\n\s*\n/)
    .map((t) => t.trim())
    .filter(Boolean);
  const [head, ...rest] = paras;
  // 헤더 그림은 영상이 아니라 편지 영상의 한 장면(public/mail/mail-header.jpg). 메일은 절대 주소가 필요해 사이트 주소가 있을 때만 넣는다
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  const header = /^https?:\/\//.test(site)
    ? `<img src="${escapeHtml(site)}/mail/mail-header.jpg" width="380" alt="혜안아씨" style="display:block;width:100%;max-width:380px;height:auto;margin:0 auto 20px;border-radius:16px">`
    : "";
  const p = (t: string) =>
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.75;color:#F5F0E8">${escapeHtml(t)
      .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#C9A35B">$1</a>')
      .replaceAll("\n", "<br>")}</p>`;
  return [
    "<!doctype html>",
    '<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>',
    '<body style="margin:0;background:#1A1228">',
    "<div style=\"max-width:420px;margin:0 auto;padding:28px 20px;background:#1A1228;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif\">",
    ...(header ? [header] : []),
    '<p style="margin:0 0 6px;font-size:12px;letter-spacing:.12em;color:#C9A35B">혜안아씨 리포트</p>',
    `<p style="margin:0 0 18px;font-size:18px;line-height:1.5;color:#F5F0E8">${escapeHtml(head ?? "")}</p>`,
    ...rest.map(p),
    "</div></body></html>",
  ].join("\n");
}
