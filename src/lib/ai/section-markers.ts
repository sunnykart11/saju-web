/** 생성·분할 공통 표식. 고객 화면에서는 제거한다. */
export function sectionMarker(sectionId: string): string {
  return `<<<SAJU:${sectionId}>>>`;
}

/** 장 분할용 표식 (한글·공백 변형까지 잡음) */
export const SECTION_MARKER_RE = /<<<\s*SAJU\s*:([^>\n]+)>>>/g;

/** 제거용: 모든 <<<...>>> 표식 */
export const ANY_SECTION_MARKER_RE = /<<<[^>\n]*>>>/g;
