import Link from "next/link";
import { BUSINESS as B } from "@/config/business";
import { discipleMode } from "@/config/disciples";

/** 모든 화면 하단: 서비스 고지·청소년 보호 문구·사업자 정보(전자상거래법 표시 사항)·약관 링크 */
export function SiteFooter() {
  const open = discipleMode() === "open";
  return (
    <footer className="mx-auto w-full max-w-[420px] border-t border-white/10 px-5 pt-6 pb-28 text-[11px] leading-[1.75] text-white/45" data-site-footer>
      <p>
        {open ? "혜안아씨 리포트와 제자들의 답은" : "혜안아씨 리포트는"} 전통 명리학으로 계산한 사주를 바탕으로 생성형 AI가 풀어 쓴 참고용 콘텐츠예요. 특정 결과를 보장하지 않으며, 건강·법률·재정 문제는 전문가와 상의해 주세요.
      </p>
      <p className="mt-2">만 14세 미만은 이용할 수 없고, 만 19세 미만은 보호자(법정대리인)의 동의를 받아 이용해 주세요. 보호자 동의 없이 결제한 경우 전액 환불해 드려요.</p>
      <nav className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-white/70">
        <Link href="/terms" className="hover:underline">
          이용약관
        </Link>
        {open ? (
          <Link href="/member-terms" className="hover:underline">
            회원 약관
          </Link>
        ) : null}
        <Link href="/privacy" className="font-semibold text-white/90 hover:underline">
          개인정보처리방침
        </Link>
        <Link href="/refund" className="hover:underline">
          환불 규정
        </Link>
      </nav>
      <address className="mt-3 not-italic">
        상호 {B.name} | 대표 {B.owner}
        <br />
        사업자등록번호 {B.bizNo}{" "}
        <a href={B.bizInfoUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          사업자정보확인
        </a>
        <br />
        통신판매업 신고번호 {B.mailOrderNo}
        <br />
        주소 {B.address}
        <br />
        고객센터 <a href={`mailto:${B.email}`}>{B.email}</a> | <a href={`tel:${B.phone.replace(/-/g, "")}`}>{B.phone}</a>
        <br />
        개인정보 보호책임자 {B.privacyOfficer} | 호스팅 서비스 제공자 {B.hosting}
      </address>
      {/* 결제 전 무료 상담의 국외 전송 안내(처리방침 2차 개정 제5조) — 맨 아래 옅은 글씨(2026-12-21: 버튼 가까이 있으면 누르기를 꺼리게 했다) */}
      <p className="mt-3 text-[10.5px] text-white/30" data-testid="chat-transfer-note">
        무료 상담{open ? "과 제자 상담" : ""} 질문은 답변 작성을 위해 Anthropic(미국)으로 보내져요(이름·이메일 제외).{" "}
        <Link href="/privacy" className="underline underline-offset-2">
          자세히
        </Link>
      </p>
    </footer>
  );
}
