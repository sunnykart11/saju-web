import { toBanmal } from "../report/banmal";
import type { CoreInsight } from "./types";

/** Anthropic structured outputs용 JSON Schema — months에 line 없음(토큰 절약) */
export const CORE_INSIGHT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "oneLine",
    "keywords",
    "strength",
    "usefulElement",
    "yearThemes",
    "months",
    "peakMoneyYm",
    "cautionYms",
    "questionTiming",
    "luckyColor",
    "luckyNumber",
    "luckyDirection",
  ],
  properties: {
    oneLine: {
      type: "string",
      description: "한 줄 핵심 요약. 80자 이내.",
    },
    keywords: {
      type: "array",
      description: "키워드 정확히 3개",
      items: { type: "string" },
    },
    strength: {
      type: "string",
      enum: ["strong", "weak", "balanced"],
    },
    usefulElement: {
      type: "string",
      description: "용신 오행 (목/화/토/금/수 등 짧게)",
    },
    yearThemes: {
      type: "array",
      description: "복기·신년 2개. year·keyword만(점수 숫자 금지).",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["year", "keyword"],
        properties: {
          year: { type: "integer" },
          keyword: { type: "string", description: "짧은 키워드" },
        },
      },
    },
    months: {
      type: "array",
      description:
        "2년×12개월=24개. ym·tag·grade만. 숫자 점수·별점·line 금지. grade 예: 가장 좋은 달 / 한 해 중 가장 낮은 달",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["ym", "tag", "grade"],
        properties: {
          ym: { type: "string", description: "YYYY-MM" },
          tag: {
            type: "string",
            enum: ["기회", "귀인", "재물", "연애", "주의", "휴식", "다지기"],
          },
          grade: {
            type: "string",
            description: "등급 말(숫자 점수 아님)",
          },
        },
      },
    },
    peakMoneyYm: { type: "string", description: "YYYY-MM" },
    cautionYms: {
      type: "array",
      items: { type: "string" },
      description: "주의 달 YYYY-MM 목록 (최대 6)",
    },
    questionTiming: {
      type: "string",
      description:
        "사용자 질문(없으면 concern)에 대한 시기 결론 한 줄. 예: 이동 최적 2027년 4월 전후, 차선 6~7월, 8월 결정 금지. 모든 본문이 이 결론을 그대로 따른다.",
    },
    luckyColor: { type: "string" },
    luckyNumber: { type: "integer" },
    luckyDirection: { type: "string" },
  },
} as const;

export type CoreValidationIssue = { path: string; reason: string };

const TAGS = new Set(["기회", "귀인", "재물", "연애", "주의", "휴식", "다지기"]);
const STRENGTHS = new Set(["strong", "weak", "balanced"]);

function isScore(n: unknown): n is 1 | 2 | 3 | 4 | 5 {
  return n === 1 || n === 2 || n === 3 || n === 4 || n === 5;
}

export function validateCoreInsight(raw: unknown): {
  ok: true;
  value: CoreInsight;
} | { ok: false; issues: CoreValidationIssue[] } {
  const issues: CoreValidationIssue[] = [];
  if (!raw || typeof raw !== "object") {
    return { ok: false, issues: [{ path: "", reason: "root must be object" }] };
  }
  const o = raw as Record<string, unknown>;

  if (typeof o.oneLine !== "string" || !o.oneLine.trim()) {
    issues.push({ path: "oneLine", reason: "required non-empty string" });
  } else if (o.oneLine.length > 120) {
    issues.push({ path: "oneLine", reason: "too long (>120)" });
  }

  if (!Array.isArray(o.keywords) || o.keywords.length !== 3) {
    issues.push({ path: "keywords", reason: "must be array of length 3" });
  } else {
    o.keywords.forEach((k, i) => {
      if (typeof k !== "string" || !k.trim()) {
        issues.push({ path: `keywords[${i}]`, reason: "required string" });
      }
    });
  }

  if (typeof o.strength !== "string" || !STRENGTHS.has(o.strength)) {
    issues.push({ path: "strength", reason: "must be strong|weak|balanced" });
  }
  if (typeof o.usefulElement !== "string" || !o.usefulElement.trim()) {
    issues.push({ path: "usefulElement", reason: "required string" });
  }

  if (!Array.isArray(o.yearThemes) || o.yearThemes.length !== 2) {
    issues.push({ path: "yearThemes", reason: "must be array of length 2" });
  } else {
    o.yearThemes.forEach((yt, i) => {
      if (!yt || typeof yt !== "object") {
        issues.push({ path: `yearThemes[${i}]`, reason: "must be object" });
        return;
      }
      const y = yt as Record<string, unknown>;
      if (typeof y.year !== "number" || !Number.isInteger(y.year)) {
        issues.push({ path: `yearThemes[${i}].year`, reason: "integer required" });
      }
      if (typeof y.keyword !== "string" || !y.keyword.trim()) {
        issues.push({ path: `yearThemes[${i}].keyword`, reason: "string required" });
      }
      // score는 선택(화면용). 프롬프트·스키마에는 숫자 점수를 넣지 않음.
    });
  }

  if (!Array.isArray(o.months) || o.months.length !== 24) {
    issues.push({
      path: "months",
      reason: `must be array of length 24 (got ${Array.isArray(o.months) ? o.months.length : typeof o.months})`,
    });
  } else {
    o.months.forEach((m, i) => {
      if (!m || typeof m !== "object") {
        issues.push({ path: `months[${i}]`, reason: "must be object" });
        return;
      }
      const mm = m as Record<string, unknown>;
      if (typeof mm.ym !== "string" || !/^\d{4}-\d{2}$/.test(mm.ym)) {
        issues.push({ path: `months[${i}].ym`, reason: "YYYY-MM required" });
      }
      if (typeof mm.tag !== "string" || !TAGS.has(mm.tag)) {
        issues.push({ path: `months[${i}].tag`, reason: "invalid tag" });
      }
      if (typeof mm.grade !== "string" || !mm.grade.trim()) {
        // 구 스키마(score만)도 허용 — finalize가 months를 덮어씀
        if (!isScore(mm.score)) {
          issues.push({ path: `months[${i}].grade`, reason: "grade string required" });
        }
      }
    });
  }

  if (typeof o.peakMoneyYm !== "string" || !/^\d{4}-\d{2}$/.test(o.peakMoneyYm)) {
    issues.push({ path: "peakMoneyYm", reason: "YYYY-MM required" });
  }
  if (!Array.isArray(o.cautionYms)) {
    issues.push({ path: "cautionYms", reason: "array required" });
  } else {
    if (o.cautionYms.length > 8) {
      issues.push({ path: "cautionYms", reason: "too many (>8)" });
    }
    o.cautionYms.forEach((ym, i) => {
      if (typeof ym !== "string" || !/^\d{4}-\d{2}$/.test(ym)) {
        issues.push({ path: `cautionYms[${i}]`, reason: "YYYY-MM required" });
      }
    });
  }
  if (typeof o.questionTiming !== "string" || !o.questionTiming.trim()) {
    issues.push({ path: "questionTiming", reason: "required non-empty string" });
  } else if (o.questionTiming.length > 200) {
    issues.push({ path: "questionTiming", reason: "too long (>200)" });
  }
  if (typeof o.luckyColor !== "string" || !o.luckyColor.trim()) {
    issues.push({ path: "luckyColor", reason: "required string" });
  }
  if (typeof o.luckyNumber !== "number" || !Number.isFinite(o.luckyNumber)) {
    issues.push({ path: "luckyNumber", reason: "number required" });
  }
  if (typeof o.luckyDirection !== "string" || !o.luckyDirection.trim()) {
    issues.push({ path: "luckyDirection", reason: "required string" });
  }

  if (issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    value: {
      oneLine: toBanmal((o.oneLine as string).trim()),
      keywords: o.keywords as [string, string, string],
      strength: o.strength as CoreInsight["strength"],
      usefulElement: o.usefulElement as string,
      yearThemes: (o.yearThemes as { year: number; keyword: string; score?: number }[]).map(
        (y) => ({
          year: y.year,
          keyword: y.keyword,
          score: isScore(y.score) ? y.score : (3 as const),
        }),
      ),
      months: (
        o.months as { ym: string; tag: CoreInsight["months"][number]["tag"]; score?: number }[]
      ).map((m) => ({
        ym: m.ym,
        score: isScore(m.score) ? m.score : (3 as const),
        tag: m.tag,
      })),
      peakMoneyYm: o.peakMoneyYm as string,
      cautionYms: o.cautionYms as string[],
      questionTiming: (o.questionTiming as string).trim(),
      luckyColor: o.luckyColor as string,
      luckyNumber: o.luckyNumber as number,
      luckyDirection: o.luckyDirection as string,
    },
  };
}

export function formatValidationIssues(issues: CoreValidationIssue[]): string {
  return issues.map((i) => `${i.path || "(root)"}: ${i.reason}`).join("; ");
}
