"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { countable, pingOnline, PING_MS } from "@/lib/online-client";

/** 화면이 보이는 동안 다녀갔다고 알리고 첫 화면의 숫자를 받아 둔다(lib/online.ts). 다른 앱으로 넘어가 있는 동안에는 보내지 않는다 */
export function OnlinePing() {
  const on = countable(usePathname());
  useEffect(() => {
    if (!on) return;
    const ping = () => void (document.visibilityState === "visible" && pingOnline());
    ping();
    const timer = setInterval(ping, PING_MS);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [on]);
  return null;
}
