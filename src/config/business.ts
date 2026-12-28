/**
 * 사업자 정보(사이트 하단·법정 문서에 쓰는 고정값). 바뀌면 여기 한 곳만 고친다.
 * 전자상거래법상 사이버몰 표시 사항: 상호·대표자·주소·전화·이메일·사업자등록번호·통신판매업 신고번호·호스팅 제공자.
 */
export const BUSINESS = {
  name: "너스믹랩",
  owner: "김선",
  bizNo: "812-10-02939",
  /** 공정위 통신판매사업자 정보 공개 페이지(사업자번호 조회) */
  bizInfoUrl: "https://www.ftc.go.kr/bizCommPop.do?wrkr_no=8121002939",
  mailOrderNo: "2026-인천남동구-1930호",
  address: "인천광역시 남동구 소래역로30번길 38", // 호수는 표시하지 않는다(2026-12-29 사용자 결정)
  email: "3.chingu.001556@gmail.com",
  phone: "0508-4804-6312",
  privacyOfficer: "김선",
  hosting: "Vercel Inc.",
  site: "hyeanassi.kr",
  serviceName: "혜안아씨의 신년운세 · 평생사주 총운",
  /** 이용약관·개인정보처리방침·환불 규정 시행일 */
  effectiveDate: "2026년 12월 15일",
} as const;
