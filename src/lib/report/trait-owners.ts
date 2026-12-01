/**
 * 성격 특성의 담당 장, 겹치는 장의 경계, 오행 뜻 표. 순수 함수(AI 호출 없음).
 * 같은 특성을 여러 장이 길게 설명하는 반복을 막는다.
 */
import type { ChapterId } from "../saju/analysis";
import type { ChartFacts } from "../saju/compute";

export type TraitKey = "carry" | "swallow" | "hurt" | "rules" | "talentMoney";

export const TRAITS: Record<TraitKey, { label: string; owner: ChapterId; re: RegExp }> = {
  carry: { label: "혼자 짊어지고 도움을 못 청하는 습관", owner: "people", re: /혼자\s*(?:다\s*)?(?:짊어|떠안|버티|감당|안고)|도움을?\s*(?:잘\s*)?못\s*청|도움\s*청하는\s*걸\s*어려워/ },
  swallow: { label: "하고 싶은 말을 삼켰다가 한꺼번에 터뜨리는 습관", owner: "career", re: /(?:말|하고\s*싶은\s*말)[^.\n]{0,12}(?:삼키|꾹\s*참|꾹\s*눌)|한꺼번에\s*터|터뜨리/ },
  hurt: { label: "서운함을 쌓아 두는 습관", owner: "love", re: /서운(?:함|한\s*(?:마음|걸|거))[^.\n]{0,12}(?:쌓|삼키|참|말\s*못)|(?:쌓|삼킨)[^.\n]{0,8}서운/ },
  rules: { label: "규칙을 지키는 반듯함", owner: "myeongsik", re: /규칙[^.\n]{0,10}(?:반듯|지키|중시|따르)|반듯(?:하|한|함)|원칙을?\s*지키/ },
  talentMoney: { label: "재주가 돈이 되는 구조", owner: "money", re: /재주[^.\n]{0,16}(?:돈이|수입|벌이|돈으로)|(?:재능|재주)[^.\n]{0,10}밖에\s*(?:내놓|꺼내)/ },
};

const CHAPTER_NAME: Partial<Record<ChapterId, string>> = {
  myeongsik: "사주명식풀이",
  money: "재물운",
  career: "직업·성취운",
  love: "연애운",
  marriage: "결혼·가정운",
  people: "인간관계",
};

/** 연애·결혼 장의 이름은 결혼 여부에 따라 달라진다 */
function nameOf(ch: ChapterId, married: boolean): string {
  if (ch === "love") return married ? "부부 애정운" : "연애운";
  if (ch === "marriage") return married ? "부부·가정운" : "결혼·가정운";
  return CHAPTER_NAME[ch] ?? ch;
}

/** 장마다 넘기는 담당 장 안내 + 겹치는 장의 경계 */
export function traitBlockForPrompt(chart: ChartFacts, chapters: ChapterId[]): string[] {
  const married = chart.maritalStatus === "married";
  const lines: string[] = [];
  for (const ch of chapters) {
    if (ch === "intro" || ch === "threeYears" || ch === "daewoon" || ch === "gaewoon" || ch === "futureLetters") {
      if (ch === "intro") lines.push("", "[특성 담당 — intro]", "- 성격 특성은 이 장에서 예고만 한다(한 문장). 특성별 설명은 담당 장이 한다.");
      continue;
    }
    const others = (Object.keys(TRAITS) as TraitKey[]).filter((k) => TRAITS[k].owner !== ch);
    if (others.length) {
      lines.push(
        "",
        `[특성 담당 — ${ch}]`,
        ...others.map((k) => `- 특성 '${TRAITS[k].label}': ${nameOf(TRAITS[k].owner, married)}에서 다룬다. 이 장에서는 설명하지 말고, 필요하면 이 장의 장면 1문장으로만 쓴다.`),
      );
    }
    const mine = (Object.keys(TRAITS) as TraitKey[]).filter((k) => TRAITS[k].owner === ch);
    if (mine.length) lines.push(`- 이 장이 담당하는 특성: ${mine.map((k) => TRAITS[k].label).join(" · ")} (여기서 충분히 풀어 쓴다)`);
    const b = BOUNDARY[ch];
    if (b) lines.push(`- 경계: ${b(married)}`);
  }
  return lines;
}

const BOUNDARY: Partial<Record<ChapterId, (married: boolean) => string>> = {
  money: () => "재물운은 돈의 흐름·관리·수입원만. 역할·성과·윗사람·이직은 직업·성취운이 맡는다.",
  career: () => "직업·성취운은 역할·성과·윗사람·이직만. 돈의 흐름·관리·수입원은 재물운이 맡는다.",
  love: (m) => (m ? "부부 애정운은 감정·표현·설렘만. 구조·재정·양가·자녀는 부부·가정운이 맡는다." : "연애운은 끌림·만남만. 배우자상·시기·가정은 결혼·가정운이 맡는다."),
  marriage: (m) => (m ? "부부·가정운은 구조·재정·양가·자녀만. 감정·표현·설렘은 부부 애정운이 맡는다." : "결혼·가정운은 배우자상·시기·가정만. 끌림·만남은 연애운이 맡는다."),
};

/** 이 사주 기준 오행 → 뜻 표(일간 오행 기준). 본문에서 오행에 다른 뜻을 붙이지 않는다 */
const EL_KO = ["나무", "불", "흙", "쇠", "물"] as const; // 목화토금수 순
const EL_IDX: Record<string, number> = { 목: 0, 화: 1, 토: 2, 금: 3, 수: 4, 木: 0, 火: 1, 土: 2, 金: 3, 水: 4 };
const MEANING: [string, string[]][] = [
  ["나·내 편", ["내 편"]],
  ["재주·표현", ["재주", "표현"]],
  ["돈", ["돈"]],
  ["책임", ["책임"]],
  ["도움·배움", ["도움", "배움"]],
];

/** 일간 오행 인덱스 → [내 편, 재주·표현, 돈, 책임, 도움·배움]에 해당하는 오행 */
export function elementMeaning(chart: ChartFacts): { element: string; meaning: string; words: string[] }[] {
  const d = EL_IDX[String(chart.dayMaster?.element ?? "")];
  if (d == null) return [];
  // 오행 상생: 목→화→토→금→수→목. 내가 낳는 것(식상)=d+1, 내가 극하는 것(재성)=d+2, 나를 극하는 것(관성)=d+3, 나를 낳는 것(인성)=d+4
  const idx = [d, (d + 1) % 5, (d + 2) % 5, (d + 3) % 5, (d + 4) % 5];
  return idx.map((e, i) => ({ element: EL_KO[e], meaning: MEANING[i][0], words: MEANING[i][1] }));
}

export function elementMeaningBlock(chart: ChartFacts): string[] {
  const t = elementMeaning(chart);
  if (!t.length) return [];
  return ["", "[오행 뜻 표 — 이 사주 기준. 오행에 이 표와 다른 뜻을 붙이지 않는다]", `- ${t.map((x) => `${x.element}=${x.meaning}`).join(" · ")}`];
}

/** 본문이 오행에 표와 다른 뜻을 붙인 곳("흙 기운은 돈…") */
export function elementMeaningViolations(chart: ChartFacts, text: string): { snippet: string; element: string; word: string }[] {
  const table = elementMeaning(chart);
  if (!table.length) return [];
  const out: { snippet: string; element: string; word: string }[] = [];
  const allWords = table.flatMap((x) => x.words);
  const re = new RegExp(String.raw`(나무|불|흙|쇠|물)(?:의)?\s*기운(?:은|는|이|가)?\s*(?:크게\s*|바로\s*|곧\s*)?([^.,\n]{0,8}?)(${allWords.join("|")})`, "g");
  for (const m of text.matchAll(re)) {
    const el = table.find((x) => x.element === m[1]);
    // 접속어가 끼면(…해서 돈) 다른 절이라 건너뛴다
    if (/서|고|며|지만|는데|면|와|과/.test(m[2])) continue;
    if (el && !el.words.includes(m[3])) out.push({ snippet: m[0], element: m[1], word: m[3] });
  }
  return out;
}

/** 같은 문장 수를 센다: 특성 키워드가 든 문장 개수 */
export function traitSentenceCount(md: string, re: RegExp): number {
  let n = 0;
  for (const line of md.split("\n")) {
    if (!line.trim() || /^\s*(?:#|📜|✅|-\s)/.test(line)) continue;
    for (const s of line.split(/(?<=[.!?])\s+/)) if (re.test(s)) n++;
  }
  return n;
}
