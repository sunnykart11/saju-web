/**
 * 수동 승인 보류(held). MANUAL_APPROVAL=true(소프트 런칭)면 생성이 끝난 모든 주문을 held로 두고 발송하지 않는다.
 * 자동 감사는 없다(스위치만). 운영자 메일(OPS_EMAIL)에는 주문번호만 넣는다(고객 이름·생일·질문·본문 없음).
 * 확인 뒤 scripts/release-held.ts <주문번호>로 발송한다(releaseHeldOrder).
 * 생성 실패(환불 대상)도 운영자에게 알린다.
 */
import { deliverReportMail, sendViaResend } from "../mail/send";
import { getOrder, listOrderIds, markSent, updateOrderStatus } from "../store";

export const isManualApproval = (): boolean => process.env.MANUAL_APPROVAL === "true";

/** held 주문 보관·알림 시간(개인정보 처리방침의 보관 기간과 맞춘다: 24시간 안에 발송하거나 환불) */
const HELD_REMIND_MS = 12 * 60 * 60 * 1000;
const HELD_DEADLINE_MS = 24 * 60 * 60 * 1000;

async function opsMail(orderId: string, subject: string, lines: string[], key: string): Promise<void> {
  const to = process.env.OPS_EMAIL;
  const text = lines.join("\n");
  if (!to || !process.env.RESEND_API_KEY || !process.env.MAIL_FROM) {
    console.error(`OPS_ALERT ${key} ${orderId} (OPS_EMAIL/메일 환경 없음)`);
    return;
  }
  try {
    await sendViaResend({ to, subject, html: `<pre>${text}</pre>`, text, attachments: [], idempotencyKey: `${key}:${orderId}` });
  } catch (e) {
    console.error("OPS_ALERT mail failed", key, orderId, e instanceof Error ? e.message.slice(0, 80) : "unknown");
  }
}

/** 운영자 알림 본문: 주문번호만 */
function heldMailText(orderId: string): string {
  return [`주문 ${orderId} 발송이 보류(held)되었습니다.`, "사유: 수동 승인 모드(MANUAL_APPROVAL=true)", "", `확인 후 발송: npx tsx scripts/release-held.ts ${orderId}`].join("\n");
}

export async function holdOrder(orderId: string): Promise<void> {
  await updateOrderStatus(orderId, { status: "held", heldReason: "manual approval", heldAt: new Date().toISOString() });
  await opsMail(orderId, `[보류] 주문 ${orderId}`, heldMailText(orderId).split("\n"), "held");
}

/** 생성 실패(JSON 재호출까지 실패): 환불 대상으로 표시하고 운영자에게 알린다 */
export async function notifyGenerationFailed(orderId: string, reason: string): Promise<void> {
  await opsMail(orderId, `[생성 실패·환불 필요] 주문 ${orderId}`, [`주문 ${orderId} 리포트 생성이 실패했습니다(${reason.slice(0, 80)}).`, "환불이 필요합니다."], "genfail");
  await requestRefund(orderId);
}

/** 운영자 확인 뒤 발송: held 주문만. 메일을 보내고 sent로 표시한다 */
export async function releaseHeldOrder(orderId: string): Promise<{ ok: boolean; reason?: string }> {
  const order = await getOrder(orderId);
  if (!order) return { ok: false, reason: "주문 없음" };
  if (order.status !== "held") return { ok: false, reason: `held 아님(현재 ${order.status})` };
  await deliverReportMail(orderId);
  await markSent(orderId);
  return { ok: true };
}

/** 환불 API 연결 자리(지금은 로그만). 실제 환불은 운영자가 확인 뒤 처리한다 */
async function requestRefund(orderId: string): Promise<void> {
  console.error("REFUND_HOOK not connected", orderId);
}

/** held 주문 점검: 12시간 지나면 운영자 재알림, 24시간 지나면 환불 필요 표시 + 알림(주문번호만). 이미 한 것은 다시 하지 않는다 */
export async function runHeldChecks(nowMs = Date.now()): Promise<{ held: number; reminded: number; refundNeeded: number }> {
  const out = { held: 0, reminded: 0, refundNeeded: 0 };
  for (const orderId of await listOrderIds()) {
    const order = await getOrder(orderId);
    if (!order || order.status !== "held") continue;
    out.held++;
    const since = nowMs - Date.parse(order.heldAt ?? order.createdAt);
    if (!Number.isFinite(since)) continue;
    if (since >= HELD_DEADLINE_MS && !order.refundNeededAt) {
      await updateOrderStatus(orderId, { refundNeededAt: new Date(nowMs).toISOString() });
      await opsMail(orderId, `[환불 필요] 주문 ${orderId}`, [`주문 ${orderId}가 24시간 안에 발송되지 않았습니다. 환불이 필요합니다.`, `확인 후 발송하려면: npx tsx scripts/release-held.ts ${orderId}`], "refund");
      await requestRefund(orderId);
      out.refundNeeded++;
    } else if (since >= HELD_REMIND_MS && !order.heldReminderAt && !order.refundNeededAt) {
      await updateOrderStatus(orderId, { heldReminderAt: new Date(nowMs).toISOString() });
      await opsMail(orderId, `[보류 12시간] 주문 ${orderId}`, [`주문 ${orderId}가 12시간째 보류 중입니다. 24시간이 지나면 환불 필요로 표시됩니다.`, `확인 후 발송: npx tsx scripts/release-held.ts ${orderId}`], "heldremind");
      out.reminded++;
    }
  }
  return out;
}
