import { notFound } from "next/navigation";
import type { ReactNode } from "react";

/** /dev/* 는 프로덕션에서 숨긴다 */
export default function DevLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === "production") notFound();
  return children;
}
