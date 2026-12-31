/**
 * 결제 취소(환불). 토스 결제 취소 API를 부르고 주문을 refunded로 바꾼다.
 *   npx tsx scripts/refund-order.ts <주문번호> <사유 코드>
 * 사유 코드: CUSTOMER_REQUEST(고객 요청) · GENERATION_FAILED · HELD_TIMEOUT · ERROR. 이미 환불된 주문은 다시 취소하지 않는다.
 * 복주머니 주문(p_로 시작)은 안 쓴 만큼만 돌려준다(산 지 7일이 지났어도 운영자는 할 수 있다). 전액을 돌려주려면 끝에 full을 붙인다:
 *   npx tsx scripts/refund-order.ts p_... CUSTOMER_REQUEST full
 * 고객 정보(이름·이메일·생년월일)는 출력하지 않는다.
 */
import fs from "node:fs";
import path from "node:path";

for (const l of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

async function main() {
  const [orderId, reason, full] = process.argv.slice(2);
  if (!orderId || !reason || (full && full !== "full")) throw new Error("사용법: npx tsx scripts/refund-order.ts <주문번호> <사유 코드> [full]");
  const { refundOrder } = await import("../src/lib/pay/orders");
  const { refundPouchOrder } = await import("../src/lib/pay/pouch-orders");
  const r: { ok: true; already?: boolean; amount?: number } | { ok: false; reason: string; code?: string } = orderId.startsWith("p_")
    ? await refundPouchOrder(orderId, reason, { full: full === "full" })
    : await refundOrder(orderId, reason);
  if (r.ok) console.log(`${r.already ? "이미 환불된 주문" : "환불 완료"}: ${orderId}${r.amount !== undefined ? ` ${r.amount.toLocaleString("ko-KR")}원` : ""}`);
  else console.log(`환불하지 않음: ${orderId} (${r.reason}${r.code ? ` ${r.code}` : ""})`);
  process.exit(r.ok ? 0 : 1);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
