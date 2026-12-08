/**
 * 첫마디 문장 은행(src/config/first-words-bank.json) 생성 — 한 번만 돌리는 도구. 방문자 화면에서는 AI를 부르지 않는다.
 * 60 일주 = 60개(2026-12-07: 신강·신약으로 나누지 않는다). 일주마다 Sonnet 1회, 감사에 걸린 항목만 다시 만든다.
 * 앞에 붙는 고정 멘트("우선 너의 타고난 기질부터 짚어보자.")는 코드가 붙이므로 쓰지 않는다.
 *
 *   npx tsx scripts/build-first-words-bank.ts                      계획·예상 비용만 출력(AI 0회)
 *   npx tsx scripts/build-first-words-bank.ts --confirm --budget 1.2 [--only 갑자,을축] [--out 파일] [--ref 참고 파일]
 *   npx tsx scripts/build-first-words-bank.ts --audit               저장된 은행을 감사만(AI 0회)
 *   --redo: 이미 있는 항목도 새로 만든다(새 글이 감사를 통과할 때만 바꾸고, 실패하면 기존 글을 둔다)
 *
 * --ref: 예전 120개 파일(일주 → {strong, weak}). 있으면 두 글의 공통 핵심을 재료로 준다.
 * 키는 .env.local에서 읽기만 하고 출력하지 않는다. 사람 정보는 쓰지 않는다(일주 성향 자료만 입력).
 */
import fs from "node:fs";
import path from "node:path";
import { estimateUsd } from "../src/lib/report-v2/pricing";
import { auditBankEntry, type BankEntry, type BankFile } from "../src/lib/saju/first-words-bank";
import { getIljuProfile } from "../src/lib/saju/ilju";
import { BRANCH_KO, BRANCHES, STEM_KO, STEMS, TEN_GOD_EASY, mainStemOf, tenGodOf, stemEl, EL_EASY } from "../src/lib/saju/analysis/tables";

const ROOT = path.resolve(__dirname, "..");
const MODEL = "claude-sonnet-5-5" as const;
const EST_IN = 2200;
const EST_OUT = 900;
const MAX_TOKENS = 1800;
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

const STYLE_SAMPLE = `너는 사람을 쉽게 믿지 않지만, 한번 믿기 시작하면 오래 지켜 주는 사람이야. 문제는 실망했을 때야. 그 자리에서는 괜찮다고 해 놓고, 다음부터는 조용히 거리를 두지. 상대는 아무 일도 없다고 생각하는데 네 마음속에서는 이미 관계가 한 단계 내려가 있는 거야. 네가 냉정해서가 아니야. 신뢰를 너무 중요하게 생각하니까, 그 기준이 깨졌을 때 다시 기회를 주는 데 인색해지는 거지.`;

const SYSTEM = `너는 ‘혜안아씨’다. 한 번 본 사람의 속을 알아채는 젊은 명리가이고, 반말로 다정하지만 단호하게 말한다.
결제 직전 화면에서 처음 만난 사람에게 보여 줄 "첫마디"를 쓴다. 읽는 사람이 "이거 내 얘기인데?" 하고 뜨끔해야 한다. 조심스러운 상담가가 아니라 속을 꿰뚫어 보는 아씨처럼, 결론을 단정해서 말한다.
이 글 맨 앞에는 코드가 "우선 너의 타고난 기질부터 짚어보자."를 붙인다. 그 말을 되풀이하지 말고, 첫 문장은 바로 이 사람의 기질을 말한다.

[가장 중요한 것: 문장이 이어지는 한 편의 글]
- 사실을 나열하지 않는다. 앞 문장의 끝이 다음 문장의 시작을 불러오는 하나의 흐름이다.
- 흐름: ① 이 일주의 핵심 성향을 단정해서 말한다 → ② 그 성향이 드러나는 구체적인 생활 장면 → ③ 남들은 모르는 속마음(겉과 다른 반전) → ④ 그 버릇이 되풀이될 때 치르는 대가(관계·일에서 생기는 일) → ⑤ 아씨의 날카로운 한마디(감싸 주되 봐주지 않는다).
- 누구에게나 맞는 장점을 늘어놓지 않는다. 이 일주만의 강점 하나와 그 강점이 만드는 약점을 함께 보여 준다. 약점은 본인이 인정하기 싫을 만큼 정확하게 짚는다.
- 문장 사이에 "그래서·그런데·그러다·예를 들어·그럴수록" 같은 이어 주는 말을 자연스럽게 쓴다(문장마다 억지로 붙이지는 않는다).
- 아래 예시처럼 쓴다(이 일주의 글이 아니라 문체·연결의 본보기다. 내용을 베끼지 않는다).
"""${STYLE_SAMPLE}"""

[형식]
- hook: 한 줄(20~45자). 읽는 순간 찔리는 말. 본문과 같은 말을 되풀이하지 않는다.
- body: 5~7문장 배열. 문장은 짧게, 일상 장면의 말로. 이 일주만의 구체적인 버릇을 쓴다. 누구에게나 맞는 말은 쓰지 않는다.
- 강하다/약하다, 힘이 세다/약하다 같은 말은 쓰지 않는다. 밀고 가는 사람이든 기대는 사람이든 이 일주의 핵심 기질 하나로 쓴다.
- "~수 있어·~기 쉬워·~일지도 몰라·~편이야" 같은 완곡한 끝맺음은 body 전체에서 한 문장 이하로 쓴다. 나머지는 "~해·~야·~지·~하잖아·~거야"처럼 확신 있게 말한다.

[금지]
- "네 일주는 ○○일주야" 같은 일주 소개. 일주·사주·팔자·오행·십신 같은 전문어 일체.
- "내 편" 이야기, "돈 기운이 거의 없어"·"흙 기운이 하나도 없어" 같은 기운 개수 이야기.
- 본문 첫 문장을 "겉과 속", "온도 차", "간격", "먼저", "우선", "무엇보다"로 시작하는 것.
- "받아들이다·찾아내다"가 아닌 곳에서 아내·남편·아들·딸·자녀·배우자 같은 말(혼인·자녀 전제).
- 지난 해·나이 시점의 사건, 건강·병·사고 이야기, 결혼·재물에 대한 단정 예언.
- "반드시·무조건·100%·틀림없이".
- 문장을 "…하고." "…해서." 처럼 연결 어미로 끝내는 것.
- "진짜 이야기는 여기서부터" 같은 다음 이야기를 여는 문장(코드가 따로 붙인다).
- 존댓말, 마크다운, 이모지, 따옴표 남발.

[출력] 설명 없이 JSON만. {"hook":"…","body":["…"]}`;

type Ref = Record<string, { strong?: BankEntry; weak?: BankEntry }>;

function userPrompt(g: { ilju: string; stem: string; branch: string }, ref: Ref, feedback: string[]): string {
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
  ];
  const r = ref[g.ilju];
  if (r?.strong || r?.weak) {
    lines.push(``, `[예전에 두 갈래로 쓴 글(사람이 읽고 고친 것)] 두 글에 공통으로 흐르는 핵심 기질을 뽑아 하나의 글로 합친다. 문장을 그대로 이어 붙이지 말고, 연결되는 한 편으로 새로 쓴다.`);
    if (r.strong) lines.push(`- 가 [한 줄] ${r.strong.hook}`, `  [본문] ${r.strong.body.join(" ")}`);
    if (r.weak) lines.push(`- 나 [한 줄] ${r.weak.hook}`, `  [본문] ${r.weak.body.join(" ")}`);
  }
  lines.push(``, `[요청] 이 일주의 첫마디 하나를 쓴다.`);
  if (feedback.length) lines.push(``, `[직전 시도의 문제 — 이 문제를 고쳐서 다시 쓴다]`, ...feedback.map((x) => `- ${x}`));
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

function parseEntry(text: string): BankEntry | null {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b < a) return null;
  try {
    const j = JSON.parse(text.slice(a, b + 1)) as { hook?: unknown; body?: unknown };
    if (typeof j.hook === "string" && Array.isArray(j.body) && j.body.every((x) => typeof x === "string")) {
      return { hook: j.hook.trim(), body: (j.body as string[]).map((x) => x.trim()).filter(Boolean) };
    }
  } catch {
    /* 형식 오류 */
  }
  return null;
}

const costOf = (u: Usage) => estimateUsd({ model: MODEL, inputTokens: u.input, outputTokens: u.output, cacheCreationInputTokens: u.cacheW, cacheReadInputTokens: u.cacheR });

const save = (outPath: string, bank: BankFile) => fs.writeFileSync(outPath, JSON.stringify(bank, null, 2) + "\n", "utf8");

async function main() {
  const outPath = arg("--out") ?? path.join(ROOT, "src/config/first-words-bank.json");
  const refPath = arg("--ref") ?? path.join(ROOT, "docs/compare/first-words-bank-120-backup.json");
  const bank: BankFile = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, "utf8")) : {};
  const ref: Ref = fs.existsSync(refPath) ? JSON.parse(fs.readFileSync(refPath, "utf8")) : {};
  const only = arg("--only")?.split(",").map((s) => s.trim()).filter(Boolean);
  const list = allIlju().filter((g) => !only || only.includes(g.ilju));
  const budget = Number(arg("--budget") ?? 1.2);

  if (process.argv.includes("--audit")) {
    let bad = 0;
    for (const [ilju, e] of Object.entries(bank)) {
      const iss = auditBankEntry(e);
      if (iss.length) { bad++; console.log(`${ilju}: ${iss.map((i) => i.code).join(", ")}`); }
    }
    console.log(`감사 완료: 항목 ${Object.keys(bank).length}개, 문제 있는 항목 ${bad}개`);
    return;
  }

  // 옛 구조(strong/weak)가 남아 있으면 새로 만들어야 하는 항목으로 본다
  const isNew = (e: unknown): e is BankEntry => !!e && typeof (e as BankEntry).hook === "string" && Array.isArray((e as BankEntry).body);
  const redo = process.argv.includes("--redo");
  const todo = redo ? list : list.filter((g) => !isNew(bank[g.ilju]));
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

  // 새 구조로 옮기는 중이면 옛 항목은 자리만 비운다(참고 자료는 ref 파일에 있다)
  if (!redo) for (const g of todo) delete bank[g.ilju];

  let spent = 0;
  let calls = 0;
  const flagged: string[] = [];
  for (const g of todo) {
    let feedback: string[] = [];
    let done = false;
    for (let attempt = 0; attempt <= MAX_REGEN && !done; attempt++) {
      if (spent + estOne > budget) {
        console.log(`예산 도달($${spent.toFixed(3)}) — 멈춘다. 저장된 항목까지만 유지.`);
        console.log(`호출 ${calls}회 / 실측 $${spent.toFixed(3)}`);
        return;
      }
      const r = await callModel(userPrompt(g, ref, feedback));
      calls++;
      spent += costOf(r.usage);
      const e = parseEntry(r.text);
      const iss = e ? auditBankEntry(e) : [{ code: "형식", sentence: "JSON 형식이 맞지 않음" }];
      if (e && !iss.length) {
        bank[g.ilju] = e;
        save(outPath, bank); // 항목마다 바로 저장(끊겨도 이어 하기)
        done = true;
      } else {
        feedback = iss.slice(0, 6).map((i) => `${i.code}: ${i.sentence.slice(0, 60)}`);
        console.log(`  [${g.ilju}] 감사 걸림: ${feedback.map((x) => x.slice(0, 40)).join(" | ")}`);
        if (attempt === MAX_REGEN) flagged.push(g.ilju);
      }
    }
    console.log(`${g.ilju} ${done ? "완료" : "실패"} (누적 호출 ${calls}회, $${spent.toFixed(3)})`);
  }
  console.log(`끝: 호출 ${calls}회 / 실측 $${spent.toFixed(3)} / 감사 통과 못 한 항목 ${flagged.length}개 ${flagged.join(", ")}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : "error");
  process.exit(1);
});
