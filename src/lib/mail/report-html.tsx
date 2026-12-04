/**
 * 메일 첨부용 풀 리포트 HTML. 결과 화면과 같은 ReportDocument를 서버에서 그려 한 파일로 만든다.
 * (스타일·동작 스크립트까지 인라인이라 폰 브라우저로 첨부를 열어도 화면과 같다)
 */
import { renderStatic } from "./static-markup";
import { CalendarAdd, ReportDocument, type DocChart } from "@/components/report/ReportDocument";
import { installReportDocBehavior } from "@/components/report/report-doc-behavior";

function escapeHtml(raw: string): string {
  return raw.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function renderReportHtmlDocument(args: {
  docTitle: string;
  pageTitle: string;
  subtitle?: string;
  chart: DocChart | null;
  core: { oneLine: string; months: { ym: string; score: number }[] } | null;
  mainYear: number;
  toc: { id: string; title: string; ready: boolean }[];
  sections: Record<string, string>;
  /** 처음부터 펼쳐 둘 장(기본: 첫 장) */
  openIds?: string[];
  /** 운세 달력(.ics) — 있으면 "캘린더에 추가" 버튼을 넣는다 */
  calendar?: { fileName: string; ics: string };
}): string {
  const body = renderStatic(
    <ReportDocument
      title={args.docTitle}
      subtitle={args.subtitle}
      chart={args.chart}
      core={args.core}
      mainYear={args.mainYear}
      toc={args.toc}
      sections={args.sections}
      openIds={args.openIds}
      footer={
        <>
          <p>이 파일을 지우면 다시 볼 수 없어. 보관함에 넣어 두렴.</p>
          {args.calendar ? <CalendarAdd fileName={args.calendar.fileName} ics={args.calendar.ics} /> : null}
          <button type="button" className="rd-btn" data-rd-print>
            PDF로 저장
          </button>
        </>
      }
    />,
  );
  const script = `(${installReportDocBehavior.toString()})(document);`;
  return [
    "<!doctype html>",
    '<html lang="ko">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(args.pageTitle)}</title>`,
    "<style>html{background:#1A1228}body{margin:0;background:#1A1228}</style>",
    "</head>",
    "<body>",
    body,
    `<script>${script.replaceAll("</script", "<\\/script")}</script>`,
    "</body>",
    "</html>",
  ].join("\n");
}
