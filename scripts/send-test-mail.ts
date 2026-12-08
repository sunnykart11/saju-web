/**
 * 개발용 시험 발송: 이미 완성된 주문의 리포트 메일(A4 PDF·달력 첨부 포함)을 지정한 주소로 한 번 보낸다.
 *   npx tsx scripts/send-test-mail.ts <주문번호> <받을 이메일>
 * - 주문 상태나 주문 이메일은 바꾸지 않는다. AI 호출 없음.
 * - 받을 주소는 명령줄로만 받고 어디에도 저장·출력하지 않는다.
 * - 운영(NODE_ENV=production)에서는 실행하지 않는다.
 */
import fs from "node:fs";
import path from "node:path";

for (const l of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

async function main() {
  const [orderId, to] = process.argv.slice(2);
  if (!orderId || !to) throw new Error("사용법: npx tsx scripts/send-test-mail.ts <주문번호> <받을 이메일>");
  if (process.env.NODE_ENV === "production") throw new Error("운영 환경에서는 시험 발송을 하지 않는다");
  if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) throw new Error(".env.local에 RESEND_API_KEY와 MAIL_FROM이 필요하다");
  const { composeOrderMail, sendViaResend } = await import("../src/lib/mail/send");
  const mail = await composeOrderMail(orderId, { to });
  if ("skipReason" in mail && mail.skipReason) throw new Error(`메일을 만들 수 없음: ${mail.skipReason}`);
  const composed = mail as Exclude<typeof mail, { skipReason: string }>;
  const files = (composed.attachments ?? []).map((a) => a.filename.split(".").pop()).join(", ");
  // 같은 주문을 여러 번 시험할 수 있게 매번 다른 중복 방지 키를 쓴다
  const { id } = await sendViaResend({ ...composed, idempotencyKey: `test-${orderId}-${Date.now()}` });
  console.log(`시험 발송 완료 (첨부: ${files}) id=${id ?? "-"}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
