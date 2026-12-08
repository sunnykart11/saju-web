/**
 * 결제 취소(환불). 토스 결제 취소 API를 부르고 주문을 refunded로 바꾼다.
 *   npx tsx scripts/refund-order.ts <주문번호> <사유 코드>
 * 사유 코드: CUSTOMER_REQUEST(고객 요청) · GENERATION_FAILED · HELD_TIMEOUT · ERROR. 이미 환불된 주문은 다시 취소하지 않는다.
 * 고객 정보(이름·이메일·생년월일)는 출력하지 않는다.
 */
import fs from "node:fs";
import path from "node:path";

for (const l of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

async function main() {
  const [orderId, reason] = process.argv.slice(2);
  if (!orderId || !reason) throw new Error("사용법: npx tsx scripts/refund-order.ts <주문번호> <사유 코드>");
  const { refundOrder } = await import("../src/lib/pay/orders");
  const r = await refundOrder(orderId, reason);
  if (r.ok) console.log(r.already ? `이미 환불된 주문: ${orderId}` : `환불 완료: ${orderId}`);
  else console.log(`환불하지 않음: ${orderId} (${r.reason}${r.code ? ` ${r.code}` : ""})`);
  process.exit(r.ok ? 0 : 1);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
