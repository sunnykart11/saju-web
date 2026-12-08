import { sendViaResend } from "./mail/send";

/** 운영자 알림 메일(OPS_EMAIL). 본문에는 주문번호·사유 코드만 넣는다(고객 이름·생일·이메일·질문·본문 없음) */
export async function opsMail(orderId: string, subject: string, lines: string[], key: string): Promise<void> {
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
