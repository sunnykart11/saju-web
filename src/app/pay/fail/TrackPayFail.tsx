"use client";

import { useEffect, useRef } from "react";
import { trackPaymentFail } from "@/lib/analytics-events";

/** 결제 실패·취소 화면에 들어오면 payment_fail(오류 코드만)을 한 번 보낸다 */
export function TrackPayFail({ code }: { code: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    trackPaymentFail(code);
  }, [code]);
  return null;
}
