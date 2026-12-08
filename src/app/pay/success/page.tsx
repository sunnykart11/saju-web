import type { Metadata } from "next";
import { Suspense } from "react";
import { PaySuccess } from "./PaySuccess";

export const metadata: Metadata = {
  title: "결제 확인 중",
  robots: { index: false, follow: false },
};

/** 토스 결제 성공 뒤 돌아오는 화면. 서버 승인(/api/pay/confirm)을 거쳐 리포트 화면으로 넘긴다. */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <PaySuccess />
    </Suspense>
  );
}
