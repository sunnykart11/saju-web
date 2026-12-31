"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { loadRetryUrl, REPORT_RETRY } from "@/lib/pay-retry";

/** 다시 결제하기: 복주머니를 사던 중이면 충전 화면으로, 아니면 리포트의 결제 전 화면으로 */
export function RetryLink() {
  const [href, setHref] = useState(REPORT_RETRY);
  useEffect(() => queueMicrotask(() => setHref(loadRetryUrl())), []);
  return (
    <Link href={href} className="rounded-xl bg-[#F5C76B] px-6 py-3 text-[14px] font-semibold text-[#2B1E3F]" data-testid="retry-pay">
      다시 결제하기
    </Link>
  );
}
