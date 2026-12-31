import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

/** 관리 화면: 검색에 나오지 않게 한다. 열쇠(ADMIN_KEY)가 없으면 API가 아무것도 주지 않는다 */
export const metadata: Metadata = { title: "관리", robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <nav className="mx-auto flex max-w-[720px] gap-4 px-6 pt-5 text-[13px] text-white/70">
        <Link href="/admin/reviews" className="underline underline-offset-4">
          후기
        </Link>
        <Link href="/admin/pouch" className="underline underline-offset-4">
          복주머니 환불
        </Link>
      </nav>
      {children}
    </>
  );
}
