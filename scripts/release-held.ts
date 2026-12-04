/**
 * 운영자 확인 뒤 보류(held) 주문을 발송한다.
 *   npx tsx scripts/release-held.ts <주문번호>
 * held 상태가 아니면 아무것도 하지 않는다. 고객 정보는 출력하지 않는다.
 */
import fs from "node:fs";
import path from "node:path";

for (const l of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

async function main() {
  const orderId = process.argv[2];
  if (!orderId) throw new Error("사용법: npx tsx scripts/release-held.ts <주문번호>");
  const { releaseHeldOrder } = await import("../src/lib/jobs/release-gate");
  const r = await releaseHeldOrder(orderId);
  console.log(r.ok ? `발송 완료: ${orderId}` : `발송하지 않음: ${r.reason}`);
  process.exit(r.ok ? 0 : 1);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
