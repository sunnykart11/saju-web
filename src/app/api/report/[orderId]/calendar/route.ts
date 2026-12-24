import { buildOrderIcs } from "@/lib/mail/ics";
import { getOrder, getReport, isReleased } from "@/lib/store";

type RouteCtx = { params: Promise<{ orderId: string }> };

/**
 * 운세 달력(.ics) 내려받기. 리포트 화면의 "캘린더에 추가" 버튼이 여기로 온다(보기 토큰 필요, 화면에 공개된 주문만).
 * 데이터 주소(data:) 내려받기는 일부 안드로이드 브라우저가 글자를 풀지 않고 저장해 삼성 캘린더가 "구문 분석 오류"를 냈다(2026-12-11).
 */
export async function GET(request: Request, ctx: RouteCtx) {
  const { orderId } = await ctx.params;
  const token = new URL(request.url).searchParams.get("t");
  if (!orderId || !token) return new Response("missing", { status: 400 });
  const order = await getOrder(orderId);
  if (!order || order.viewToken !== token) return new Response("forbidden", { status: 403 });
  const report = await getReport(orderId);
  const chart = report?.chart;
  const cal = isReleased(order.status) && chart && report?.core ? buildOrderIcs({ orderId, chart, asOfYmd: chart.asOf.slice(0, 10) }) : null;
  if (!cal) return new Response("not found", { status: 404 });
  return new Response(cal.ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      // 한글 이름은 filename*로, 옛 브라우저용 filename은 영문
      "Content-Disposition": `attachment; filename="hyean_calendar.ics"; filename*=UTF-8''${encodeURIComponent(cal.fileName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
