import type { Metadata } from "next";
import type { ReactNode } from "react";

/** 관리 화면: 검색에 나오지 않게 한다. 열쇠(ADMIN_KEY)가 없으면 API가 아무것도 주지 않는다 */
export const metadata: Metadata = { title: "관리", robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return children;
}
