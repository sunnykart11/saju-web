"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { MeInfo } from "@/app/api/member/me/route";
import { DEAL_TEXT } from "@/config/pouch";
import { trackAskStep } from "@/lib/analytics-events";
import { LoginSheet } from "./LoginSheet";

/** 리포트를 기다리는 화면이 뜨고 나서 가입을 권하기까지. 먼저 나오는 안내와 이메일 칸을 볼 시간을 준다 */
const WAIT_MS = 6000;
const KEY = "saju-web:join-asked";

/** 이 주문에서 이미 권했는가. 저장소를 못 쓰면 권하지 않는다(새로고침할 때마다 뜨지 않게) */
function firstAsk(orderId: string): boolean {
  try {
    if (localStorage.getItem(KEY) === orderId) return false;
    localStorage.setItem(KEY, orderId);
    return true;
  } catch {
    return false;
  }
}

/** 이메일을 적는 중인가(PDF를 받을 주소, report/MailBox.tsx) */
const typing = (): boolean => {
  const mail = document.querySelector<HTMLInputElement>('[data-testid="mail-input"]');
  return Boolean(mail && (mail.value.trim() || mail === document.activeElement));
};

/** 가입하지 않은 손님인가. 가입 선물을 없앤 뒤로(2027-01-02) 권하는 까닭은 대화 보관과 24시간 할인이다 */
export const canInvite = (me: MeInfo): boolean => me.open && !me.member && (me.kakao || me.email);

async function readMe(): Promise<MeInfo | null> {
  try {
    const res = await fetch("/api/member/me", { cache: "no-store" });
    return res.ok ? ((await res.json()) as MeInfo) : null;
  } catch {
    return null;
  }
}

/**
 * 전체 사주를 결제한 손님에게 리포트를 기다리는 동안 가입을 한 번 권한다(2027-01-01 사용자 결정). 가입하면 첫 화면으로 가서 제자에게 바로 물을 수 있다.
 * waiting: 리포트를 만드는 중이다. 창이 떠 있는 동안 리포트가 완성돼도 적던 것을 잃지 않게 닫지 않는다.
 */
export function JoinWhileWaiting({ orderId, waiting }: { orderId: string; waiting: boolean }) {
  const router = useRouter();
  const [me, setMe] = useState<MeInfo | null>(null);

  useEffect(() => {
    if (!waiting) return;
    let alive = true;
    let timer = setTimeout(function look() {
      if (typing()) return void (timer = setTimeout(look, 1000));
      void readMe().then((info) => {
        if (!info || !alive || !canInvite(info) || !firstAsk(orderId)) return;
        setMe(info);
        trackAskStep("wait_join_view");
      });
    }, WAIT_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [waiting, orderId]);

  // 떠난 화면은 지워지지 않고 숨어 있다. 가입하고 첫 화면으로 갔다가 돌아왔을 때 창이 열려 있지 않게 한다
  useEffect(() => () => queueMicrotask(() => setMe(null)), []);

  return me ? (
    <LoginSheet
      title="기다리는 동안 하나 물어볼래?"
      sub={`회원가입하면 혜안아씨의 제자들과 나눈 이야기를 보관하고, ${DEAL_TEXT}. 리포트는 그동안에도 계속 만들어지고, 첫 화면 맨 위에서 다시 볼 수 있어.`}
      methods={me}
      back="/me"
      accent="#C9A35B"
      onDone={() => router.push("/ask")}
      onClose={() => setMe(null)}
    />
  ) : null;
}
