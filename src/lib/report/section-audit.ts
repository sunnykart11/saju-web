/**
 * 장(작업) 단위 감사 라이브러리. 서버(작업 핸들러)와 스크립트가 같은 코드를 부른다. AI 호출 없음.
 *
 * - 한 작업(job)이 만든 마크다운 한 덩어리를 감사한다. 장 사이를 가로지르는 검사(같은 연도 4개 장, 성격 특성 반복 등)는 여기서 하지 않는다.
 * - 재생성 트리거는 정밀도가 높은 치명만 쓴다. 오탐이 있었던 항목(배우자 성별, 편지 시나리오, 엔진 표현 등)은 트리거가 아니라 참고다.
 */
import { META_RULE_LEAK } from "../ai/forbidden-phrases";
import { assembleTocSections } from "../ai/section-split";
import { getSectionJob, SECTION_JOBS, sectionStorageKey } from "../ai/sections";
import type { ChartFacts } from "../saju/compute";
import type { RegenTrigger } from "../store";
import { checkDepth, type DepthFinding } from "./audit-depth";
import { VAGUE_AGE_NUMERIC_RE, VAGUE_AGE_RE } from "./typos";

/** 재생성을 일으키는 치명 코드 */
export const REGEN_TRIGGER_CODES: ReadonlySet<string> = new Set([
  "짝이 안 맞는 따옴표", // 깨진 문장
  "나이 불일치",
  "연도·나이 쌍 불일치",
  "간지 불일치",
  "대운 날짜 불일치",
  "대운 목록 밖 연도", // 대운 목록이 끝난 뒤 연도를 지어냄
  "달 평가 불일치",
  "배정 밖 달",
  "달 언급 불허 장",
  "규칙 문장 누출", // 작성 지시 누출
  "가장 좋은 달 오용", // 다른 달을 '가장 좋은 달'이라 한 문장(최적 달 충돌)
  "결제일 이전 달 추천", // 지난 달에 추천·미래형
  "대운 평가 불일치", // 대운 목록 라벨과 반대 평가
  "대운 장 본문 나이", // 대운 장 본문에 나이
  "대운 교체 없는 달 큰 흐름 변화", // 대운이 안 바뀌는데 "큰 흐름이 바뀐다"
  "고민 칩 인용", // 질문 없음인데 고민 칩 값을 고객이 남긴 말처럼 인용
  "편지 달 언급 초과", // 편지가 질문 달을 3번 넘게 말함
  "편지 시나리오", // 후회·실패 시나리오(편지)
  "질문 핵심어 누락", // 질문 장 첫 문단이 질문(상황·대상)에 답하지 않음
  "성별 암시", // 태아 성별 예측·암시
  "분야 장 연도 톤 표현", // 분야 장이 그해 전체 톤을 말함
  "질문 달 상반 평가", // 질문 달을 다른 장이 조심으로 평가
  "질문 지어내기", // 질문 없음인데 질문을 지어 인용
  "질문 없음 첫 문장", // 질문 없음인데 첫 문장이 고른 고민 분야임을 밝히지 않음
  "혼인 상태 서사 불일치", // 입력한 혼인 상태와 어긋나는 서사(기혼에 결혼 전, 미상에 상태 단정, 사별에 들뜬 말)
  "생애 단계 부적합", // 입력 밖 생애 사건(양가 인사·신혼·부모님 모시기)을 확정된 미래로
  "자녀 단정", // 자녀 유무를 입력 없이 단정
  "연간 요약 월 분야 불일치", // 요약이 그 달을 분야로 강조했는데 월 풀이가 그 분야를 다루지 않음
  "장 사이 조언 방향 상반", // 한 장은 새 인연을 서두르지 말라는데 다른 장·달은 새 사람을 만들라고 함
  "겪지 않은 과거 단정", // 지난 해의 질병·사고·상실·이별을 추측해 단정
  "확정 예측", // 결혼·만남·임신·출산·큰돈을 "N년이 ~하는 해야"로 못 박음
  "공통 사실표 어김", // 힘·돈 감각·내 편·표현력·책임을 전체 판정과 반대로 말함
  "개수 사실 불일치", // 하늘 글자·구간·내 편·자녀 기운 위치가 사실표와 다름
  "오행 분포 어김", // 적은 오행을 넘친다고, 많은 오행을 모자란다고 말함
  "배정 연도 평가문 미포함", // 배정된 이후 연도의 평가를 코드 문장 그대로 쓰지 않음
  "오행 관계 오류", // 받쳐 주는 기운이 힘을 뺀다고, 힘을 쓰는 기운이 나를 받쳐 준다고 말함
  "오행 상생 오류", // 물을 돕는다는 기운이 실제로는 물을 돕는 기운이 아님
  "몸 온도 어김", // 태어난 달 온도와 반대로 몸이 차다·열이 쌓인다고 말함
  "깨진 문장", // 끝맺음 없음·연결 어미로 끝남(문장 수리 뒤에도 남은 것)
  "월 태그≠본문", // 문장이 말한 달 평가가 열두 달 태그와 다름(고쳐 쓰기 뒤에도 남은 것)
  "시간표 어김", // 작년·올해·내년 옆 연도가 시간표와 다름
  "지난 대운 현재형", // 이미 지난 대운 구간에 지금 할 일을 붙임
  "겉 글자 오행 어김", // 겉(하늘) 글자의 오행 유무를 명식과 다르게 말함(문장 수리 뒤에도 남은 것)
]);

export type SectionAudit = {
  /** 이 작업의 장들에서 나온 모든 감사 결과(치명·참고) */
  findings: DepthFinding[];
  /** 재생성 트리거(정밀도 높은 치명만) */
  triggers: RegenTrigger[];
};

const stripQuote = (s: string) => s.replace(/[「"“][^」"”]*[」"”]/g, "");

/** 작성 지시 누출(규칙 문장): 장 본문에서 META_RULE_LEAK에 걸리는 문장 */
function metaLeakFindings(sections: Record<string, string>): DepthFinding[] {
  const out: DepthFinding[] = [];
  for (const [sid, md] of Object.entries(sections)) {
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || /^\s*(?:#|📜)/.test(line)) return;
      const body = stripQuote(line);
      for (const re of META_RULE_LEAK) {
        re.lastIndex = 0;
        const m = re.exec(body);
        if (m) out.push({ sev: "F", code: "규칙 문장 누출", section: sid, line: i + 1, snippet: line.slice(0, 200), note: `"${m[0]}" — 작성 지시 문장` });
      }
    });
  }
  return out;
}

/** 대운 장의 나이 어림말("서른 후반까지") */
function vagueAgeFindings(sections: Record<string, string>): DepthFinding[] {
  const out: DepthFinding[] = [];
  const md = sections.daewoon;
  if (!md) return out;
  md.split("\n").forEach((line, i) => {
    if (!line.trim() || /^\s*(?:#|-\s|📜)/.test(line)) return;
    if (VAGUE_AGE_RE.test(stripQuote(line))) out.push({ sev: VAGUE_AGE_NUMERIC_RE.test(stripQuote(line)) ? "F" : "N", code: "대운 나이 어림말", section: "daewoon", line: i + 1, snippet: line.slice(0, 200), note: "나이는 코드가 준 구간 숫자만" });
  });
  return out;
}

/** 작업 하나의 마크다운을 감사한다 */
export function auditSectionJob(chart: ChartFacts, jobId: string, markdown: string, core?: { questionTiming?: string }): SectionAudit {
  const job = getSectionJob(jobId);
  if (!job) return { findings: [], triggers: [] };
  const sections = assembleTocSections({ [sectionStorageKey(job)]: markdown }, chart.yearRoles.main, chart.maritalStatus);
  const mine = new Set<string>(job.sectionIds);
  const findings = [...checkDepth(chart, sections, { partial: true, core }), ...metaLeakFindings(sections), ...vagueAgeFindings(sections)].filter((f) => mine.has(f.section) || f.section === "all");
  const triggers = findings
    .filter((f) => f.sev === "F" && REGEN_TRIGGER_CODES.has(f.code) && mine.has(f.section))
    .map((f) => ({ code: f.code, section: f.section, line: f.line, snippet: f.snippet, ...(f.note ? { note: f.note } : {}) }));
  return { findings, triggers };
}

/**
 * 표면(기록만, 출시·발송을 막지 않음)으로 보는 코드: 배정 밖 연도·달 언급.
 * 사실과 다르면(간지·날짜·나이 오류 등) 다른 코드가 따로 잡으므로 여전히 치명이다.
 */
export const SURFACE_CODES: ReadonlySet<string> = new Set(["배정 밖 연도 평가", "배정 밖 달", "배정 밖 미래 연도", "달 언급 불허 장", "편지 달 언급 초과", "같은 미래 연도 4개 장 이상"]);

export type WholeAudit = { fatal: DepthFinding[]; surface: DepthFinding[] };

/** 마지막 관문용 전체 감사: 모든 장을 한꺼번에 본다(장 사이 검사 포함). AI 없음 */
export function auditWholeReport(chart: ChartFacts, mdByJobId: Record<string, string>, core?: { questionTiming?: string }): WholeAudit {
  const stored: Record<string, string> = {};
  for (const [jobId, md] of Object.entries(mdByJobId)) {
    const job = getSectionJob(jobId);
    if (job) stored[sectionStorageKey(job)] = md;
  }
  const sections = assembleTocSections(stored, chart.yearRoles.main, chart.maritalStatus);
  const findings = [...checkDepth(chart, sections, { core }), ...metaLeakFindings(sections), ...vagueAgeFindings(sections)].filter((f) => f.sev === "F");
  return { fatal: findings.filter((f) => !SURFACE_CODES.has(f.code)), surface: findings.filter((f) => SURFACE_CODES.has(f.code)) };
}

/** 치명 항목이 걸린 작업(jobId) 목록. 'all' 같은 장 밖 항목은 제외 */
export function jobIdsOfFindings(findings: readonly DepthFinding[]): string[] {
  const ids = new Set<string>();
  for (const f of findings) {
    const job = SECTION_JOBS.find((j) => j.sectionIds.includes(f.section));
    if (job) ids.add(job.jobId);
  }
  return [...ids];
}
