/**
 * 엔진 확인(수정 없음): 신강·신약 판정 근거(득령·득지·득세 점수 내역)를 보여 주고, 경계에 있는 케이스를 나열한다.
 *   npx tsx scripts/engine-check.ts   → docs/compare/engine-check-<시각>.md (커밋 제외)
 */
import fs from "node:fs";
import path from "node:path";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute";
import { hiddenShares } from "../src/lib/saju/analysis/tables";

const ROOT = path.resolve(__dirname, "..");
const isHelp = (g: string | null) => g === "비겁" || g === "인성";

function detail(input: ComputeInput): string[] {
  const chart = computeChart(input);
  const a = analysisOf(chart);
  const s = a.strength;
  const p = chart.pillars;
  const out: string[] = [];
  out.push(`- 8글자: ${[p.year, p.month, p.day, p.hour].map((x) => (x ? `${x.stem}${x.branch}` : "--")).join(" ")} · 일간 ${p.day.stem}(${chart.dayMaster.element})`);
  const share = (slot: string) => {
    const pos = a.positions.find((x) => x.slot === slot)!;
    const sh = hiddenShares(pos.char);
    const help = pos.hidden.reduce((acc, h, i) => acc + (isHelp(h.group) ? sh[i].share : 0), 0);
    return { pos, help, rows: pos.hidden.map((h, i) => `${h.stem}(${h.group}${isHelp(h.group) ? "·도움" : ""}) ${(sh[i].share * 100).toFixed(0)}%`).join(", ") };
  };
  const m = share("monthBranch");
  const d = share("dayBranch");
  out.push(`- 득령(월지 ${m.pos.char}의 도움 몫 ${(m.help * 100).toFixed(0)}% ≥ 50%): ${s.deukryeong ? "예(+2)" : "아니오"} — 지장간 ${m.rows}`);
  out.push(`- 득지(일지 ${d.pos.char}의 도움 몫 ${(d.help * 100).toFixed(0)}% ≥ 50%): ${s.deukji ? "예(+1)" : "아니오"} — 지장간 ${d.rows}`);
  out.push(`- 득세(월지·일지 뺀 나머지의 도움 ≥ 소모): ${s.deukse ? "예(+1)" : "아니오"}`);
  out.push(`- 점수 ${s.points}점(≥3 신강, ≤1 신약, 2점이면 도움−소모 균형 ${s.balance.toFixed(2)}의 부호) → ${s.verdict} · 용신 ${s.yongshin.element}(${s.yongshin.stage})`);
  out.push(`- 가중 합: ${Object.entries(s.weights).map(([k, v]) => `${k} ${(v as number).toFixed(2)}`).join(" · ")} / 개수: ${Object.entries(s.counts).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
  return out;
}

function main() {
  const base: ComputeInput = { name: "합성", gender: "M", calendar: "solar", year: 1991, month: 3, day: 9, hour: 21, minute: 10, concern: "일", question: null, maritalStatus: "unknown", asOf: "2026-12-02T12:00:00+09:00" };
  const stamp = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2");
  const out: string[] = [`# 엔진 확인 ${stamp} (코드 수정 없음)`, "", "## 1번 戊午 甲子 庚戌 庚辰 (남)", ""];
  // 1번: 가명 입력 — 8글자만 맞으면 되므로 batch cases에서 읽는다
  const cases = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/batch/cases.json"), "utf8")) as { cases?: ComputeInput[] } | ComputeInput[];
  const list = (Array.isArray(cases) ? cases : cases.cases ?? []) as Array<Record<string, unknown>>;
  const toInput = (c: Record<string, unknown>): ComputeInput => {
    const [y, m, d] = String(c.birth).split("-").map(Number);
    const tm = c.time ? String(c.time).split(":").map(Number) : [null, null];
    return { ...base, name: String(c.name), gender: c.gender as "M" | "F", year: y, month: m, day: d, hour: tm[0] as number | null, minute: tm[1] as number | null, concern: c.concern as ComputeInput["concern"], question: (c.question as string | null) ?? null, maritalStatus: c.maritalStatus as ComputeInput["maritalStatus"], asOf: (c.asOf as string | null) ?? base.asOf };
  };
  const first = list[0] ? toInput(list[0]) : base;
  out.push(...detail(first), "");
  // 경계 목록
  const pool: { id: string; input: ComputeInput }[] = [];
  const fx = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures.json"), "utf8")) as { cases: { id: string; input: ComputeInput }[] };
  for (const c of fx.cases) pool.push({ id: `fixtures:${c.id}`, input: c.input });
  const g = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/report-golden.json"), "utf8")) as { input: ComputeInput };
  pool.push({ id: "golden", input: g.input });
  list.forEach((c, i) => pool.push({ id: `batch:${i + 1}`, input: toInput(c) }));
  const rows: string[] = [];
  for (const { id, input } of pool) {
    const chart = computeChart(input);
    const s = analysisOf(chart).strength;
    const p = chart.pillars;
    const eight = [p.year, p.month, p.day, p.hour].map((x) => (x ? `${x.stem}${x.branch}` : "--")).join(" ");
    const flags = [s.points === 2 ? "점수 2(균형으로 판정)" : "", Math.abs(s.balance) < 0.8 ? `균형 ${s.balance.toFixed(2)}(0.8 미만)` : "", s.verdict === "신약" && s.weights.인성 >= 3 ? "신약인데 인성 가중 3 이상" : "", s.verdict === "신강" && s.weights.비겁 < 1 && s.weights.인성 >= 3 ? "신강인데 비겁 거의 없고 인성만 많음" : ""].filter(Boolean);
    if (flags.length) rows.push(`| ${id} | ${eight} | ${s.verdict} | ${s.points} | ${s.balance.toFixed(2)} | ${flags.join(", ")} |`);
  }
  out.push("## 판정이 경계에 있는 케이스", "", "| 케이스 | 8글자 | 판정 | 점수 | 균형 | 이유 |", "| --- | --- | --- | ---: | ---: | --- |", ...rows, "");
  const file = path.join(ROOT, "docs", "compare", `engine-check-${stamp}.md`);
  fs.writeFileSync(file, out.join("\n"), "utf8");
  console.log(path.relative(ROOT, file));
}
main();
