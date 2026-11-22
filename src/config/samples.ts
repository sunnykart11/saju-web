export type SampleImage = {
  /** public/ 기준 경로. 예: /samples/report-01.webp */
  src: string;
  alt: string;
};

/**
 * S5 「샘플 리포트 미리보기」에 보여줄 이미지.
 * public/samples/에 파일을 넣은 뒤 여기에 추가한다.
 * 비어 있으면 샘플 영역 전체를 숨긴다.
 */
export const SAMPLE_REPORT_IMAGES: SampleImage[] = [
  // { src: "/samples/report-01.webp", alt: "샘플 리포트 1" },
  // { src: "/samples/report-02.webp", alt: "샘플 리포트 2" },
  // { src: "/samples/report-03.webp", alt: "샘플 리포트 3" },
];
