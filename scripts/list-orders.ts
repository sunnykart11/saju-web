/**
 * 최근 주문 목록(주문번호·만든 시각·상태)만 보여 준다. 이메일·이름 등 고객 정보는 출력하지 않는다.
 *   npx tsx scripts/list-orders.ts [개수, 기본 10]
 */
import fs from "node:fs";
import path from "node:path";

for (const l of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

async function main() {
  const n = Number(process.argv[2] ?? 10) || 10;
  const { getRedis } = await import("../src/lib/store");
  const redis = getRedis();
  const keys = ((await redis.keys("order:*")) as string[]).filter((k) => k.split(":").length === 2);
  const rows: { id: string; at: string; status: string; dev: boolean; pouch?: number }[] = [];
  for (const k of keys) {
    const o = await redis.get<{ orderId: string; createdAt: string; status: string; email?: string; pouch?: { count: number } }>(k);
    if (o) rows.push({ id: o.orderId, at: o.createdAt, status: o.status, dev: (o.email ?? "").endsWith("@localhost"), pouch: o.pouch?.count });
  }
  rows.sort((a, b) => b.at.localeCompare(a.at));
  for (const r of rows.slice(0, n)) {
    const kst = new Date(new Date(r.at).getTime() + 9 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
    console.log(`${kst}  ${r.status.padEnd(8)}  ${r.id}${r.pouch ? `  (복주머니 ${r.pouch}개)` : ""}${r.dev ? "  (개발 주문)" : ""}`);
  }
  if (!rows.length) console.log("주문이 없습니다");
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
