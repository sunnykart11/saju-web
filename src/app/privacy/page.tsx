import type { Metadata } from "next";

export const metadata: Metadata = { title: "개인정보 처리 안내" };

/** 개인정보처리방침 자리. 아래는 코드가 실제로 하는 일만 적은 안내이고, 법적 문안은 출시 전에 운영자가 확정해 교체한다 */
export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-[420px] px-6 py-10 text-[14px] leading-relaxed" style={{ background: "#1a1228", color: "#F5F0E8" }}>
      <h1 className="font-serif text-[20px] font-semibold">개인정보 처리 안내</h1>
      <p className="mt-2 text-[12px] text-white/50">정식 처리방침 문안은 출시 전에 확정해 이 자리에 게시합니다.</p>
      <h2 className="mt-8 font-semibold">어떤 정보를 쓰나요</h2>
      <p className="mt-2 text-white/80">이름, 성별, 생년월일·태어난 시간, 혼인 상태, 자녀 유무, 연애 상태(미혼·이혼·사별인 경우), 직업 상태, 고민 분야, (적은 경우) 질문과 리포트 받을 이메일.</p>
      <h2 className="mt-6 font-semibold">결제 후 리포트를 만들 때 AI 서비스(미국)로 전송돼요</h2>
      <p className="mt-2 text-white/80">결제 후 리포트를 작성하는 동안 입력하신 정보가 AI 서비스를 운영하는 해외(미국) 사업자의 서버로 전송되어 처리돼요. 결제 전 미리보기는 AI로 보내지 않고 저희 서버에서 만들어요.</p>
      <h2 className="mt-6 font-semibold">얼마나 보관하나요</h2>
      <p className="mt-2 text-white/80">입력값은 리포트 작성이 끝날 때까지 암호화해 임시 보관하고, 완성된 리포트는 발송 후 30일 동안 열람할 수 있어요.</p>
      <h2 className="mt-6 font-semibold">이용 통계</h2>
      <p className="mt-2 text-white/80">화면 이용 횟수만 우리 서버에 숫자로 셉니다. 이름·생일·질문은 포함하지 않고, 외부 분석·광고 도구로 보내지 않아요.</p>
    </main>
  );
}
