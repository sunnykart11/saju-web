import { orderPdf } from "@/lib/mail/send";
import { pdfAttachmentEnabled } from "@/lib/mail/pdf";
import { allowPerMinute, clientIp } from "@/lib/rate-limit";
import { getOrder, isReleased } from "@/lib/store";

/** 브라우저로 A4 PDF를 만드는 데 수 초 걸린다(메일 첨부와 같은 함수) */
export const maxDuration = 60;

type RouteCtx = { params: Promise<{ orderId: string }> };

/**
 * 웹 [PDF로 받기](2026-12-24). 메일 첨부 PDF와 같은 함수(renderReportPdf)로 만든다 — 양식·파일 이름이 같다.
 * 보기 토큰이 맞고 화면에 공개된(ready·sent) 주문만. 같은 IP 분당 3회. 로그에는 주문번호·단계만
 */
export async function GET(request: Request, ctx: RouteCtx) {
  const { orderId } = await ctx.params;
  const token = new URL(request.url).searchParams.get("t");
  if (!orderId || !token) return new Response("missing", { status: 400 });
  if (!(await allowPerMinute("pdf", clientIp(request), 3))) return new Response("too many requests", { status: 429 });
  const order = await getOrder(orderId);
  if (!order || order.viewToken !== token) return new Response("forbidden", { status: 403 });
  if (!isReleased(order.status)) return new Response("not ready", { status: 404 });
  if (!pdfAttachmentEnabled()) return new Response("pdf off", { status: 503 });
  const made = await orderPdf(order).catch(() => null);
  if (!made) {
    console.error("report pdf failed", orderId);
    return new Response("pdf failed", { status: 500 });
  }
  console.log("report pdf download", orderId);
  return new Response(new Uint8Array(made.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      // 한글 파일 이름은 filename*로, 옛 브라우저용 filename은 영문
      "Content-Disposition": `attachment; filename="hyean_report.pdf"; filename*=UTF-8''${encodeURIComponent(made.filename)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
