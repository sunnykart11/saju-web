/**
 * 번들(JSON)을 tests/fixtures/report-golden.json 형식으로 저장한다.
 *   npx tsx scripts/save-golden.ts <번들.json> "<설명>"
 */
import fs from "node:fs";
import path from "node:path";
import { computeChart } from "../src/lib/saju/compute";

const root = path.resolve(__dirname, "..");
const [bundleArg, description] = process.argv.slice(2);
if (!bundleArg) throw new Error("사용법: <번들.json> \"<설명>\"");
const b = JSON.parse(fs.readFileSync(path.resolve(root, bundleArg), "utf8"));
if (!b.input) throw new Error("번들에 input이 없다(주문 입력값이 만료됨)");
if (b.meta?.partial) throw new Error("일부 장만 있는 번들은 golden으로 저장하지 않는다");

const jobs: Record<string, { markdown: string; jobId: string }> = {};
for (const [id, j] of Object.entries(b.jobs as Record<string, { markdown: string }>)) {
  jobs[id] = { markdown: j.markdown, jobId: id };
}
const chart = computeChart(b.input);
const golden = {
  meta: {
    description,
    sourceOrders: [b.meta?.source ?? ""],
    orderStatus: "sent",
    computedUsefulElement: chart.usefulElement,
    chartUsefulElement: b.chart.usefulElement,
    dumpedAt: new Date().toISOString(),
    missingJobs: [],
  },
  input: b.input,
  chart: b.chart,
  core: b.core,
  jobs,
};
fs.writeFileSync(path.join(root, "tests", "fixtures", "report-golden.json"), JSON.stringify(golden, null, 2) + "\n", "utf8");
console.log(`saved golden: ${Object.keys(jobs).length} jobs`);
