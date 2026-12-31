/**
 * 수동 승인 보류(held). MANUAL_APPROVAL=true(소프트 런칭)면 생성이 끝난 모든 주문을 held로 두고 발송하지 않는다.
 * 자동 감사는 없다(스위치만). 운영자 메일(OPS_EMAIL)에는 주문번호만 넣는다(고객 이름·생일·질문·본문 없음).
 * 확인 뒤 scripts/release-held.ts <주문번호>로 발송한다(releaseHeldOrder).
 * 생성 실패와 held 24시간 초과는 자동 환불한다(pay/orders.ts의 refundOrder → 토스 결제 취소).
 */
import { deliverReportMail } from "../mail/send";
import { opsMail } from "../ops-mail";
import { refundOrder } from "../pay/orders";
import { getOrder, getOrderEmail, listOpenOrderIds, markReleased, markSent, updateOrderStatus } from "../store";

export const isManualApproval = (): boolean => process.env.MANUAL_APPROVAL === "true";

/** held 주문 보관·알림 시간(개인정보 처리방침의 보관 기간과 맞춘다: 24시간 안에 발송하거나 환불) */
const HELD_REMIND_MS = 12 * 60 * 60 * 1000;
const HELD_DEADLINE_MS = 24 * 60 * 60 * 1000;

/** 운영자 알림 본문: 주문번호만 */
function heldMailText(orderId: string): string {
  return [`주문 ${orderId} 발송이 보류(held)되었습니다.`, "사유: 수동 승인 모드(MANUAL_APPROVAL=true)", "", `확인 후 발송: npx tsx scripts/release-held.ts ${orderId}`].join("\n");
}

export async function holdOrder(orderId: string): Promise<void> {
  await updateOrderStatus(orderId, { status: "held", heldReason: "manual approval", heldAt: new Date().toISOString() });
  await opsMail(orderId, `[보류] 주문 ${orderId}`, heldMailText(orderId).split("\n"), "held");
}

/** 생성 실패(JSON 재호출까지 실패): 운영자에게 알리고 자동 환불한다 */
export async function notifyGenerationFailed(orderId: string, reason: string): Promise<void> {
  await opsMail(orderId, `[생성 실패] 주문 ${orderId}`, [`주문 ${orderId} 리포트 생성이 실패했습니다(${reason.slice(0, 80)}).`, "자동 환불을 진행합니다."], "genfail");
  await refundOrder(orderId, "GENERATION_FAILED");
}

/** 운영자 확인 뒤 발송: held 주문만. 메일을 보내고 sent로 표시한다 */
export async function releaseHeldOrder(orderId: string): Promise<{ ok: boolean; reason?: string }> {
  const order = await getOrder(orderId);
  if (!order) return { ok: false, reason: "주문 없음" };
  if (order.status === "refunded") return { ok: false, reason: "환불된 주문이라 발송하지 않음" };
  if (order.status !== "held") return { ok: false, reason: `held 아님(현재 ${order.status})` };
  // 화면에 공개하고, 이메일을 받아 둔 주문이면 메일도 보낸다(아직 없으면 고객이 이메일을 적을 때 보낸다)
  await markReleased(orderId);
  const email = await getOrderEmail(order);
  if (email) {
    await deliverReportMail(orderId);
    await markSent(orderId);
  }
  return { ok: true };
}

/** held 주문 점검: 12시간 지나면 운영자 재알림, 24시간 지나면 환불 필요 표시 + 자동 환불(주문번호만 알림). 이미 한 것은 다시 하지 않는다 */
export async function runHeldChecks(nowMs = Date.now()): Promise<{ held: number; reminded: number; refundNeeded: number }> {
  const out = { held: 0, reminded: 0, refundNeeded: 0 };
  for (const orderId of await listOpenOrderIds()) {
    const order = await getOrder(orderId);
    if (!order || order.status !== "held") continue;
    out.held++;
    const since = nowMs - Date.parse(order.heldAt ?? order.createdAt);
    if (!Number.isFinite(since)) continue;
    if (since >= HELD_DEADLINE_MS && !order.refundNeededAt) {
      await updateOrderStatus(orderId, { refundNeededAt: new Date(nowMs).toISOString() });
      await opsMail(orderId, `[24시간 초과] 주문 ${orderId}`, [`주문 ${orderId}가 24시간 안에 발송되지 않아 자동 환불을 진행합니다.`], "refund");
      await refundOrder(orderId, "HELD_TIMEOUT");
      out.refundNeeded++;
    } else if (since >= HELD_REMIND_MS && !order.heldReminderAt && !order.refundNeededAt) {
      await updateOrderStatus(orderId, { heldReminderAt: new Date(nowMs).toISOString() });
      await opsMail(orderId, `[보류 12시간] 주문 ${orderId}`, [`주문 ${orderId}가 12시간째 보류 중입니다. 24시간이 지나면 환불 필요로 표시됩니다.`, `확인 후 발송: npx tsx scripts/release-held.ts ${orderId}`], "heldremind");
      out.reminded++;
    }
  }
  return out;
}
