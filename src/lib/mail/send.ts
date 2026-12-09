/**
 * 메일 발송(Resend) — PRD 7-5. 새 라이브러리 없이 Resend REST API를 fetch로 부른다.
 * 키는 환경변수(RESEND_API_KEY, MAIL_FROM)에서만 읽는다. 로그에 이름·이메일·본문을 남기지 않는다.
 */
import { renderSections } from "../report-v2/render";
import { SECTION_ORDER, sectionTitle } from "../report-v2/outline";
import { getJob, getOrder, getReport } from "../store";
import { renderReportA4Html } from "../report-a4/a4-html";
import { formatProductTitle, getProduct } from "@/config/products";
import fs from "node:fs";
import path from "node:path";
import { buildOrderIcs } from "./ics";
import { buildLuckyCalendar } from "../saju/lucky-days";
import { renderWallpapers } from "../calendar/render-server";
import { pdfAttachmentEnabled, renderPdfFromHtml } from "./pdf";
import { buildMailSummaryHtml, buildMailSummaryBody, buildReportHtmlAttachment, mailSubject, reportAttachmentName, upcomingLuckyMonth } from "./template";

type MailAttachment = { filename: string; content: string; contentType?: string; /** 본문에 넣는 그림(cid:…)이면 그 id */ contentId?: string };

const HEADER_CID = "hyean-header";
const PREVIEW_CID = "hyean-month-preview";

/** 메일 머리 그림(public/mail/mail-header.jpg). 메일 안에 넣어 보내야 메일 앱이 사이트 주소 없이도 그린다 */
function headerImageBase64(): string | null {
  try {
    return fs.readFileSync(path.join(process.cwd(), "public", "mail", "mail-header.jpg")).toString("base64");
  } catch {
    return null;
  }
}

type SendMailArgs = {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments: MailAttachment[];
  /** 같은 주문이 두 번 가지 않게 Resend에 넘기는 키 */
  idempotencyKey: string;
};

const RESEND_URL = "https://api.resend.com/emails";

function isDeliverableEmail(email: string | undefined): email is string {
  return Boolean(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !email.endsWith("@localhost"));
}

export async function sendViaResend(args: SendMailArgs, fetchImpl: typeof fetch = fetch): Promise<{ id: string | null }> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!key || !from) throw new Error("mail env missing (RESEND_API_KEY / MAIL_FROM)");
  const res = await fetchImpl(RESEND_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      "idempotency-key": args.idempotencyKey,
    },
    body: JSON.stringify({
      from,
      to: [args.to],
      subject: args.subject,
      html: args.html,
      text: args.text,
      attachments: args.attachments.map((a) => ({
        filename: a.filename,
        content: a.content,
        ...(a.contentType ? { content_type: a.contentType } : {}),
        ...(a.contentId ? { content_id: a.contentId } : {}),
      })),
    }),
  });
  if (!res.ok) {
    // 응답 본문에 수신자 정보가 들어 있을 수 있어 상태 코드만 남긴다
    throw new Error(`resend failed (${res.status})`);
  }
  const json = (await res.json().catch(() => ({}))) as { id?: string };
  return { id: json.id ?? null };
}

/** 주문 하나의 메일 구성(발송하지 않음). 테스트·미리보기에도 쓴다. */
export async function composeOrderMail(
  orderId: string,
  opts: { to?: string } = {},
): Promise<(SendMailArgs & { skipReason?: undefined }) | { skipReason: string }> {
  const order = await getOrder(orderId);
  if (!order) return { skipReason: "no order" };
  // opts.to: 개발용 시험 발송(scripts/send-test-mail.ts)에서만 쓴다 — 주문 이메일 대신 그 주소로 만든다
  const to = opts.to ?? order.email;
  if (!isDeliverableEmail(to)) return { skipReason: "no deliverable email (dev order)" };
  const report = await getReport(orderId);
  const job = await getJob(orderId);
  // 완성 전에는 메일을 만들지 않는다 — 고객 화면이 "쓰는 중"인 채로 링크가 가지 않게
  if (!report?.chart || !report.core || !report.content) return { skipReason: "report not complete" };
  const name = job?.input.name ?? "고객";
  const married = report.chart.maritalStatus;
  const sections = renderSections(report.chart, report.content);

  // 달력 파일은 메일 첨부와 리포트 화면·첨부 HTML의 "캘린더에 추가" 버튼이 같은 것을 쓴다(초대장이 아닌 일반 첨부)
  const calendar = buildOrderIcs({ orderId, chart: report.chart, asOfYmd: report.chart.asOf.slice(0, 10) });
  const html = buildReportHtmlAttachment({ name, chart: report.chart, core: report.core, sections, productId: order.productId, calendar: calendar ?? undefined });
  const tocTitles = SECTION_ORDER.filter((id) => sections[id]?.trim()).map((id) =>
    sectionTitle(id, report.chart!.yearRoles.main, married, !report.chart!.question?.trim()),
  );
  // 리포트 화면 링크: 서비스 주소(APP_BASE_URL)가 있을 때만. 운영에서 리포트는 발송 후 30일 남는다
  const base = (process.env.APP_BASE_URL ?? "").trim().replace(/\/+$/, "");
  const viewUrl = /^https?:\/\//.test(base) ? `${base}/report/${orderId}?t=${encodeURIComponent(order.viewToken)}` : undefined;
  // 배경화면 달력 12장(좋은 날·조심할 날, .ics와 같은 날). 못 만들면 이미지 없이 보낸다
  const lucky = buildLuckyCalendar(report.chart);
  const wallpapers = pdfAttachmentEnabled() ? await renderWallpapers(lucky.months.map((m) => ({ year: lucky.year, month: m.month, days: m.days }))) : null;
  if (wallpapers) console.log("mail wallpapers ok", orderId, wallpapers.length);
  const header = headerImageBase64();
  const next = upcomingLuckyMonth(lucky, report.chart.asOf.slice(0, 10));
  const preview = next && wallpapers?.find((w) => w.month === next.month);
  const summary = {
    name,
    chart: report.chart,
    core: report.core,
    introMarkdown: sections.intro,
    productId: order.productId,
    tocTitles,
    viewUrl,
    lucky,
    wallpapers: Boolean(wallpapers),
    icsAttached: Boolean(calendar),
    headerSrc: header ? `cid:${HEADER_CID}` : undefined,
    previewSrc: preview ? `cid:${PREVIEW_CID}` : undefined,
  };
  // 리포트 첨부: A4 PDF가 기본. 만들지 못하면(브라우저 실행 실패·시간 초과) 예전 HTML 첨부로 되돌아간다
  const htmlName = reportAttachmentName(name, report.chart.yearRoles.main);
  let reportAttachment: MailAttachment = { filename: htmlName, content: Buffer.from(html, "utf8").toString("base64") };
  if (pdfAttachmentEnabled()) {
    const product = getProduct(order.productId ?? "lifetime");
    const a4 = renderReportA4Html({
      docTitle: product ? formatProductTitle(product.title, report.chart.yearRoles) : `혜안아씨의 ${report.chart.yearRoles.main} 신년운세 · 평생사주 총운`,
      name,
      chart: report.chart,
      oneLine: report.core.oneLine,
      toc: SECTION_ORDER.filter((id) => sections[id]?.trim()).map((id) => ({ id, title: sectionTitle(id, report.chart!.yearRoles.main, married, !report.chart!.question?.trim()) })),
      sections,
    }, { webFonts: true });
    const made = await renderPdfFromHtml(a4);
    if (made) {
      console.log("mail pdf ok", orderId, `${made.ms}ms`, `${Math.round(made.pdf.length / 1024)}KB`);
      reportAttachment = { filename: htmlName.replace(/\.html$/, ".pdf"), content: made.pdf.toString("base64"), contentType: "application/pdf" };
    } else {
      console.log("mail pdf fallback to html", orderId);
    }
  }
  const attachments: MailAttachment[] = [reportAttachment];
  if (calendar) {
    // 네이버 등은 text/calendar 첨부를 초대장(수락/미정/거절)으로 그린다 → 일반 파일 형식으로 보내 확장자(.ics)로만 열리게 한다
    attachments.push({ filename: calendar.fileName, content: Buffer.from(calendar.ics, "utf8").toString("base64"), contentType: "application/octet-stream" });
  }
  for (const w of wallpapers ?? []) attachments.push({ filename: w.fileName, content: w.jpgBase64, contentType: "image/jpeg" });
  // 본문 그림(첨부 목록에 따로 보이지 않게 cid로 넣는다)
  if (header) attachments.push({ filename: "hyean-header.jpg", content: header, contentType: "image/jpeg", contentId: HEADER_CID });
  if (preview) attachments.push({ filename: "month-preview.jpg", content: preview.jpgBase64, contentType: "image/jpeg", contentId: PREVIEW_CID });
  return {
    to,
    subject: mailSubject(name, report.chart.yearRoles.main),
    html: buildMailSummaryHtml(summary),
    text: buildMailSummaryBody(summary),
    attachments,
    idempotencyKey: `report-${orderId}`,
  };
}

/**
 * send 작업에서 부른다. 발송에 성공하면 true, 보낼 곳이 없는 주문(개발 주문)이면 false.
 * 키가 없으면: 운영은 실패(재시도), 개발·테스트는 건너뛴다. 예외는 그대로 올려 QStash가 재시도하게 한다.
 */
export async function deliverReportMail(orderId: string, fetchImpl?: typeof fetch): Promise<boolean> {
  const mail = await composeOrderMail(orderId);
  if ("skipReason" in mail && mail.skipReason) {
    // 완성 전·리포트 없음은 건너뛰지 않고 던진다(QStash 재시도). 보낼 곳이 없는 개발 주문만 건너뛴다
    if (!mail.skipReason.startsWith("no deliverable email")) throw new Error(`mail not ready (${mail.skipReason})`);
    console.log("job send mail skip", orderId, mail.skipReason);
    return false;
  }
  const composed = mail as SendMailArgs;
  if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) {
    if (process.env.NODE_ENV === "production") throw new Error("mail env missing");
    console.log("job send mail skip", orderId, "no mail env (non-production)");
    return false;
  }
  const { id } = await sendViaResend(composed, fetchImpl);
  console.log("job send mail sent", orderId, "id", id ?? "");
  return true;
}
