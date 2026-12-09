import { formatProductTitle, getProduct } from "@/config/products";
import type { ReportCore } from "../report-v2/types";
import type { ChartFacts } from "../saju/compute";
import { profileOf } from "../saju/profile-line";
import { nameWithAYa } from "../saju/name";
import { SECTION_ORDER, sectionTitle } from "../report-v2/outline";
import { renderReportHtmlDocument } from "./report-html";
import type { LuckyCalendar, LuckyMonth } from "../saju/lucky-days";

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

type SummaryArgs = {
  name: string;
  chart: ChartFacts;
  core: ReportCore;
  introMarkdown?: string;
  productId?: string;
  /** 목차(장 이름 목록). 없으면 목차 줄을 넣지 않는다 */
  tocTitles?: string[];
  /** 리포트 화면 링크. 없으면 링크 줄을 넣지 않는다 */
  viewUrl?: string;
  /** 좋은 날 달력(배경화면·.ics와 같은 날). 있으면 다가오는 달의 날을 보여 준다 */
  lucky?: LuckyCalendar;
  /** 배경화면 이미지가 첨부됐는지 */
  wallpapers?: boolean;
  /** 캘린더 파일(.ics)이 첨부됐는지 */
  icsAttached?: boolean;
  /** 메일 머리 그림 주소(cid:… 또는 https://…). 없으면 그림을 넣지 않는다 */
  headerSrc?: string;
  /** 다가오는 달 배경화면 미리보기 그림 주소(cid:…). 없으면 넣지 않는다 */
  previewSrc?: string;
};

/** 결제일이 든 달(신년이 아직 안 왔으면 1월)부터 남은 날이 있는 첫 달 */
export function upcomingLuckyMonth(lucky: LuckyCalendar, asOfYmd: string): LuckyMonth | null {
  for (const m of lucky.months) {
    const days = m.days.filter((d) => d.date >= asOfYmd);
    if (days.length) return { month: m.month, days };
  }
  return null;
}

function titleOf(args: SummaryArgs): string {
  const product = getProduct(args.productId ?? "lifetime");
  const years = args.chart.yearRoles;
  return product ? formatProductTitle(product.title, years) : `혜안아씨의 ${years.main} 신년운세 · 평생사주 총운`;
}

function introOf(args: SummaryArgs): string {
  return (args.introMarkdown ?? args.core.oneLine)
    .replace(/^##\s+.+\n+/, "")
    .trim();
}

function attachmentLines(args: SummaryArgs): string[] {
  return [
    "리포트 전체(PDF)",
    ...(args.wallpapers ? [`${args.chart.yearRoles.main}년 열두 달 배경화면 달력 이미지 12장`] : []),
    ...(args.icsAttached ? ["캘린더 파일(.ics) — 열면 좋은 날·조심할 날이 폰 달력에 들어가"] : []),
  ];
}

/**
 * 메일 요약 본문(텍스트). 풀 리포트는 PDF 첨부.
 * 가격·상품명은 products.ts 기준.
 */
export function buildMailSummaryBody(args: SummaryArgs): string {
  const price = getProduct(args.productId ?? "lifetime")?.price ?? getProduct("lifetime")!.price;
  const gaewoon = args.chart.gaewoon;
  const next = args.lucky ? upcomingLuckyMonth(args.lucky, args.chart.asOf.slice(0, 10)) : null;
  return [
    `${nameWithAYa(args.name)}, ${titleOf(args)}이 도착했어.`,
    "",
    `핵심 한 줄: ${args.core.oneLine}`,
    "",
    introOf(args).slice(0, 600),
    "",
    ...(next ? [`${next.month}월의 좋은 날`, ...next.days.map((d) => `- ${d.day}일(${WEEK[d.weekday]}) ${d.label} · ${d.line}`), ""] : []),
    `개운: ${gaewoon.colors.join("·")} · ${gaewoon.directions.join("·")} · ${gaewoon.season}`,
    "",
    "첨부 파일",
    ...attachmentLines(args).map((l) => `- ${l}`),
    "",
    ...(args.tocTitles?.length ? ["목차", ...args.tocTitles.map((t, i) => `${i + 1}. ${t}`), ""] : []),
    ...(args.viewUrl
      ? [`리포트 화면으로 바로 보기: ${args.viewUrl}`, "링크는 30일간 열려요. 첨부 파일과 배경화면 이미지는 미리 저장해 두세요."]
      : ["첨부 파일과 배경화면 이미지는 미리 저장해 두세요."]),
    "이 메일을 지우면 다시 볼 수 없어. 보관함에 넣어두렴.",
    "",
    `— 혜안아씨 · ${formatPrice(price)}원`,
  ].join("\n");
}

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
const KIND_COLOR: Record<string, string> = { love: "#F28AB2", money: "#F5C76B", work: "#86BDF2", study: "#8FD6A8", caution: "#E58A6E" };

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
  core: ReportCore;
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
  const married = args.chart.maritalStatus;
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
    chart: { ...args.chart, profile: profileOf(args.chart) },
    core: { oneLine: args.core.oneLine, months: args.core.months },
    mainYear: years.main,
    toc,
    sections: args.sections,
    openIds: args.openIds,
    calendar: args.calendar,
  });
}

/**
 * 메일 본문(HTML). 메일 앱에서 깨지지 않게 표(table)와 인라인 스타일만 쓴다(모바일 한 줄 배치, 100KB 이하).
 * 내용은 buildMailSummaryBody(텍스트)와 같다. 머리 그림은 메일 안에 넣은 그림(cid)을 쓴다 — 사이트 주소에서 불러오면
 * 개발 PC 주소·차단된 주소일 때 메일 앱이 그림을 못 가져온다.
 */
export function buildMailSummaryHtml(args: SummaryArgs): string {
  const e = escapeHtml;
  const font = "-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif";
  const serif = "'Noto Serif KR','Apple SD Gothic Neo',serif";
  const price = getProduct(args.productId ?? "lifetime")?.price ?? getProduct("lifetime")!.price;
  const gaewoon = args.chart.gaewoon;
  const next = args.lucky ? upcomingLuckyMonth(args.lucky, args.chart.asOf.slice(0, 10)) : null;
  const label = (t: string) => `<p style="margin:0 0 8px;font-size:12px;letter-spacing:.08em;color:#C9A35B">${e(t)}</p>`;
  const card = (inner: string) =>
    `<tr><td style="padding:0 0 14px"><div style="background:#241838;border:1px solid rgba(201,163,91,.28);border-radius:16px;padding:16px 16px 14px">${inner}</div></td></tr>`;
  const chip = (t: string) =>
    `<span style="display:inline-block;margin:0 6px 6px 0;padding:5px 11px;border-radius:99px;background:rgba(201,163,91,.14);color:#F5F0E8;font-size:13px">${e(t)}</span>`;
  const rows: string[] = [];
  if (args.headerSrc) rows.push(`<tr><td style="padding:0 0 18px"><img src="${e(args.headerSrc)}" width="380" alt="혜안아씨" style="display:block;width:100%;max-width:380px;height:auto;margin:0 auto;border-radius:18px"></td></tr>`);
  rows.push(
    `<tr><td style="padding:0 0 16px">${label("혜안아씨 리포트")}<p style="margin:0;font-size:19px;line-height:1.5;color:#F5F0E8;font-weight:600">${e(`${nameWithAYa(args.name)}, ${titleOf(args)}이 도착했어.`)}</p></td></tr>`,
  );
  rows.push(card(`${label("핵심 한 줄")}<p style="margin:0;font-family:${serif};font-size:17px;line-height:1.6;color:#F5F0E8">${e(args.core.oneLine)}</p>`));
  const intro = introOf(args).slice(0, 360);
  if (intro) rows.push(`<tr><td style="padding:0 4px 16px"><p style="margin:0;font-size:14.5px;line-height:1.8;color:rgba(245,240,232,.82)">${e(intro)}${introOf(args).length > 360 ? "…" : ""}</p></td></tr>`);
  if (next) {
    const dayRows = next.days
      .map(
        (d) =>
          `<tr><td style="padding:5px 0;vertical-align:top;width:14px"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${KIND_COLOR[d.kind]};margin-top:6px"></span></td>` +
          `<td style="padding:5px 0 5px 8px;font-size:14px;line-height:1.55;color:#F5F0E8"><b style="color:${KIND_COLOR[d.kind]}">${d.day}일(${WEEK[d.weekday]}) ${e(d.label)}</b><br><span style="color:rgba(245,240,232,.72)">${e(d.line)}</span></td></tr>`,
      )
      .join("");
    const preview = args.previewSrc
      ? `<img src="${e(args.previewSrc)}" width="150" alt="${next.month}월 배경화면 달력" style="display:block;width:150px;height:auto;border-radius:12px;margin:12px auto 0">`
      : "";
    rows.push(card(`${label(`${next.month}월의 좋은 날`)}<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%">${dayRows}</table>${preview}`));
  }
  rows.push(card(`${label("개운")}${[...gaewoon.colors, ...gaewoon.directions, gaewoon.season].map(chip).join("")}`));
  if (args.viewUrl)
    rows.push(
      `<tr><td style="padding:2px 0 18px;text-align:center"><a href="${e(args.viewUrl)}" style="display:inline-block;padding:14px 26px;border-radius:12px;background:#C9A35B;color:#2B1E3F;font-size:15px;font-weight:700;text-decoration:none">리포트 화면으로 보기</a><p style="margin:8px 0 0;font-size:12px;color:rgba(245,240,232,.55)">링크는 30일간 열려요</p></td></tr>`,
    );
  rows.push(card(`${label("첨부 파일")}${attachmentLines(args).map((l) => `<p style="margin:0 0 6px;font-size:14px;line-height:1.6;color:#F5F0E8">· ${e(l)}</p>`).join("")}<p style="margin:8px 0 0;font-size:12.5px;line-height:1.6;color:rgba(245,240,232,.6)">첨부 파일과 배경화면 이미지는 미리 저장해 두세요.</p>`));
  if (args.tocTitles?.length)
    rows.push(card(`${label("목차")}${args.tocTitles.map((t, i) => `<p style="margin:0 0 4px;font-size:13.5px;line-height:1.55;color:rgba(245,240,232,.82)">${i + 1}. ${e(t)}</p>`).join("")}`));
  rows.push(
    `<tr><td style="padding:6px 4px 0;text-align:center"><p style="margin:0 0 6px;font-size:13px;color:rgba(245,240,232,.7)">이 메일을 지우면 다시 볼 수 없어. 보관함에 넣어두렴.</p><p style="margin:0;font-size:12px;color:#C9A35B">— 혜안아씨 · ${formatPrice(price)}원</p></td></tr>`,
  );
  return [
    "<!doctype html>",
    '<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>',
    '<body style="margin:0;padding:0;background:#1A1228">',
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#1A1228"><tr><td align="center" style="padding:24px 14px">`,
    `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:420px;font-family:${font}">`,
    ...rows,
    "</table></td></tr></table></body></html>",
  ].join("\n");
}
