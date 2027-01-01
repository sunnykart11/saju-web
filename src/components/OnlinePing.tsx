"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { countable, pingOnline, PING_MS, placeOf } from "@/lib/online-client";

/** 화면이 보이는 동안 다녀갔다고(어느 제자의 대화창인지와 함께) 알리고 첫 화면의 숫자를 받아 둔다(lib/online.ts). 다른 앱으로 넘어가 있는 동안에는 보내지 않는다 */
export function OnlinePing() {
  const pathname = usePathname();
  const on = countable(pathname);
  const where = placeOf(pathname);
  useEffect(() => {
    if (!on) return;
    const ping = () => void (document.visibilityState === "visible" && pingOnline(where));
    ping();
    const timer = setInterval(ping, PING_MS);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [on, where]);
  return null;
}
