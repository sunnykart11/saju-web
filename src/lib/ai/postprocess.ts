import {
  BODY_JARGON,
  D_DAY_LEAK,
  DEFINITIVE_FUTURE,
  DEFINITIVE_REVIEW,
  ELEMENT_HANJA,
  HONORIFIC_LEAK,
  META_RULE_LEAK,
  SCORE_LEAK,
  type StyleIssue,
} from "./forbidden-phrases";
import { nameWithAYa } from "../saju/name";

const FORBIDDEN = [/반드시\s*일어난다/g, /100%/g, /무조건\s*된다/g];

function isDevLog(): boolean {
  return process.env.NODE_ENV !== "production";
}

/** 근거 줄은 검사에서 제외 */
export function splitEvidenceLines(markdown: string): { body: string; evidence: string[] } {
  const evidence: string[] = [];
  const bodyLines: string[] = [];
  for (const line of markdown.split("\n")) {
    if (/^\s*📜\s*근거/.test(line)) evidence.push(line);
    else bodyLines.push(line);
  }
  return { body: bodyLines.join("\n"), evidence };
}

function scanRes(line: string, lineNo: number, kind: StyleIssue["kind"], res: RegExp[]): StyleIssue[] {
  const out: StyleIssue[] = [];
  for (const re of res) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      out.push({ kind, match: m[0], line: lineNo });
    }
  }
  return out;
}

/** 본문만 검사 (근거 줄 제외). */
export function inspectSectionIssues(
  markdown: string,
  opts?: { name?: string },
): StyleIssue[] {
  const { body } = splitEvidenceLines(markdown);
  const issues: StyleIssue[] = [];
  const lines = body.split("\n");

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    for (const term of BODY_JARGON) {
      if (line.includes(term)) {
        issues.push({ kind: "body_jargon", match: term, line: lineNo });
      }
    }
    ELEMENT_HANJA.lastIndex = 0;
    let em: RegExpExecArray | null;
    while ((em = ELEMENT_HANJA.exec(line)) !== null) {
      issues.push({ kind: "element_hanja", match: em[0], line: lineNo });
    }
    issues.push(...scanRes(line, lineNo, "score_leak", SCORE_LEAK));
    issues.push(...scanRes(line, lineNo, "d_day", D_DAY_LEAK));
    issues.push(...scanRes(line, lineNo, "definitive_review", DEFINITIVE_REVIEW));
    issues.push(...scanRes(line, lineNo, "definitive_future", DEFINITIVE_FUTURE));
    issues.push(...scanRes(line, lineNo, "honorific", HONORIFIC_LEAK));
    issues.push(...scanRes(line, lineNo, "meta_rule", META_RULE_LEAK));
  });

  if (opts?.name?.trim()) {
    const vocative = nameWithAYa(opts.name.trim());
    let count = 0;
    for (const line of lines) {
      let from = 0;
      while (from < line.length) {
        const i = line.indexOf(vocative, from);
        if (i < 0) break;
        count += 1;
        from = i + vocative.length;
      }
    }
    if (count > 2) {
      issues.push({
        kind: "name_overuse",
        match: `${vocative}×${count}`,
        line: 1,
      });
    }
  }

  return issues;
}

function logStyleWarnings(jobId: string | undefined, issues: StyleIssue[]) {
  if (!isDevLog() || issues.length === 0) return;
  console.warn(
    "section style warnings",
    jobId ?? "",
    issues.map((i) => `${i.kind}:${i.match}@L${i.line}`).join(", "),
  );
}

/**
 * 나이대 치환·기존 금지어만 고친다.
 * 문장 규칙(용어·단정) 교정은 generateSection에서 Haiku 1회 후 재검사.
 */
export function postprocessSection(
  markdown: string,
  age: number,
  opts?: { jobId?: string; name?: string },
): { markdown: string; styleIssues: StyleIssue[] } {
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

  const styleIssues = inspectSectionIssues(text, { name: opts?.name });
  logStyleWarnings(opts?.jobId, styleIssues);
  return { markdown: text, styleIssues };
}
