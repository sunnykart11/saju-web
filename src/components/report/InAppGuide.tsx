"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { externalOpenUrl, IN_APP_NAME, inAppBrowserOf, isAndroidUa, type InAppKind } from "@/lib/in-app-browser";

type Ask = { what: string; hereHref?: string };
type Ctx = { kind: InAppKind | null; ask: (a: Ask) => void };

const InAppCtx = createContext<Ctx>({ kind: null, ask: () => undefined });

/** 앱 안 브라우저면 파일 버튼을 누를 때 바깥 브라우저로 열라는 안내 창을 띄운다(아니면 아무것도 하지 않는다) */
export const useInAppGuide = () => useContext(InAppCtx);

export function InAppGuideProvider({ children }: { children: ReactNode }) {
  const [kind, setKind] = useState<InAppKind | null>(null);
  const [ua, setUa] = useState("");
  const [asked, setAsked] = useState<Ask | null>(null);
  useEffect(() => {
    queueMicrotask(() => {
      setUa(navigator.userAgent);
      setKind(inAppBrowserOf(navigator.userAgent));
    });
  }, []);
  const ask = useCallback((a: Ask) => setAsked(a), []);
  const external = kind && asked ? externalOpenUrl(kind, window.location.href, ua) : null;
  const android = isAndroidUa(ua);
  return (
    <InAppCtx.Provider value={{ kind, ask }}>
      {children}
      {kind && asked ? (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-3" role="dialog" aria-modal="true" aria-label="바깥 브라우저로 열기" onClick={() => setAsked(null)} data-testid="in-app-guide">
          <div className="w-full max-w-[360px] rounded-2xl bg-[#2B1E3F] px-5 py-5 text-left text-[#F5F0E8]" onClick={(e) => e.stopPropagation()}>
            <p className="text-[15px] font-semibold">{IN_APP_NAME[kind]} 안에서는 {asked.what}을(를) 바로 저장할 수 없어</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-white/70">
              {android ? "크롬" : "사파리"}로 이 리포트를 열면 버튼 한 번에 바로 받아져. 리포트 주소는 그대로야.
            </p>
            {external ? (
              <a href={external} className="pressable mt-4 block w-full rounded-xl bg-[#C9A35B] py-3 text-center text-[15px] font-semibold text-[#2B1E3F]" data-testid="in-app-open-external">
                {android ? "크롬으로 열기" : "브라우저로 열기"}
              </a>
            ) : (
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-[13px] text-white/85">
                <li>오른쪽 위(또는 아래)의 <b>⋯</b> 를 눌러</li>
                <li>
                  <b>&lsquo;외부 브라우저에서 열기&rsquo;</b>(또는 &lsquo;Safari로 열기&rsquo;)를 골라 줘
                </li>
              </ol>
            )}
            <div className="mt-3 flex items-center justify-between gap-2 text-[12.5px]">
              {asked.hereHref ? (
                <a href={asked.hereHref} onClick={() => setAsked(null)} className="text-white/55 underline underline-offset-2">
                  그래도 여기서 받기
                </a>
              ) : (
                <span className="text-white/45">그림은 길게 눌러 저장해 볼 수도 있어</span>
              )}
              <button type="button" onClick={() => setAsked(null)} className="rounded-full border border-white/30 px-4 py-1.5 text-white/80">
                닫기
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </InAppCtx.Provider>
  );
}

/** 안쪽 링크(캘린더 파일 등)를 앱 안 브라우저에서 누르면 바로 넘기지 않고 안내 창을 띄운다 */
export function InAppLinkGuard({ what, children }: { what: string; children: ReactNode }) {
  const inApp = useInAppGuide();
  return (
    <div
      onClickCapture={(e) => {
        const a = (e.target as HTMLElement).closest("a");
        if (!inApp.kind || !a) return;
        e.preventDefault();
        e.stopPropagation();
        inApp.ask({ what, hereHref: a.href });
      }}
    >
      {children}
    </div>
  );
}
