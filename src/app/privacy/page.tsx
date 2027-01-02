import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { Art, LegalPage, Ol, Table } from "@/components/legal/LegalPage";
import { BUSINESS as B } from "@/config/business";
import { PRIVACY_REVISION as R, PRIVACY_REVISION_2 as R2, PRIVACY_REVISION_3 as R3, PRIVACY_REVISION_4 as R4, PRIVACY_REVISION_5 as R5, PRIVACY_REVISION_6 as R6, PRIVACY_REVISION_7 as R7, PRIVACY_REVISION_8 as R8, PRIVACY_REVISION_9 as R9, PRIVACY_REVISION_10 as R10, PRIVACY_REVISION_11 as R11, PRIVACY_REVISION_12 as R12, PRIVACY_REVISION_13 as R13, PRIVACY_REVISION_14 as R14, privacyRevision2InEffect, privacyRevisionInEffect } from "@/config/privacy-revision";

export const metadata: Metadata = { title: "개인정보처리방침 · 혜안아씨" };

/** 리포트 작성에 쓰는 입력 항목 — 입력 단계(IntakeSteps)·결제 전 화면 선택 항목과 같아야 한다 */
const INPUT_ITEMS =
  "이름 또는 호칭, 성별, 생년월일과 양력·음력 구분, 출생 시각(모르면 미입력), 혼인 상태, 연애 상태(미혼·이혼·사별인 경우), 자녀 유무, 직업 상태, 고민 분야";

const ART1_HEAD = ["구분", "항목", "목적"];
const ART1_ROWS: ReactNode[][] = [
  ["리포트 입력 정보(필수)", INPUT_ITEMS, "사주 계산과 개인 맞춤 리포트 작성"],
  ["리포트 입력 정보(선택)", "이용자가 적은 질문", "질문에 대한 답변 작성"],
  // 3차 개정(2026-12-24): 결제 뒤 선택으로 받는다
  ["연락 정보(선택)", "이메일 주소(결제 뒤 이용자가 적은 경우)", "리포트 PDF 발송(첨부 파일·열람 링크), 문의 응대"],
  ["결제 정보", "주문번호, 결제 금액, 결제 일시, 결제 수단 종류, 승인 정보", "결제 확인, 환불, 법정 기록 보관"],
  ["자동 수집 정보", "접속 IP 주소, 접속 일시, 브라우저·기기 정보", "부정 이용 방지, 장애 대응"],
];
/** 5차 개정(2027-01-01): 제자 상담소 회원 — lib/member·lib/disciple이 저장하는 것과 같아야 한다. 첫 줄은 6차 개정(같은 날, disciple/preview.ts) */
const ART1_MEMBER_ROWS: ReactNode[][] = [
  ["가입 전 제자 상담 정보(선택)", "성별, 생년월일과 양력·음력 구분, 출생 시각(모르면 미입력), 제자에게 보낸 질문과 그 답, 질문 하나를 결제한 경우 주문번호", "가입하지 않은 이용자에게 답과 결제한 답 제공, 가입하면 회원의 상담 내용으로 보관"],
  ["제자 상담소 회원 정보", "카카오 회원번호 또는 이메일 주소, 성별, 생년월일과 양력·음력 구분, 출생 시각(모르면 미입력), 가입 일시", "회원 확인과 로그인, 제자 상담 답변 작성"],
  ["제자 상담소 회원의 사주 목록", "회원이 혜안아씨 전체 사주를 보려고 등록하거나 제자에게 알려 준 사람의 이름 또는 호칭(적은 경우), 성별, 생년월일과 양력·음력 구분, 출생 시각(모르면 미입력), 고민 분야", "등록한 사람을 다시 입력하지 않고 고르기, 제자 상담 답변 작성"],
  ["제자 상담 내용", "제자에게 한 질문과 받은 답", "답변 작성, 지난 대화 다시 보기"],
  ["복주머니 기록", "받은·산·쓴·환불한 개수와 일시", "복주머니 제공과 환불"],
  ["이용 확인 정보(자동 수집)", "기기 번호(무작위로 만든 쿠키 값), 카카오 회원번호나 이메일 주소를 원래 값으로 되돌릴 수 없게 바꾼 확인값, 접속 IP 주소", "첫 무료 답과 24시간 할인을 한 번씩만 제공"],
];
/** 7차 개정(2027-01-01): 후기 — lib/reviews.ts가 저장하는 것과 같아야 한다. 14차 개정부터 동의한 후기는 바로 보인다 */
const ART1_REVIEW_ROWS: ReactNode[][] = [
  ["리포트 후기(선택)", "별점, 이용자가 적은 보여 줄 이름, 후기 글, 사이트에 보여도 되는지", "서비스 개선. 이용자가 동의한 후기는 바로 사이트에 보이기(회사가 나중에 숨길 수 있음)"],
  ["제자 상담 후기(선택)", "별점, 한 줄 후기, 상담한 제자, 쓴 일시, 사이트에 보여도 되는지", "서비스 개선. 회원이 동의한 후기는 이름 없이 바로 사이트에 보이기(회사가 나중에 숨길 수 있음)"],
];
const ART1_KAKAO_NOTE = (
  <p className="mt-2">카카오 로그인을 이용하면 회사는 주식회사 카카오에서 회원번호만 받습니다. 이름, 이메일 주소, 전화번호, 친구 목록은 요청하지 않습니다.</p>
);
/** Meta 픽셀 — 이벤트 값은 src/lib/metaPixel.ts와 같아야 한다 */
const META_ITEMS =
  "쿠키 식별자(_fbp), 방문한 페이지 주소(리포트 화면 제외), 상품 조회·정보 입력 완료(제자에게 첫 질문 보내기 포함)·전체 풀이 선택(장바구니 담기)·회원가입·결제창 열기·구매 여부와 상품명·결제 금액·주문번호, 접속 IP 주소, 브라우저·기기 정보";
const ART1_META_ROW: ReactNode[] = ["광고 쿠키·행태정보(자동 수집)", META_ITEMS, "광고 성과 측정, 맞춤형 광고(제9조)"];
/** 2차 개정: 결제 전 무료 상담. 화면 하단에 있던 안내 한 줄은 2026-12-31에 없앴고, 국외 이전은 이름 화면의 필수 동의와 이 처리방침에서 알린다 */
const ART1_CHAT_ROW: ReactNode[] = ["결제 전 무료 상담 정보(선택)", "생년월일·출생 시각·성별·고민 분야, 상담 질문", "결제 전 무료 상담(혜안아씨와의 대화) 답변 작성"];

const ART4_ROWS = (anthropic: string): ReactNode[][] => [
  ["토스페이먼츠 주식회사", "결제 처리, 결제 취소·환불"],
  ["Anthropic, PBC", anthropic],
  ["Vercel Inc.", "웹사이트 호스팅, 리포트 화면 제공, 방문 통계"],
  ["Upstash, Inc.", "주문·리포트 임시 저장, 작업 처리, 가입 전 제자 상담 정보 임시 저장, 제자 상담소 회원 정보·사주 목록·상담 내용·복주머니 기록 저장, 후기 저장"],
  ["Plus Five Five, Inc.(Resend)", "이메일 발송(리포트, 로그인 인증번호)"],
];
const ART4_TABLE = <Table head={["수탁자", "위탁 업무"]} rows={ART4_ROWS("리포트 문장 작성(생성형 인공지능)")} />;
const ART4_TABLE_R2 = <Table head={["수탁자", "위탁 업무"]} rows={ART4_ROWS("리포트 문장 작성, 결제 전 무료 상담 답변 작성, 제자 상담(가입 전 포함) 답변 작성(생성형 인공지능)")} />;

const ART5_HEAD = ["이전받는 자(연락처)", "국가", "이전 항목", "목적", "보유 기간"];
const ART5_ROWS: ReactNode[][] = [
  [
    "Anthropic, PBC (privacy@anthropic.com)",
    "미국",
    "성별, 생년월일·출생 시각, 혼인·연애·자녀·직업 상태, 고민 분야, 질문, 사주 계산 결과(이름과 이메일 주소는 전송하지 않음)",
    "리포트 문장 작성",
    "받은 날부터 30일 안에 삭제, 인공지능 학습에 이용하지 않음",
  ],
  ["Vercel Inc. (privacy@vercel.com)", "미국", "접속 기록, 리포트 화면에 표시되는 내용", "웹사이트 호스팅, 방문 통계", "제3조의 기간"],
  ["Upstash, Inc. (support@upstash.com)", "일본", "리포트 입력 정보, 이메일 주소, 작성된 리포트, 가입 전 제자 상담 정보, 제자 상담소 회원 정보·사주 목록·상담 내용·복주머니 기록, 후기", "주문·리포트·회원 정보·후기 저장과 작업 처리", "제3조의 기간"],
  [
    "Plus Five Five, Inc.(Resend) (support@resend.com)",
    "미국",
    "이메일 주소, 리포트 첨부 파일, 열람 링크, 로그인 인증번호",
    "이메일 발송",
    "발송 처리 후 Resend의 보관 정책에 따라 삭제",
  ],
];
const ART5_ANTHROPIC_ROW_2: ReactNode[] = [
  "Anthropic, PBC (privacy@anthropic.com)",
  "미국",
  "성별, 생년월일·출생 시각, 혼인·연애·자녀·직업 상태, 고민 분야, 질문, 사주 계산 결과, 무료 상담의 상담 질문과 앞선 답, 제자 상담의 질문과 그 제자와 앞서 나눈 대화(이름, 이메일 주소, 카카오 회원번호는 전송하지 않음)",
  "리포트 문장 작성, 결제 전 무료 상담 답변 작성, 제자 상담(가입 전 포함) 답변 작성",
  "받은 날부터 30일 안에 삭제, 인공지능 학습에 이용하지 않음",
];
const ART5_META_ROW: ReactNode[] = [
  "Meta Platforms, Inc. (www.facebook.com/privacy/policy)",
  "미국",
  META_ITEMS + "(이름·생년월일·태어난 시각·이메일·질문·리포트 내용은 전송하지 않음)",
  "광고 성과 측정, 맞춤형 광고",
  "Meta의 데이터 보관 정책에 따름",
];

const ART5_NOTE_BEFORE = (
  <p className="mt-2">국외 이전을 원하지 않으면 서비스를 구매하지 않을 수 있습니다. 위 이전은 리포트 작성과 발송에 반드시 필요하므로, 이전을 거부하면 서비스를 제공할 수 없습니다.</p>
);
const ART5_NOTE_AFTER = (
  <p className="mt-2">
    국외 이전을 원하지 않으면 서비스를 구매하지 않을 수 있습니다. Meta Platforms를 제외한 위 이전은 리포트 작성과 발송에 반드시 필요하므로, 이전을 거부하면 서비스를 제공할 수
    없습니다. Meta Platforms로의 이전은 사이트 방문 시 이용자 브라우저에서 암호화된 네트워크로 전송되며, 서비스 이용과 무관하므로 제9조의 방법으로 거부해도 서비스를 그대로
    이용할 수 있습니다.
  </p>
);

/**
 * 개정별 문구: r1 = 1차 개정(Meta 픽셀 등) 시행 여부, r2 = 2차 개정(무료 상담·변경 공지 방식) 시행 여부. 두 개정은 따로 켜진다.
 * 요청 시각으로 고르므로 시행일에 다시 배포하지 않아도 바뀐다
 */
type Pick = (r1: boolean, r2: boolean) => ReactNode;
async function RevBody({ pick }: { pick: Pick }) {
  await connection();
  const now = new Date();
  return <>{pick(privacyRevisionInEffect(now), privacyRevision2InEffect(now))}</>;
}
function Rev({ pick }: { pick: Pick }) {
  return (
    <Suspense fallback={pick(false, false)}>
      <RevBody pick={pick} />
    </Suspense>
  );
}

const CHANGE_LIST = <Ol items={[...R.changes]} />;
const CHANGE_LIST_2 = <Ol items={[...R2.changes]} />;
const CHANGE_LIST_3 = <Ol items={[...R3.changes]} />;
const CHANGE_LIST_4 = <Ol items={[...R4.changes]} />;
const CHANGE_LIST_5 = <Ol items={[...R5.changes]} />;
const CHANGE_LIST_6 = <Ol items={[...R6.changes]} />;
const CHANGE_LIST_7 = <Ol items={[...R7.changes]} />;
const CHANGE_LIST_8 = <Ol items={[...R8.changes]} />;
const CHANGE_LIST_9 = <Ol items={[...R9.changes]} />;
const CHANGE_LIST_10 = <Ol items={[...R10.changes]} />;
const CHANGE_LIST_11 = <Ol items={[...R11.changes]} />;
const CHANGE_LIST_12 = <Ol items={[...R12.changes]} />;
const CHANGE_LIST_13 = <Ol items={[...R13.changes]} />;
const CHANGE_LIST_14 = <Ol items={[...R14.changes]} />;

const REVISION_NOTICE = (
  <section className="rounded-xl border border-[#E9D08A]/40 bg-[#E9D08A]/10 px-4 py-3" aria-label="개인정보처리방침 개정 안내">
    <p className="font-semibold text-[#E9D08A]">개인정보처리방침 개정 안내</p>
    <p className="mt-1">아래 내용이 {R.effectiveDate}부터 바뀝니다. 그 전까지는 이 페이지의 현재 처리방침이 적용됩니다.</p>
    <div className="mt-1">{CHANGE_LIST}</div>
  </section>
);

const REVISION_NOTICE_2 = (
  <section className="mt-3 rounded-xl border border-[#E9D08A]/40 bg-[#E9D08A]/10 px-4 py-3" aria-label="개인정보처리방침 개정 안내(무료 상담)">
    <p className="font-semibold text-[#E9D08A]">개인정보처리방침 개정 안내</p>
    <p className="mt-1">아래 내용이 {R2.effectiveDate}부터 바뀝니다.</p>
    <div className="mt-1">{CHANGE_LIST_2}</div>
  </section>
);

const ART9_BEFORE = (
  <p>
    회사는 리포트 화면을 다시 열 때 빠르게 보여 주기 위해 이용자 기기의 브라우저 저장소에 리포트 내용을 보관할 수 있습니다. 방문 통계를 위해 Vercel Web Analytics를 사용하며,
    쿠키 없이 방문한 페이지, 유입 경로, 기기 종류, 국가 정보를 익명 집계로만 처리하고 개인을 식별하지 않습니다. 광고 추적 목적의 쿠키는 사용하지 않습니다. 이용자는 브라우저
    설정에서 저장된 데이터를 언제든 지울 수 있습니다.
  </p>
);

const ART9_AFTER = (
  <>
    <p>
      회사는 리포트 화면을 다시 열 때 빠르게 보여 주기 위해 이용자 기기의 브라우저 저장소에 리포트 내용을 보관할 수 있습니다. 방문 통계를 위해 Vercel Web Analytics를 사용하며,
      쿠키 없이 방문한 페이지, 유입 경로(광고 캠페인 이름 포함), 기기 종류, 국가 정보와 이용 단계(첫 화면 보기와 상품 고르기, 정보 입력 시작·완료, 무료 상담 이용, 결제 버튼
      누르기와 동의 창·결제창 열기, 결제 성공·실패와 그 오류 코드, 제자에게 생일 알려 주기와 질문 보내기, 가입하지 않고 답의 앞부분 보기와 질문 하나 결제, 가입 화면 보기, 회원가입, 답 받기, 복주머니 충전 화면 보기·구매)를 익명 집계로만 처리합니다. 이름, 생년월일, 이메일, 질문 등 입력한 정보는
      보내지 않으며 개인을 식별하지 않습니다.
    </p>
    <p className="mt-2">회사는 광고 성과 측정과 맞춤형 광고를 위해 Meta Platforms, Inc.의 Meta 픽셀을 사용하며, Meta가 이 사이트에서 아래 행태정보를 수집·처리하도록 허용합니다.</p>
    <Ol
      items={[
        `수집 항목: ${META_ITEMS}`,
        "수집 방법: 이용자가 사이트를 방문하거나 상품을 보고, 사주 정보 입력을 마치거나 제자에게 첫 질문을 보내고, 전체 풀이 보기를 선택하고, 회원으로 가입하고, 결제할 때 브라우저의 쿠키와 스크립트로 자동 수집합니다. 정보 입력 완료·전체 풀이 선택·회원가입은 그 사실만 보내고 입력한 내용·대화 내용은 보내지 않습니다. 리포트 화면에서는 Meta 픽셀을 불러오지 않습니다.",
        "보내지 않는 정보: 이름, 생년월일, 태어난 시각, 이메일, 질문, 사주 계산 결과와 리포트 내용",
        "이용 목적: 광고를 본 사람의 방문·구매 측정, 광고 효율 개선, Meta 서비스에서의 맞춤형 광고",
        "보유 기간: 쿠키(_fbp)는 마지막 방문 후 90일 동안 이용자 기기에 보관되고, Meta에 전송된 정보는 Meta의 데이터 보관 정책에 따라 보관·삭제됩니다.",
        "거부 방법: 브라우저 설정에서 쿠키를 차단하거나 지울 수 있고(예: 크롬 설정 > 개인정보 보호 및 보안 > 서드 파티 쿠키), Facebook·Instagram의 광고 설정에서 다른 사이트 활동을 이용한 광고를 끌 수 있습니다. 거부해도 서비스를 그대로 이용할 수 있습니다.",
        `문의: 행태정보 관련 문의와 피해 신고는 제11조의 개인정보 보호책임자(${B.email})에게 할 수 있습니다.`,
      ]}
    />
    <p className="mt-2">이용자는 브라우저 설정에서 저장된 데이터를 언제든 지울 수 있습니다.</p>
  </>
);

/** 2차 개정: 무료 상담 하루 한 번(기기별 이용 날짜를 브라우저 저장소에) */
const ART9_R2_LINE = <p className="mt-2">결제 전 무료 상담을 기기마다 하루 한 번 제공하기 위해 이용한 날짜만 이용자 브라우저 저장소에 보관하며, 회사 서버로 보내지 않습니다.</p>;
/** 3차 개정: 마지막으로 연 리포트 주소(lib/last-report.ts). 7차 개정부터 결제한 것만 적고 환불됐는지 서버에 묻는다 */
const ART9_R3_LINE = (
  <p className="mt-2">
    이메일 없이 화면을 닫아도 리포트로 돌아올 수 있게 결제한 리포트 가운데 마지막으로 연 것의 화면 주소를 이용자 브라우저 저장소에 30일 동안 보관합니다. 첫 화면을 열 때 환불된 리포트가 아닌지
    확인하려고 그 주소로 회사 서버에 물어보며, 다른 데에는 쓰지 않습니다.
  </p>
);

/** 4차 개정: 무료 상담 대화 내용의 브라우저 저장(chat/snapshot.ts, 7일 — 결제 전 화면 질문 카드 포함) */
const ART9_R4_LINE = (
  <p className="mt-2">
    결제 전 무료 상담의 대화 내용(질문과 답)은 같은 기기에서 대화를 이어서 보여 주고 결제 전 화면에 마지막 질문을 보여 주기 위해 이용자 브라우저 저장소에 7일 동안 보관하며, 회사
    서버로 보내지 않습니다.
  </p>
);

/** 5차 개정: 제자 상담소의 쿠키와 브라우저 저장소(member/session.ts, components/disciple/AskScreen) */
const ART9_R5_LINE = (
  <p className="mt-2">
    제자 상담소는 로그인 상태를 유지하는 쿠키(90일)와 첫 무료 답이 겹치지 않게 하는 기기 번호 쿠키(400일)를 이용자 기기에 저장합니다. 카카오 로그인을 마치고 돌아올 때 쓰는 쿠키는 1시간
    안에 사라집니다. 쿠키를 차단하면 제자 상담소에 로그인할 수 없지만, 가입이 필요 없는 다른 서비스는 그대로 이용할 수 있습니다. 가입하기 전에 적은 생년월일과 아직 답을 받지 않은
    질문은 이용자가 창을 닫을 때까지 브라우저 저장소에 보관합니다. 카카오로 시작하기를 누르면 로그인을 마친 뒤 이어서 답할 수 있게 생년월일과 질문을 암호화해 회사 서버에 최대 1시간
    맡아 두고, 돌아오면 바로 지웁니다.
  </p>
);
/** 6차 개정: 가입 전 미리 듣기. 12차 개정부터 가입하지 않은 이용자의 대화와 질문 하나 결제(disciple/guest.ts, disciple/keep.ts) */
const ART9_R6_LINE = (
  <p className="mt-2">
    가입하지 않고 제자에게 질문하면 첫 답은 무료로 끝까지, 그 뒤로는 앞부분을 먼저 보여 줍니다. 첫 무료 답을 기기마다 한 번만 제공하기 위해 무작위 기기 번호를 쿠키로 최대 400일 저장합니다. 나누던 대화를
    그 창에서만 다시 보여 주기 위해 창을 닫으면 지워지는 표시를 이용자 브라우저 저장소에 두고, 생년월일과 질문, 답은 암호화해 회사 서버에 마지막 질문이나 결제 뒤 최대 24시간 맡아 둡니다. 그 번호는 브라우저를
    닫으면 지워지는 쿠키로만 이용자 기기에 저장합니다. 가입하면 회원의 상담 내용으로 옮기고, 가입하지 않으면 저절로 지워집니다.
  </p>
);
/** 7차 개정: 많이 고른 제자(metric home_click), 후기 칸을 보여 준 표시(disciple/keep.ts). 접속자 수를 세던 문장은 11차 개정에서 뺐다 */
const ART9_R7_LINE = (
  <p className="mt-2">
    많이 고른 제자를 표시하기 위해 첫 화면에서 고른 제자의 수를 익명으로 셉니다. 제자 상담 후기를 적는 칸은 한 번만 보여 주기 위해 보여 준 사실을 이용자 브라우저 저장소에 보관합니다.
  </p>
);
/** 8차 개정: 다녀간 사람 수(lib/online.ts visit:). 12차 개정부터 다시 날짜마다 세고, 제자마다 대화창에 들어온 사람 수도 여기 적는다 */
const ART9_R8_LINE = (
  <p className="mt-2">
    첫 화면에 오늘 다녀간 사람 수와 제자마다 지금까지 대화창에 들어온 사람 수를 보여 주기 위해 이용자 브라우저 저장소에 무작위 번호를 하나 보관해, 화면을 열어 둔 동안 어느 제자의 대화창에 있는지와 함께 회사 서버로 보냅니다. 회사는 이
    번호를 저장하지 않고, 몇 명인지 어림하는 값만 둡니다(오늘 다녀간 사람 수는 2일 뒤 지웁니다). 브라우저 저장 기록을 지우면 번호도 지워집니다. 제자마다 보여 주는 수에는 세기 전에 그 대화창에 다녀간 사람의 수(방문 통계와 회원의 대화 기록 개수로 센 것)가 들어 있습니다.
  </p>
);
/** 5차 개정: 사주 목록의 브라우저 저장(lib/people.ts, 7일). 로그인하면 질문을 뺀 것만 회원 정보로 옮긴다 */
const ART9_PEOPLE_LINE = (
  <p className="mt-2">
    혜안아씨 전체 사주를 보려고 입력한 사람의 이름 또는 호칭, 성별, 생년월일과 출생 시각, 고민 분야, 상담 질문은 다음에 다시 입력하지 않고 고를 수 있게 이용자 브라우저 저장소에 마지막으로
    본 날부터 7일 동안 보관하며, 이용자가 사주 목록이나 브라우저 설정에서 언제든 지울 수 있습니다. 제자 상담소에 로그인하면 이 가운데 상담 질문을 뺀 정보를 회원의 사주 목록으로 옮겨 저장하고,
    로그아웃하거나 탈퇴하면 브라우저 저장소의 목록을 지웁니다.
  </p>
);

const ART13_BEFORE = <p>이 처리방침은 {B.effectiveDate}부터 적용됩니다. 내용이 바뀌면 시행 7일 전부터 사이트에 공지합니다.</p>;

/** 2차 개정부터: 7일 전 공지 문구를 없애고 공지·비교 공개만 약속한다. 변경 이력은 시행된 개정만 */
const art13New = (r1: boolean) => (
  <>
    <p>
      이 처리방침은 {R14.effectiveDate}부터 적용됩니다. 처리방침이 바뀌면 바뀌는 내용과 시행일을 사이트에 공지하고, 바뀌기 전과 후를 비교해 볼 수 있게
      합니다.
    </p>
    <p className="mt-2">
      변경 이력: {R14.effectiveDate} 3차 개정(이전 처리방침 적용 기간 {R13.effectiveDate} ~ {R14.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_14}</div>
    <p className="mt-2">
      {R13.effectiveDate} 2차 개정(이전 처리방침 적용 기간 {R12.effectiveDate} ~ {R13.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_13}</div>
    <p className="mt-2">
      {R12.effectiveDate} 1차 개정(이전 처리방침 적용 기간 {R11.effectiveDate} ~ {R12.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_12}</div>
    <p className="mt-2">
      {R11.effectiveDate} 7차 개정(이전 처리방침 적용 기간 {R10.effectiveDate} ~ {R11.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_11}</div>
    <p className="mt-2">
      {R10.effectiveDate} 6차 개정(이전 처리방침 적용 기간 {R9.effectiveDate} ~ {R10.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_10}</div>
    <p className="mt-2">
      {R9.effectiveDate} 5차 개정(이전 처리방침 적용 기간 {R8.effectiveDate} ~ {R9.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_9}</div>
    <p className="mt-2">
      {R8.effectiveDate} 4차 개정(이전 처리방침 적용 기간 {R7.effectiveDate} ~ {R8.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_8}</div>
    <p className="mt-2">
      {R7.effectiveDate} 3차 개정(이전 처리방침 적용 기간 {R6.effectiveDate} ~ {R7.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_7}</div>
    <p className="mt-2">
      {R6.effectiveDate} 2차 개정(이전 처리방침 적용 기간 {R5.effectiveDate} ~ {R6.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_6}</div>
    <p className="mt-2">
      {R5.effectiveDate} 1차 개정(이전 처리방침 적용 기간 {R4.effectiveDate} ~ {R5.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_5}</div>
    <p className="mt-2">
      {R4.effectiveDate} 개정(이전 처리방침 적용 기간 {R3.effectiveDate} ~ {R4.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_4}</div>
    <p className="mt-2">
      {R3.effectiveDate} 개정(이전 처리방침 적용 기간 {r1 ? R.effectiveDate : R2.effectiveDate} ~ {R3.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_3}</div>
    {r1 ? (
      <>
        <p className="mt-2">
          {R.effectiveDate} 개정(이전 처리방침 적용 기간 {R2.effectiveDate} ~ {R.previousEndDate})
        </p>
        <div className="mt-1">{CHANGE_LIST}</div>
      </>
    ) : null}
    <p className="mt-2">
      {R2.effectiveDate} 개정(이전 처리방침 적용 기간 {B.effectiveDate} ~ {R2.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST_2}</div>
  </>
);

export default function PrivacyPage() {
  return (
    <LegalPage title="개인정보처리방침">
      <p>
        {B.name}(이하 &quot;회사&quot;)는 「개인정보 보호법」에 따라 이용자의 개인정보를 보호하고 관련 고충을 신속하게 처리하기 위해 다음과 같이 개인정보처리방침을 정합니다.
      </p>

      <Rev pick={(r1, r2) => (r1 && r2 ? null : <>{r1 ? null : REVISION_NOTICE}{r2 ? null : REVISION_NOTICE_2}</>)} />

      <Art n={1} title="처리하는 개인정보와 목적">
        <p className="mb-2">회사는 리포트 작성과 발송, 제자 상담, 결제 처리에 필요한 최소한의 개인정보만 처리합니다. 제자 상담소 회원의 정보는 가입한 이용자에게서만 받습니다. 가입하지 않은 이용자가 제자에게 질문을 보내면 답을 보여 주는 데 필요한 정보만 잠시 처리합니다.</p>
        <Rev pick={(r1, r2) => <Table head={ART1_HEAD} rows={[...ART1_ROWS, ...(r2 ? [ART1_CHAT_ROW] : []), ...ART1_MEMBER_ROWS, ...ART1_REVIEW_ROWS, ...(r1 ? [ART1_META_ROW] : [])]} />} />
        {ART1_KAKAO_NOTE}
        <p className="mt-2">카드번호 등 결제 수단 정보는 결제대행사(토스페이먼츠)가 직접 처리하며, 회사는 이를 저장하지 않습니다.</p>
      </Art>

      <Art n={2} title="처리 근거">
        <p>
          회사는 이용자와의 계약 이행을 위해 위 정보를 처리합니다(「개인정보 보호법」 제15조 제1항 제4호). 결제 기록 보관은 「전자상거래 등에서의 소비자보호에 관한 법률」에 따른
          의무입니다.
        </p>
        <Rev pick={(_r1, r2) => (r2 ? <p className="mt-2">결제 전 무료 상담과 가입 전 제자 상담은 이용자가 요청한 상담을 제공하기 위해 처리합니다(「개인정보 보호법」 제15조 제1항 제4호).</p> : null)} />
      </Art>

      <Art n={3} title="보유 기간과 파기">
        <Table
          head={["정보", "보유 기간"]}
          rows={[
            ["리포트 입력 정보", "리포트 발송 완료 즉시 파기. 발송되지 않은 경우(이메일을 적지 않은 경우 포함) 결제 후 72시간 안에 파기"],
            ["작성된 리포트", "완성일(화면 공개일)로부터 30일(열람 기간). 기간이 끝나면 자동 파기"],
            ["이메일 주소와 결제 기록", "계약 또는 청약철회 등에 관한 기록, 대금결제와 재화 등의 공급에 관한 기록 5년"],
            ["제자 상담소 회원 정보, 사주 목록, 상담 내용, 복주머니 기록", "탈퇴할 때까지(탈퇴하면 바로 파기). 사주 목록에서 지운 사람의 정보는 바로 파기. 상담 내용은 제자마다 최근 100개까지"],
            ["후기", "리포트 후기는 이용자가 삭제를 요구할 때까지, 제자 상담 후기는 탈퇴하거나 삭제를 요구할 때까지(바로 파기)"],
            ["가입 전 제자 상담 정보", "마지막으로 질문하거나 결제한 때부터 최대 24시간(자동 파기). 그 안에 가입하면 회원 정보와 상담 내용으로 옮기고 바로 파기. 결제한 주문 기록은 아래 법정 기간 동안 보관"],
            ["로그인 상태 / 이메일 인증번호 / 카카오 로그인 중에 맡긴 생년월일과 질문", "90일 / 10분 / 1시간"],
            ["무료 답과 할인 확인용 기기 번호와 확인값", "마지막으로 확인한 날부터 400일(탈퇴해도 이 기간까지 보관한 뒤 자동 파기)"],
            ["소비자 불만·분쟁 처리 기록", "3년"],
            ["접속 기록", "3개월(「통신비밀보호법」)"],
          ]}
        />
        <Rev pick={(_r1, r2) => (r2 ? <p className="mt-2">결제 전 무료 상담의 대화(상담 질문과 답)는 회사 서버에 저장하지 않고 이용자 화면에만 보입니다. 첫 질문은 이용자가 결제하면 리포트 입력 정보(질문)로 함께 처리합니다.</p> : null)} />
        <p className="mt-2">
          파기는 전자 파일을 복구할 수 없는 방법으로 삭제하는 방식으로 합니다. 법령에 따라 보관하는 정보는 다른 정보와 분리해 보관하며, 보관 목적 외에는 이용하지 않습니다.
        </p>
      </Art>

      <Art n={4} title="개인정보 처리의 위탁">
        <p className="mb-2">
          회사는 서비스 제공을 위해 다음과 같이 개인정보 처리 업무를 위탁합니다. 위탁 계약 시 위탁업무 수행 목적 외 처리 금지, 안전성 확보 조치, 재위탁 제한 등을 정하고 수탁자를
          관리·감독합니다.
        </p>
        <Rev pick={(_r1, r2) => (r2 ? ART4_TABLE_R2 : ART4_TABLE)} />
      </Art>

      <Art n={5} title="개인정보의 국외 이전">
        <p className="mb-2">
          회사는 이용자와의 계약 이행을 위해 다음과 같이 개인정보 처리를 국외에 위탁·보관합니다(「개인정보 보호법」 제28조의8 제1항 제3호). 이전은 주문 처리 시점에 암호화된
          네트워크로 전송하는 방식입니다.
        </p>
        <Rev pick={(r1, r2) => <Table head={ART5_HEAD} rows={[r2 ? ART5_ANTHROPIC_ROW_2 : ART5_ROWS[0], ...ART5_ROWS.slice(1), ...(r1 ? [ART5_META_ROW] : [])]} />} />
        <Rev pick={(r1) => (r1 ? ART5_NOTE_AFTER : ART5_NOTE_BEFORE)} />
        <Rev
          pick={(_r1, r2) =>
            r2 ? (
              <p className="mt-2">
                결제 전 무료 상담을 위한 Anthropic, PBC로의 이전은 이용자가 상담 질문을 보낼 때마다 암호화된 네트워크로 전송합니다. 무료 상담을 이용하지 않아도 서비스를
                구매·이용할 수 있습니다. 가입하기 전에 제자에게 질문을 보낼 때도 성별, 생년월일·출생 시각과 질문을 같은 방식으로 전송합니다. 이를 원하지 않으면 &apos;내 정보&apos; 화면에서 먼저
                가입한 뒤 질문할 수 있습니다.
              </p>
            ) : null
          }
        />
      </Art>

      <Art n={6} title="개인정보의 제3자 제공">
        <p>
          회사는 이용자의 개인정보를 제3자에게 제공하지 않습니다. 다만 법령에 특별한 규정이 있거나 수사기관이 법령에 정한 절차에 따라 요구하는 경우는 예외로 합니다.
        </p>
      </Art>

      <Art n={7} title="이용자의 권리와 행사 방법">
        <Ol
          items={[
            "이용자는 회사에 개인정보 열람, 정정, 삭제, 처리정지를 요구할 수 있습니다.",
            `요구는 ${B.email}로 할 수 있으며, 회사는 본인 확인 후 10일 안에 조치합니다.`,
            "이용자가 리포트 삭제를 요구하면 30일 보관 기간 전이라도 즉시 파기합니다. 다만 법령에 따라 보관하는 결제 기록은 삭제할 수 없습니다.",
            "제자 상담소 회원은 '내 정보' 화면에서 사주 목록을 고치거나 지울 수 있고, 언제든 탈퇴할 수 있습니다. 탈퇴하면 회원 정보와 사주 목록, 상담 내용, 제자 상담 후기를 바로 파기하고, 카카오로 가입한 회원은 카카오와의 연결도 끊습니다. 24시간 할인을 다시 받지 못하게 하는 확인값은 제3조의 기간까지 보관합니다.",
          ]}
        />
      </Art>

      <Art n={8} title="안전성 확보 조치">
        <Ol
          items={[
            "전송 구간 암호화(HTTPS)와 저장 정보 암호화·접근 통제",
            "리포트 열람 링크에 추측할 수 없는 고유 토큰 적용",
            "운영 기록(로그)에 이름, 생년월일, 질문 등 입력 정보를 남기지 않음",
            "개인정보 처리 담당자 최소화와 보유 기간이 지난 정보 자동 파기",
          ]}
        />
      </Art>

      <Art n={9} title="자동 수집 장치">
        <Rev pick={(r1, r2) => (<>{r1 ? ART9_AFTER : ART9_BEFORE}{r2 ? ART9_R2_LINE : null}{ART9_R4_LINE}{ART9_PEOPLE_LINE}{ART9_R3_LINE}{ART9_R5_LINE}{ART9_R6_LINE}{ART9_R7_LINE}{ART9_R8_LINE}</>)} />
      </Art>

      <Art n={10} title="만 14세 미만 아동">
        <p>회사는 만 14세 미만 아동의 개인정보를 처리하지 않으며, 만 14세 미만은 서비스를 이용할 수 없습니다.</p>
      </Art>

      <Art n={11} title="개인정보 보호책임자">
        <Table
          head={["구분", "내용"]}
          rows={[
            ["성명·직위", `${B.privacyOfficer}, 대표`],
            ["연락처", `${B.email}, ${B.phone}`],
          ]}
        />
      </Art>

      <Art n={12} title="권익침해 구제 방법">
        <p className="mb-1">이용자는 아래 기관에 개인정보 침해에 대한 신고나 상담을 할 수 있습니다.</p>
        <ul className="list-disc space-y-0.5 pl-5 marker:text-white/45">
          <li>개인정보침해신고센터: privacy.kisa.or.kr, 국번 없이 118</li>
          <li>개인정보분쟁조정위원회: www.kopico.go.kr, 1833-6972</li>
          <li>대검찰청: www.spo.go.kr, 국번 없이 1301</li>
          <li>경찰청: ecrm.police.go.kr, 국번 없이 182</li>
        </ul>
      </Art>

      <Art n={13} title="처리방침의 변경">
        <Rev pick={(r1, r2) => (r2 ? art13New(r1) : ART13_BEFORE)} />
      </Art>
    </LegalPage>
  );
}
