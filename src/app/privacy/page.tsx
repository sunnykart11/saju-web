import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { Art, LegalPage, Ol, Table } from "@/components/legal/LegalPage";
import { BUSINESS as B } from "@/config/business";
import { PRIVACY_REVISION as R, PRIVACY_REVISION_2 as R2, privacyStage } from "@/config/privacy-revision";

export const metadata: Metadata = { title: "개인정보처리방침 · 혜안아씨" };

/** 리포트 작성에 쓰는 입력 항목 — 입력 단계(IntakeSteps)·결제 전 화면 선택 항목과 같아야 한다 */
const INPUT_ITEMS =
  "이름 또는 호칭, 성별, 생년월일과 양력·음력 구분, 출생 시각(모르면 미입력), 혼인 상태, 연애 상태(미혼·이혼·사별인 경우), 자녀 유무, 직업 상태, 고민 분야";

const ART1_HEAD = ["구분", "항목", "목적"];
const ART1_ROWS: ReactNode[][] = [
  ["리포트 입력 정보(필수)", INPUT_ITEMS, "사주 계산과 개인 맞춤 리포트 작성"],
  ["리포트 입력 정보(선택)", "이용자가 적은 질문", "질문에 대한 답변 작성"],
  ["연락 정보(필수)", "이메일 주소", "리포트 발송(첨부 파일·열람 링크), 문의 응대"],
  ["결제 정보", "주문번호, 결제 금액, 결제 일시, 결제 수단 종류, 승인 정보", "결제 확인, 환불, 법정 기록 보관"],
  ["자동 수집 정보", "접속 IP 주소, 접속 일시, 브라우저·기기 정보", "부정 이용 방지, 장애 대응"],
];
/** Meta 픽셀 — 이벤트 값은 src/lib/metaPixel.ts와 같아야 한다 */
const META_ITEMS =
  "쿠키 식별자(_fbp), 방문한 페이지 주소(리포트 화면 제외), 상품 조회·결제창 열기·구매 여부와 상품명·결제 금액·주문번호, 접속 IP 주소, 브라우저·기기 정보";
const ART1_META_ROW: ReactNode[] = ["광고 쿠키·행태정보(자동 수집)", META_ITEMS, "광고 성과 측정, 맞춤형 광고(제9조)"];
/** 2차 개정: 결제 전 무료 상담 — 대화 화면 동의 문구(lib/chat/lines.ts CHAT_CONSENT_ITEMS)와 같아야 한다 */
const ART1_CHAT_ROW: ReactNode[] = ["결제 전 무료 상담 정보(선택)", "생년월일·출생 시각·성별·고민 분야, 상담 질문", "결제 전 무료 상담(혜안아씨와의 대화) 답변 작성"];

const ART4_ROWS = (anthropic: string): ReactNode[][] => [
  ["토스페이먼츠 주식회사", "결제 처리, 결제 취소·환불"],
  ["Anthropic, PBC", anthropic],
  ["Vercel Inc.", "웹사이트 호스팅, 리포트 화면 제공, 방문 통계"],
  ["Upstash, Inc.", "주문·리포트 임시 저장, 작업 처리"],
  ["Plus Five Five, Inc.(Resend)", "이메일 발송"],
];
const ART4_TABLE = <Table head={["수탁자", "위탁 업무"]} rows={ART4_ROWS("리포트 문장 작성(생성형 인공지능)")} />;
const ART4_TABLE_R2 = <Table head={["수탁자", "위탁 업무"]} rows={ART4_ROWS("리포트 문장 작성, 결제 전 무료 상담 답변 작성(생성형 인공지능)")} />;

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
  ["Upstash, Inc. (support@upstash.com)", "일본", "리포트 입력 정보, 이메일 주소, 작성된 리포트", "주문·리포트 저장과 작업 처리", "제3조의 기간"],
  [
    "Plus Five Five, Inc.(Resend) (support@resend.com)",
    "미국",
    "이메일 주소, 리포트 첨부 파일, 열람 링크",
    "이메일 발송",
    "발송 처리 후 Resend의 보관 정책에 따라 삭제",
  ],
];
const ART5_ANTHROPIC_ROW_2: ReactNode[] = [
  "Anthropic, PBC (privacy@anthropic.com)",
  "미국",
  "성별, 생년월일·출생 시각, 혼인·연애·자녀·직업 상태, 고민 분야, 질문, 사주 계산 결과, 무료 상담의 상담 질문과 앞선 답(이름과 이메일 주소는 전송하지 않음)",
  "리포트 문장 작성, 결제 전 무료 상담 답변 작성",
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
 * 개정 단계별 문구: 1차 개정 전 before, 1차 시행부터 after, 2차 시행부터 r2(없으면 after).
 * 요청 시각으로 고르므로 시행일에 다시 배포하지 않아도 바뀐다
 */
async function ByRevisionBody({ before, after, r2 }: { before: ReactNode; after: ReactNode; r2?: ReactNode }) {
  await connection();
  const stage = privacyStage(new Date());
  return <>{stage === 0 ? before : stage === 1 ? after : r2 === undefined ? after : r2}</>;
}
function ByRevision({ before, after, r2 }: { before: ReactNode; after: ReactNode; r2?: ReactNode }) {
  return (
    <Suspense fallback={before}>
      <ByRevisionBody before={before} after={after} r2={r2} />
    </Suspense>
  );
}

const CHANGE_LIST = <Ol items={[...R.changes]} />;
const CHANGE_LIST_2 = <Ol items={[...R2.changes]} />;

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
    <p className="mt-1">아래 내용이 {R2.effectiveDate}부터 바뀝니다. 그 전에도 결제 전 무료 상담은 대화 화면에서 국외 이전에 별도로 동의한 경우에만 이용할 수 있습니다.</p>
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
      쿠키 없이 방문한 페이지, 유입 경로(광고 캠페인 이름 포함), 기기 종류, 국가 정보와 이용 단계(정보 입력 시작·완료, 결제창 열기, 결제 성공·실패와 그 오류 코드)를 익명
      집계로만 처리합니다. 이름, 생년월일, 이메일, 질문 등 입력한 정보는 보내지 않으며 개인을 식별하지 않습니다.
    </p>
    <p className="mt-2">회사는 광고 성과 측정과 맞춤형 광고를 위해 Meta Platforms, Inc.의 Meta 픽셀을 사용하며, Meta가 이 사이트에서 아래 행태정보를 수집·처리하도록 허용합니다.</p>
    <Ol
      items={[
        `수집 항목: ${META_ITEMS}`,
        "수집 방법: 이용자가 사이트를 방문하거나 상품을 보고 결제할 때 브라우저의 쿠키와 스크립트로 자동 수집합니다. 리포트 화면에서는 Meta 픽셀을 불러오지 않습니다.",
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
const ART9_R2 = (
  <>
    {ART9_AFTER}
    <p className="mt-2">결제 전 무료 상담을 기기마다 하루 한 번 제공하기 위해 이용한 날짜만 이용자 브라우저 저장소에 보관하며, 회사 서버로 보내지 않습니다.</p>
  </>
);

const ART13_BEFORE = <p>이 처리방침은 {B.effectiveDate}부터 적용됩니다. 내용이 바뀌면 시행 7일 전부터 사이트에 공지합니다.</p>;

const ART13_AFTER = (
  <>
    <p>
      이 처리방침은 {R.effectiveDate}부터 적용됩니다. 처리하는 개인정보 항목이나 목적이 늘어나는 등 이용자에게 중요한 변경은 시행 7일 전부터, 그 밖의 변경은 시행일에 사이트에
      공지합니다.
    </p>
    <p className="mt-2">
      변경 이력: {R.effectiveDate} 개정(이전 처리방침 적용 기간 {B.effectiveDate} ~ {R.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST}</div>
  </>
);

const ART13_R2 = (
  <>
    <p>
      이 처리방침은 {R2.effectiveDate}부터 적용됩니다. 처리하는 개인정보 항목이나 목적이 늘어나는 등 이용자에게 중요한 변경은 시행 7일 전부터, 그 밖의 변경은 시행일에 사이트에
      공지합니다.
    </p>
    <p className="mt-2">변경 이력: {R2.effectiveDate} 개정(이전 처리방침 적용 기간 {R.effectiveDate} ~ {R2.previousEndDate})</p>
    <div className="mt-1">{CHANGE_LIST_2}</div>
    <p className="mt-2">
      {R.effectiveDate} 개정(이전 처리방침 적용 기간 {B.effectiveDate} ~ {R.previousEndDate})
    </p>
    <div className="mt-1">{CHANGE_LIST}</div>
  </>
);

export default function PrivacyPage() {
  return (
    <LegalPage title="개인정보처리방침">
      <p>
        {B.name}(이하 &quot;회사&quot;)는 「개인정보 보호법」에 따라 이용자의 개인정보를 보호하고 관련 고충을 신속하게 처리하기 위해 다음과 같이 개인정보처리방침을 정합니다.
      </p>

      <ByRevision before={<>{REVISION_NOTICE}{REVISION_NOTICE_2}</>} after={REVISION_NOTICE_2} r2={null} />

      <Art n={1} title="처리하는 개인정보와 목적">
        <p className="mb-2">회사는 리포트 작성과 발송, 결제 처리에 필요한 최소한의 개인정보만 처리합니다.</p>
        <ByRevision
          before={<Table head={ART1_HEAD} rows={ART1_ROWS} />}
          after={<Table head={ART1_HEAD} rows={[...ART1_ROWS, ART1_META_ROW]} />}
          r2={<Table head={ART1_HEAD} rows={[...ART1_ROWS, ART1_CHAT_ROW, ART1_META_ROW]} />}
        />
        <p className="mt-2">카드번호 등 결제 수단 정보는 결제대행사(토스페이먼츠)가 직접 처리하며, 회사는 이를 저장하지 않습니다.</p>
      </Art>

      <Art n={2} title="처리 근거">
        <p>
          회사는 이용자와의 계약 이행을 위해 위 정보를 처리합니다(「개인정보 보호법」 제15조 제1항 제4호). 결제 기록 보관은 「전자상거래 등에서의 소비자보호에 관한 법률」에 따른
          의무입니다.
        </p>
        <ByRevision before={null} after={null} r2={<p className="mt-2">결제 전 무료 상담을 위한 국외 이전은 이용자가 상담 질문을 보내기 전에 받은 별도 동의에 따릅니다(「개인정보 보호법」 제28조의8 제1항 제1호).</p>} />
      </Art>

      <Art n={3} title="보유 기간과 파기">
        <Table
          head={["정보", "보유 기간"]}
          rows={[
            ["리포트 입력 정보", "리포트 발송 완료 즉시 파기. 발송되지 않은 경우 결제 후 72시간 안에 파기"],
            ["작성된 리포트", "발송일로부터 30일(열람 기간). 기간이 끝나면 자동 파기"],
            ["이메일 주소와 결제 기록", "계약 또는 청약철회 등에 관한 기록, 대금결제와 재화 등의 공급에 관한 기록 5년"],
            ["소비자 불만·분쟁 처리 기록", "3년"],
            ["접속 기록", "3개월(「통신비밀보호법」)"],
          ]}
        />
        <ByRevision before={null} after={null} r2={<p className="mt-2">결제 전 무료 상담의 대화(상담 질문과 답)는 회사 서버에 저장하지 않고 이용자 화면에만 보입니다. 첫 질문은 이용자가 결제하면 리포트 입력 정보(질문)로 함께 처리합니다.</p>} />
        <p className="mt-2">
          파기는 전자 파일을 복구할 수 없는 방법으로 삭제하는 방식으로 합니다. 법령에 따라 보관하는 정보는 다른 정보와 분리해 보관하며, 보관 목적 외에는 이용하지 않습니다.
        </p>
      </Art>

      <Art n={4} title="개인정보 처리의 위탁">
        <p className="mb-2">
          회사는 서비스 제공을 위해 다음과 같이 개인정보 처리 업무를 위탁합니다. 위탁 계약 시 위탁업무 수행 목적 외 처리 금지, 안전성 확보 조치, 재위탁 제한 등을 정하고 수탁자를
          관리·감독합니다.
        </p>
        <ByRevision before={ART4_TABLE} after={ART4_TABLE} r2={ART4_TABLE_R2} />
      </Art>

      <Art n={5} title="개인정보의 국외 이전">
        <p className="mb-2">
          회사는 이용자와의 계약 이행을 위해 다음과 같이 개인정보 처리를 국외에 위탁·보관합니다(「개인정보 보호법」 제28조의8 제1항 제3호). 이전은 주문 처리 시점에 암호화된
          네트워크로 전송하는 방식입니다.
        </p>
        <ByRevision
          before={<Table head={ART5_HEAD} rows={ART5_ROWS} />}
          after={<Table head={ART5_HEAD} rows={[...ART5_ROWS, ART5_META_ROW]} />}
          r2={<Table head={ART5_HEAD} rows={[ART5_ANTHROPIC_ROW_2, ...ART5_ROWS.slice(1), ART5_META_ROW]} />}
        />
        <ByRevision before={ART5_NOTE_BEFORE} after={ART5_NOTE_AFTER} />
        <ByRevision
          before={null}
          after={null}
          r2={
            <p className="mt-2">
              결제 전 무료 상담을 위한 Anthropic, PBC로의 이전은 이용자가 대화 화면에서 별도로 동의한 경우에만, 상담 질문을 보낼 때마다 암호화된 네트워크로 전송합니다. 동의하지
              않아도 무료 상담 없이 서비스를 구매·이용할 수 있습니다.
            </p>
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
        <ByRevision before={ART9_BEFORE} after={ART9_AFTER} r2={ART9_R2} />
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
        <ByRevision before={ART13_BEFORE} after={ART13_AFTER} r2={ART13_R2} />
      </Art>
    </LegalPage>
  );
}
