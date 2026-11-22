const FORBIDDEN = [/반드시\s*일어난다/g, /100%/g, /무조건\s*된다/g];

/** 내부 점수 노출 (근거 줄·본문) */
const SCORE_LEAK = [
  /점수\s*\d+/g,
  /score\s*[:=]?\s*\d+/gi,
  /\b[1-5]\s*점(?!\s*만점)/g,
  /별점\s*[1-5]/g,
];

/**
 * 미래 단정 표현 → 완화.
 * "~할 거야", "~하는 달이야" 등.
 */
const DEFINITIVE_FUTURE: { re: RegExp; to: string }[] = [
  { re: /할\s*거야/g, to: "하기 쉬워" },
  { re: /될\s*거야/g, to: "되기 쉬워" },
  { re: /오는\s*달이야/g, to: "오기 쉬운 달이야" },
  { re: /하는\s*달이야/g, to: "하기 쉬운 달이야" },
  { re: /터지는\s*달이야/g, to: "터지기 쉬운 달이야" },
  { re: /바뀌는\s*달이야/g, to: "바뀌기 쉬운 달이야" },
  { re: /맞는\s*달이야/g, to: "맞기 쉬운 달이야" },
];

export type PostprocessIssue = {
  kind: "score_leak" | "definitive_future";
  match: string;
};

/** 검사만 (치환 전). 테스트·로그용 */
export function inspectSectionIssues(markdown: string): PostprocessIssue[] {
  const issues: PostprocessIssue[] = [];
  for (const re of SCORE_LEAK) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(markdown)) !== null) {
      issues.push({ kind: "score_leak", match: m[0] });
    }
  }
  for (const { re } of DEFINITIVE_FUTURE) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(markdown)) !== null) {
      issues.push({ kind: "definitive_future", match: m[0] });
    }
  }
  return issues;
}

function stripScoreLeaks(text: string): string {
  let out = text;
  for (const re of SCORE_LEAK) {
    out = out.replace(re, "");
  }
  // 근거 줄에 남은 이중 공백·빈 꼬리 정리
  out = out.replace(/📜\s*근거:\s+/g, "📜 근거: ");
  out = out.replace(/[ \t]{2,}/g, " ");
  return out;
}

function softenDefinitiveFuture(text: string): string {
  let out = text;
  for (const { re, to } of DEFINITIVE_FUTURE) {
    out = out.replace(re, to);
  }
  return out;
}

/** 나이대 표현 치환 + 금지어·점수 노출·단정 표현 완화 (장 단위) */
export function postprocessSection(markdown: string, age: number): string {
  let text = markdown;
  if (age >= 40) {
    text = text.replaceAll("썸", "인연");
  }
  if (age >= 60) {
    text = text.replace(/부모님이(?!\s*계시다면)/g, "부모님이 계시다면");
  }
  for (const re of FORBIDDEN) {
    text = text.replace(re, "가능성이 크다");
  }
  text = stripScoreLeaks(text);
  text = softenDefinitiveFuture(text);
  return text;
}
