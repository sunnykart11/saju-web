/**
 * 첫마디 문장 은행(PREVIEW_MODE=bank, 기본). 60 일주 × 타고난 힘(센 편·약한 편) = 120개를 미리 만들어 두고
 * 방문자에게는 일주+힘으로 꺼내 보여 준다(방문자당 AI 0회). 데이터는 사람이 읽고 고칠 수 있는 JSON.
 * 다리(bridge, 노란 마지막 문장)는 코드가 신년 흐름·고민 분야로 만든다.
 */
import bankJson from "../../config/first-words-bank.json";
import { BODY_JARGON, HONORIFIC_LEAK, INTERNAL_NAME_LEAK } from "../ai/forbidden-phrases";
import { findBrokenSentences, findOrdinalGaps } from "../report/broken-sentence";
import { analysisOf } from "./analysis/chart-analysis";
import { fieldLabel } from "./analysis/fields";
import { yearDirectionsOf } from "../report/year-tone";
import { childPremise, classifyQuestion, type QuestionType } from "../report/question-type";
import type { ChartFacts } from "./compute";

export type Power = "strong" | "weak";
export type BankEntry = { hook: string; body: string[] };
export type BankFile = Record<string, Partial<Record<Power, BankEntry>>>;

const bank = bankJson as BankFile;

export function powerOf(chart: ChartFacts): Power {
  return analysisOf(chart).strength.verdict === "신강" ? "strong" : "weak";
}

/** 일주(한글)+힘으로 은행 항목을 꺼낸다. 없으면 null(호출하는 쪽이 코드 모드로 돌아간다) */
export function bankEntryOf(chart: ChartFacts): BankEntry | null {
  const row = bank[chart.ilju];
  return row?.[powerOf(chart)] ?? null;
}

/** PREVIEW_MODE: bank(기본, 문장 은행) | code(예전 사실표 문장, 비상용). 은행에 항목이 없으면 code로 돌아간다 */
export function previewMode(): "bank" | "code" {
  return process.env.PREVIEW_MODE === "code" ? "code" : "bank";
}

export function bankSize(file: BankFile = bank): number {
  return Object.values(file).reduce((n, r) => n + (r.strong ? 1 : 0) + (r.weak ? 1 : 0), 0);
}

// ───────── 감사(생성 스크립트와 테스트가 같이 쓴다) ─────────
export type BankIssue = { code: string; sentence: string };

const FORBIDDEN: { code: string; re: RegExp }[] = [
  { code: "일주 소개", re: /네\s*일주는|[가-힣]{2}일주(?:야|인|라)|일주\s*이름/ },
  { code: "내 편 이야기", re: /내\s*편/ },
  { code: "오행 개수 이야기", re: /(?:돈|흙|불|물|쇠|나무)\s*기운(?:이|은|도)?\s*(?:거의|하나도|많|적|없|넘|부족|강|약)|(?:돈|흙|불|물|쇠|나무)\s*기운이/ },
  { code: "지난해 사건", re: /(?:20\d\d|19\d\d)\s*년|작년|지난해|재작년|\d{1,2}\s*(?:살|세)\s*(?:때|무렵|에)/ },
  { code: "건강 이야기", re: /건강|병원|아프|아팠|질병|수술|암|사고|죽/ },
  { code: "확정 예측", re: /반드시|100\s*%|무조건|틀림없이|결혼하게|결혼할 거|부자가|큰돈을 (?:벌|번)|돈방석|성공할 거/ },
  { code: "혼인·자녀 전제", re: /남편|(?<![가-힣])아내|배우자|남자친구|여자친구|애인이|연인이|자녀|아이가|아이를|(?<![가-힣])아들|딸\b|엄마가|아빠가|결혼했|이혼|사별|부모님이/ },
  { code: "점수·내부 말", re: /점수|신강|신약|오행|십신|일간|사주|명식|팔자/ },
];

/** "…반드시 해야 하는 일은 같지 않아"처럼 부정으로 끝나는 문장은 확정 예측이 아니다 */
const NEGATED_END = /(?:않아|않지|아니야|아니지|아니다|못해)[.!?]*$/;
const BAD_FIRST = /^(?:겉과\s*속|온도\s*차|간격)/;

function bigrams(s: string): Set<string> {
  const t = s.replace(/[^가-힣0-9]/g, "");
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
}
function overlap(a: string, b: string): number {
  const x = bigrams(a);
  const y = bigrams(b);
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const g of x) if (y.has(g)) n++;
  return n / Math.min(x.size, y.size);
}

/** 한 항목의 문제 목록. 비어 있으면 통과 */
export function auditBankEntry(e: BankEntry): BankIssue[] {
  const out: BankIssue[] = [];
  const all = [e.hook, ...e.body];
  if (!e.hook || e.hook.length < 8 || e.hook.length > 70) out.push({ code: "한 줄 길이", sentence: e.hook });
  if (e.body.length < 6 || e.body.length > 8) out.push({ code: "본문 문장 수", sentence: `${e.body.length}문장` });
  if (e.body[0] && BAD_FIRST.test(e.body[0].trim())) out.push({ code: "금지 첫머리", sentence: e.body[0] });
  for (const s of all) {
    for (const f of FORBIDDEN) if (f.re.test(s) && !(f.code === "확정 예측" && NEGATED_END.test(s))) out.push({ code: f.code, sentence: s });
    for (const w of BODY_JARGON) if (s.includes(w)) out.push({ code: "전문어", sentence: s });
    for (const re of [...INTERNAL_NAME_LEAK, ...HONORIFIC_LEAK]) {
      re.lastIndex = 0;
      if (re.test(s)) out.push({ code: "내부 이름·존댓말", sentence: s });
    }
    if (/[{}<>#*]|\bundefined\b/.test(s)) out.push({ code: "표식", sentence: s });
  }
  // 한 줄과 본문이 서로 반복하면 안 된다
  for (const s of e.body) if (overlap(e.hook, s) >= 0.6) out.push({ code: "한 줄·본문 반복", sentence: s });
  for (let i = 0; i < e.body.length; i++)
    for (let j = i + 1; j < e.body.length; j++) if (overlap(e.body[i], e.body[j]) >= 0.7) out.push({ code: "본문 문장 반복", sentence: e.body[j] });
  // 연결 어미로 끝나는 깨진 문장("…기도 하고.")은 뒤 감사(깨진 문장)에 걸리므로 은행에서 미리 거른다
  for (const s of e.body) for (const b of findBrokenSentences(s)) out.push({ code: b.kind, sentence: b.sentence });
  for (const g of findOrdinalGaps(e.body.join(" "))) out.push({ code: "번호 표지", sentence: g.found });
  // 문장이 "처음·먼저·우선…"으로 시작하면 번호 목록의 첫 항목으로 읽혀 뒤 감사(번호 목록 건너뜀)를 건드린다
  for (const s of e.body) if (/^(?:(?:너의|네)\s+)?(?:먼저|가장\s*먼저|우선|무엇보다)/.test(s.trim())) out.push({ code: "번호처럼 읽히는 첫머리", sentence: s });
  // 진짜 이야기는 다리(코드)가 연다
  for (const s of e.body) if (/진짜 이야기/.test(s)) out.push({ code: "다리 문장 선점", sentence: s });
  return out;
}

// ───────── 다리(노란 마지막 문장) ─────────
const hasBatchim = (w: string): boolean => {
  const c = [...w.trim()].pop() ?? "";
  const code = c.charCodeAt(0);
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
};
const topic = (w: string): string => `${w}${hasBatchim(w) ? "은" : "는"}`;

const CONCERN_PHRASE: Record<string, string> = {
  돈: "돈 문제",
  사랑: "사랑",
  일: "일",
  가족: "가족 일",
  방향: "앞으로의 방향",
  건강: "몸 컨디션",
};
const QUESTION_PHRASE: Partial<Record<QuestionType, string>> = {
  career: "일",
  money: "돈 문제",
  love: "사랑",
  marriage: "사랑",
  health: "몸 컨디션",
  family: "가족 일",
  move: "움직임과 자리 문제",
  exam: "공부와 시험",
  direction: "앞으로의 방향",
};

/** 고객이 질문을 썼으면 질문 주제, 아니면 고른 고민 분야를 쉬운 말로 */
export function concernPhraseOf(chart: ChartFacts): string {
  if (chart.question && chart.question.trim()) {
    const t = classifyQuestion(chart.question, chart.concern);
    if (t === "child") return childPremise(chart) ? "아이 이야기" : "가족 일";
    return QUESTION_PHRASE[t] ?? CONCERN_PHRASE[chart.concern] ?? "앞으로의 방향";
  }
  return CONCERN_PHRASE[chart.concern] ?? "앞으로의 방향";
}

/** 신년 흐름 한 구절: 결론(좋다·나쁘다)은 말하지 않고 어느 쪽에서 움직임이 큰지만 */
export function flowPhraseOf(chart: ChartFacts): string {
  const main = chart.yearRoles.main;
  const married = chart.maritalStatus === "married";
  const d = yearDirectionsOf(chart, main);
  const up = [
    ...new Set((d?.up ?? []).filter((f) => married || f !== "child").map((f) => (!married && f === "marriage" ? "인연" : fieldLabel(f, married)))),
  ].slice(0, 2);
  return up.length ? `${up.join("·")} 쪽에서 흐름이 크게 움직이는데` : "네가 다져 둔 만큼 흐름이 움직이는데";
}

export function bridgeOf(chart: ChartFacts): string {
  const c = concernPhraseOf(chart);
  return `근데 진짜 이야기는 여기서부터야. 네 ${chart.yearRoles.main}년에는 ${flowPhraseOf(chart)}… 특히 네가 신경 쓰는 ${topic(c)} 말이야…`;
}

/** 결제 후 첫마디 장 맨 앞에 그대로 붙는 글: 화면에 보인 본문(한 줄 hook 제외) + 다리 문장. bank 모드가 아니거나 항목이 없으면 null */
export function introPrefixOf(chart: ChartFacts): string | null {
  if (previewMode() !== "bank") return null;
  const e = bankEntryOf(chart);
  return e ? `${e.body.join(" ")} ${bridgeOf(chart)}` : null;
}

/** 이어 쓴 글이 앞부분(화면에 보인 글)을 되풀이하는 문장: 이어 쓴 글의 문장 중 앞부분 문장과 같은 말이 60% 이상 겹치는 것 */
export function introRepeats(prefix: string, rest: string): string[] {
  const split = (t: string) => t.split(/(?<=[.!?…])\s+/).map((x) => x.trim()).filter((x) => x.length >= 8);
  const before = split(prefix);
  return split(rest).filter((s) => before.some((b) => overlap(b, s) >= 0.6));
}
