import Link from "next/link";
import { BUSINESS as B } from "@/config/business";
import { discipleMode } from "@/config/disciples";

/**
 * 모든 화면 하단: 약관 링크와 사업자 정보(전자상거래법 표시 사항)만 둔다. 안내 문구는 두지 않는다(2026-12-31 사용자 결정).
 * AI가 썼다는 것은 결제 전 화면의 자주 묻는 질문·제자 화면·리포트 끝에서, 미성년자 결제와 국외 이전은 결제 동의 줄과 약관·처리방침에서 알린다.
 */
export function SiteFooter() {
  const open = discipleMode() === "open";
  return (
    <footer className="mx-auto w-full max-w-[420px] border-t border-white/10 px-5 pt-6 pb-28 text-[11px] leading-[1.75] text-white/45" data-site-footer>
      <nav className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-white/70">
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
    </footer>
  );
}
