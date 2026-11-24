/** 생성·분할 공통 표식. 고객 화면에서는 제거한다. */
export function sectionMarker(sectionId: string): string {
  return `<<<SAJU:${sectionId}>>>`;
}

export const SECTION_MARKER_RE = /<<<SAJU:([a-zA-Z_]+)>>>/g;
