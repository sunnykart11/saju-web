/**
 * 첫마디 문장 은행(src/config/first-words-bank.json) 생성 — 한 번만 돌리는 도구. 방문자 화면에서는 AI를 부르지 않는다.
 * 60 일주 × (타고난 힘 센 편·약한 편) = 120개. 일주마다 Sonnet 1회(두 가지 힘을 한꺼번에), 감사에 걸린 항목만 다시 만든다.
 *
 *   npx tsx scripts/build-first-words-bank.ts                      계획·예상 비용만 출력(AI 0회)
 *   npx tsx scripts/build-first-words-bank.ts --confirm --budget 3 [--only 갑자,을축] [--out 파일]
 *   npx tsx scripts/build-first-words-bank.ts --audit               저장된 은행을 감사만(AI 0회)
 *
 * 키는 .env.local에서 읽기만 하고 출력하지 않는다. 사람 정보는 쓰지 않는다(일주 성향 자료만 입력).
 */
import fs from "node:fs";
import path from "node:path";
import { estimateUsd } from "../src/lib/ai/pricing";
import { auditBankEntry, type BankEntry, type BankFile, type Power } from "../src/lib/saju/first-words-bank";
import { getIljuProfile } from "../src/lib/saju/ilju";
import { BRANCH_KO, BRANCHES, STEM_KO, STEMS, TEN_GOD_EASY, mainStemOf, tenGodOf, stemEl, EL_EASY } from "../src/lib/saju/analysis/tables";

const ROOT = path.resolve(__dirname, "..");
const MODEL = "claude-sonnet-5-5" as const;
const EST_IN = 1500;
const EST_OUT = 1400;
const MAX_TOKENS = 2600;
const MAX_REGEN = 2;

function loadEnv() {
  for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** 60갑자(한글) 순서 */
function allIlju(): { ilju: string; stem: string; branch: string }[] {
  const out: { ilju: string; stem: string; branch: string }[] = [];
  for (let i = 0; i < 60; i++) {
    const s = i % 10;
    const b = i % 12;
    out.push({ ilju: `${STEM_KO[s]}${BRANCH_KO[b]}`, stem: STEMS[s], branch: BRANCHES[b] });
  }
  return out;
}

const SYSTEM = `너는 ‘혜안아씨’다. 한 번 본 사람의 속을 알아채는 젊은 명리가이고, 반말로 다정하지만 단호하게 말한다.
결제 직전 화면에서 처음 만난 사람에게 보여 줄 "첫마디"를 쓴다. 읽는 사람이 "이거 내 얘기인데?" 하고 멈칫해야 한다.

[형식]
- hook: 한 줄(20~45자). 읽는 순간 찔리는 말. 본문과 같은 말을 되풀이하지 않는다.
- body: 6~8문장 배열. 성격 이야기 하나가 흘러가는 한 편의 글이다.
  흐름: ① 구체적인 행동·마음의 버릇 → ② 남들이 보는 모습과 실제로 하는 선택의 차이 → ③ 그 때문에 치르는 값·속앓이 → ④ 공감 한 줄로 끝.
- 문장은 짧게, 일상 장면의 말로. 사람마다 다르게 읽히도록 이 일주만의 구체적인 버릇을 쓴다. 누구에게나 맞는 말은 쓰지 않는다.
- 두 힘(센 편·약한 편)은 같은 일주라도 읽히는 모습이 달라야 한다. 센 편은 밀고 가는 쪽의 버릇, 약한 편은 눈치·기대는 쪽의 버릇이 드러나게 쓰되, "힘이 세다/약하다" 같은 말 자체는 쓰지 않는다.

[금지]
- "네 일주는 ○○일주야" 같은 일주 소개. 일주·사주·팔자·오행·십신 같은 전문어 일체.
- "내 편" 이야기, "돈 기운이 거의 없어"·"흙 기운이 하나도 없어" 같은 기운 개수 이야기.
- 본문 첫 문장을 "겉과 속", "온도 차", "간격"으로 시작하는 것.
- 누구에게나 맞는 막연한 말(예: "열심히 사는데 힘들지?").
- 지난 해·나이 시점의 사건, 건강·병·사고 이야기, 결혼·재물에 대한 단정 예언, 혼인 상태·배우자·자녀 전제(결혼했다/연인이 있다/아이가 있다 등).
- "진짜 이야기는 여기서부터" 같은 다음 이야기를 여는 문장(코드가 따로 붙인다).
- 존댓말, 마크다운, 이모지, 따옴표 남발.

[출력] 설명 없이 JSON만. {"strong":{"hook":"…","body":["…"]},"weak":{"hook":"…","body":["…"]}} (요청한 힘만 포함)`;

function userPrompt(g: { ilju: string; stem: string; branch: string }, powers: Power[], feedback: Partial<Record<Power, string[]>>): string {
  const prof = getIljuProfile(g.ilju);
  const branchGod = tenGodOf(g.stem, mainStemOf(g.branch));
  const lines = [
    `[이 일주의 자료] (사람 이름·생일 없음)`,
    `- 타고난 중심 글자의 기운: ${EL_EASY[stemEl(g.stem)]} 기운, 앉은 자리(아래 글자)가 만드는 속마음의 결: ${TEN_GOD_EASY[branchGod]}`,
    `- 한마디: ${prof.oneLine}`,
    `- 남이 보는 모습: ${prof.outside}`,
    `- 속마음: ${prof.inside}`,
    `- 강점: ${prof.strengths.join(" / ")}`,
    `- 약점: ${prof.weakness.join(" / ")}`,
    `- 일하는 결: ${prof.workStyle}`,
    `- 참고 한 줄들(그대로 베끼지 말고 결만 참고): ${prof.hookLines.join(" / ")}`,
    ``,
    `[요청] 아래 힘에 맞는 항목을 쓴다.`,
    ...powers.map((p) => `- ${p === "strong" ? "strong = 타고난 힘이 센 편(스스로 밀고 가는 쪽)" : "weak = 타고난 힘이 약한 편(주변·사람·상황의 도움에 기대는 쪽)"}`),
  ];
  for (const p of powers) {
    const f = feedback[p];
    if (f?.length) lines.push(``, `[${p} 직전 시도의 문제 — 이 문제를 고쳐서 다시 쓴다]`, ...f.map((x) => `- ${x}`));
  }
  return lines.join("\n");
}

type Usage = { input: number; output: number; cacheW: number; cacheR: number };

async function callModel(user: string): Promise<{ text: string; usage: Usage }> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY ?? "", "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: MAX_TOKENS, system: SYSTEM, messages: [{ role: "user", content: user }] }),
  });
  if (!res.ok) throw new Error(`anthropic ${res.status}: ${(await res.text().catch(() => "")).slice(0, 160)}`);
  const data = (await res.json()) as { content?: { type: string; text?: string }[]; usage?: Record<string, number> };
  const text = (data.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
  const u = data.usage ?? {};
  return { text, usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheW: u.cache_creation_input_tokens ?? 0, cacheR: u.cache_read_input_tokens ?? 0 } };
}

function parseEntries(text: string): Partial<Record<Power, BankEntry>> {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b < a) return {};
  try {
    const j = JSON.parse(text.slice(a, b + 1)) as Partial<Record<Power, { hook?: unknown; body?: unknown }>>;
    const out: Partial<Record<Power, BankEntry>> = {};
    for (const p of ["strong", "weak"] as Power[]) {
      const e = j[p];
      if (e && typeof e.hook === "string" && Array.isArray(e.body) && e.body.every((x) => typeof x === "string")) {
        out[p] = { hook: e.hook.trim(), body: (e.body as string[]).map((x) => x.trim()).filter(Boolean) };
      }
    }
    return out;
  } catch {
    return {};
  }
}

const costOf = (u: Usage) => estimateUsd({ model: MODEL, inputTokens: u.input, outputTokens: u.output, cacheCreationInputTokens: u.cacheW, cacheReadInputTokens: u.cacheR });

async function main() {
  const outPath = arg("--out") ?? path.join(ROOT, "src/config/first-words-bank.json");
  const bank: BankFile = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, "utf8")) : {};
  const only = arg("--only")?.split(",").map((s) => s.trim()).filter(Boolean);
  const list = allIlju().filter((g) => !only || only.includes(g.ilju));
  const budget = Number(arg("--budget") ?? 3);

  if (process.argv.includes("--audit")) {
    let bad = 0;
    for (const [ilju, row] of Object.entries(bank)) for (const p of ["strong", "weak"] as Power[]) {
      const e = row[p];
      if (!e) continue;
      const iss = auditBankEntry(e);
      if (iss.length) { bad++; console.log(`${ilju}/${p}: ${iss.map((i) => i.code).join(", ")}`); }
    }
    console.log(`감사 완료: 항목 ${Object.values(bank).reduce((n, r) => n + Object.keys(r).length, 0)}개, 문제 있는 항목 ${bad}개`);
    return;
  }

  const todo = list.filter((g) => !bank[g.ilju]?.strong || !bank[g.ilju]?.weak);
  const estOne = estimateUsd({ model: MODEL, inputTokens: EST_IN, outputTokens: EST_OUT });
  const est = estOne * todo.length * 1.25; // 다시 만들기 25% 여유
  console.log(`대상 일주 ${todo.length}개 / 호출 약 ${todo.length}회(+다시 만들기) / 모델 ${MODEL} / 호출당 약 $${estOne.toFixed(4)} / 예상 총 약 $${est.toFixed(2)} (상한 $${budget})`);
  if (!process.argv.includes("--confirm")) {
    console.log("실제 호출은 --confirm을 붙여야 한다. (지금은 AI 0회)");
    return;
  }
  if (est > budget * 1.5) throw new Error("예상 비용이 예산을 크게 넘는다. 멈춘다.");
  loadEnv();
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY 없음");

  let spent = 0;
  let calls = 0;
  const flagged: string[] = [];
  for (const g of todo) {
    let powers: Power[] = (["strong", "weak"] as Power[]).filter((p) => !bank[g.ilju]?.[p]);
    const feedback: Partial<Record<Power, string[]>> = {};
    for (let attempt = 0; attempt <= MAX_REGEN && powers.length; attempt++) {
      if (spent + estOne > budget) {
        console.log(`예산 도달($${spent.toFixed(3)}) — 멈춘다. 저장된 항목까지만 유지.`);
        fs.writeFileSync(outPath, JSON.stringify(bank, null, 2) + "\n", "utf8");
        console.log(`호출 ${calls}회 / 실측 $${spent.toFixed(3)}`);
        return;
      }
      const r = await callModel(userPrompt(g, powers, feedback));
      calls++;
      spent += costOf(r.usage);
      const got = parseEntries(r.text);
      const next: Power[] = [];
      for (const p of powers) {
        const e = got[p];
        const iss = e ? auditBankEntry(e) : [{ code: "형식", sentence: "JSON 형식이 맞지 않음" }];
        if (e && !iss.length) {
          bank[g.ilju] = { ...(bank[g.ilju] ?? {}), [p]: e };
          fs.writeFileSync(outPath, JSON.stringify(bank, null, 2) + "\n", "utf8"); // 항목마다 바로 저장(끊겨도 이어 하기)
        } else {
          feedback[p] = iss.slice(0, 6).map((i) => `${i.code}: ${i.sentence.slice(0, 60)}`);
          console.log(`  [${g.ilju}/${p}] 감사 걸림: ${feedback[p]!.map((x) => x.slice(0, 40)).join(" | ")}`);
          next.push(p);
          if (attempt === MAX_REGEN) flagged.push(`${g.ilju}/${p}`);
        }
      }
      powers = next;
    }
    fs.writeFileSync(outPath, JSON.stringify(bank, null, 2) + "\n", "utf8");
    console.log(`${g.ilju} 완료 (누적 호출 ${calls}회, $${spent.toFixed(3)})`);
  }
  console.log(`끝: 호출 ${calls}회 / 실측 $${spent.toFixed(3)} / 감사 통과 못 한 항목 ${flagged.length}개 ${flagged.join(", ")}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : "error");
  process.exit(1);
});
