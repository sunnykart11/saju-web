/**
 * 첫마디 문장 은행. 60 일주 = 60개(강약으로 나누지 않는다, 2026-12-07)를 미리 만들어 두고
 * 방문자에게는 일주로 꺼내 보여 준다(방문자당 AI 0회). 본문 맨 앞의 고정 멘트(FIXED_LEAD)는 코드가 붙인다. 데이터는 사람이 읽고 고칠 수 있는 JSON.
 * 다리(bridge, 노란 마지막 문장)는 코드가 고민 분야(질문이 있으면 "네가 물어본 것")로 만든다. 신년 흐름은 말하지 않는다(리포트에서 AI가 푼다).
 */
import bankJson from "../../config/first-words-bank.json";
import type { ChartFacts } from "./compute";

export type BankEntry = { hook: string; body: string[] };
export type BankFile = Record<string, BankEntry>;

/** 첫마디 본문 맨 앞에 모든 사람에게 같은 말로 붙는 고정 멘트(코드가 붙이며 은행에는 없다) */
export const FIXED_LEAD = "우선 너의 타고난 기질부터 짚어보자.";

const bank = bankJson as BankFile;

/** 일주(한글)로 은행 항목을 꺼낸다. 60 일주가 모두 있다(테스트가 지킨다) */
export function bankEntryOf(chart: Pick<ChartFacts, "ilju">): BankEntry {
  const e = bank[chart.ilju];
  if (!e) throw new Error(`first-words bank missing: ${chart.ilju}`);
  return e;
}

// ───────── 은행 점검(생성 스크립트와 테스트가 같이 쓴다) ─────────
type BankIssue = { code: string; sentence: string };

const FORBIDDEN: { code: string; re: RegExp }[] = [
  { code: "일주 소개", re: /네\s*일주는|[가-힣]{2}일주(?:야|인|라)|일주\s*이름/ },
  { code: "내 편 이야기", re: /내\s*편/ },
  { code: "지난해 사건", re: /(?:20\d\d|19\d\d)\s*년|작년|지난해|재작년|\d{1,2}\s*(?:살|세)\s*(?:때|무렵|에)/ },
  { code: "건강 이야기", re: /건강|병원|아프|아팠|질병|수술|(?<![가-힣])암(?:에|이|을|으로)?(?![가-힣])|사고(?!방식|력)|죽/ },
  { code: "확정 예측", re: /반드시|100\s*%|무조건|틀림없이|결혼하게|결혼할 거|부자가|큰돈을 (?:벌|번)|돈방석|성공할 거/ },
  { code: "혼인·자녀 전제", re: /남편|(?<![가-힣])아내|배우자|남자친구|여자친구|애인이|연인이|자녀|아이가|아이를|(?<![가-힣])아들|(?<![가-힣])딸(?![가-힣])|엄마가|아빠가|결혼했|이혼|사별|부모님이/ },
  { code: "전문어", re: /신강|신약|오행|십신|일간|사주|명식|팔자/ },
];

/** "…반드시 해야 하는 일은 같지 않아"처럼 부정으로 끝나는 문장은 확정 예측이 아니다 */
const NEGATED_END = /(?:않아|않지|아니야|아니지|아니다|못해)[.!?]*$/;

/** 한 항목의 문제 목록. 비어 있으면 통과 */
export function auditBankEntry(e: BankEntry): BankIssue[] {
  const out: BankIssue[] = [];
  if (!e.hook || e.hook.length < 8 || e.hook.length > 70) out.push({ code: "한 줄 길이", sentence: e.hook });
  if (e.body.length < 5 || e.body.length > 8) out.push({ code: "본문 문장 수", sentence: `${e.body.length}문장` });
  for (const s of [e.hook, ...e.body]) {
    for (const f of FORBIDDEN) if (f.re.test(s) && !(f.code === "확정 예측" && NEGATED_END.test(s))) out.push({ code: f.code, sentence: s });
    if (/[{}<>#*]|\bundefined\b/.test(s)) out.push({ code: "표식", sentence: s });
  }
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

/** 노란 마지막 문장. 질문이 있으면 질문을, 없으면 고른 고민 분야를 짚는다 */
export function bridgeOf(chart: Pick<ChartFacts, "concern" | "question" | "yearRoles">): string {
  const lead = `근데 진짜 이야기는 여기서부터야. 네 ${chart.yearRoles.main}년,`;
  if (chart.question && chart.question.trim()) return `${lead} 특히 네가 물어본 것 말이야…`;
  const c = CONCERN_PHRASE[chart.concern] ?? "앞으로의 방향";
  return `${lead} 특히 네가 신경 쓰는 ${topic(c)} 말이야…`;
}

/** 결제 후 첫마디 장 맨 앞에 그대로 붙는 글: 화면에 보인 고정 멘트 + 본문(한 줄 hook 제외) + 다리 문장 */
export function introPrefixOf(chart: Pick<ChartFacts, "ilju" | "concern" | "question" | "yearRoles">): string {
  return `${FIXED_LEAD} ${bankEntryOf(chart).body.join(" ")} ${bridgeOf(chart)}`;
}
