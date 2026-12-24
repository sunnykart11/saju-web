/**
 * 앱 안 브라우저(인스타그램·페이스북·스레드·카카오톡·네이버·라인) 알아보기(2026-12-24).
 * 이 브라우저들은 사이트가 파일을 바로 내려받게 하지 못한다: 그림 저장(blob)은 아무 반응이 없고,
 * PDF·캘린더 파일은 앱이 "보고 있는 웹사이트에서 나갑니다" 창을 띄운 뒤 다른 앱으로 넘긴다.
 * 그래서 이 브라우저에서는 크롬·사파리로 같은 리포트 주소를 열게 안내한다(거기서는 버튼 한 번에 바로 받아진다).
 */
export type InAppKind = "instagram" | "facebook" | "threads" | "kakao" | "naver" | "line";

export const IN_APP_NAME: Record<InAppKind, string> = {
  instagram: "인스타그램",
  facebook: "페이스북",
  threads: "스레드",
  kakao: "카카오톡",
  naver: "네이버 앱",
  line: "라인",
};

export function inAppBrowserOf(ua: string): InAppKind | null {
  if (/Barcelona/i.test(ua)) return "threads";
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) return "facebook";
  if (/KAKAOTALK/i.test(ua)) return "kakao";
  if (/NAVER\(inapp/.test(ua)) return "naver";
  if (/\bLine\//i.test(ua)) return "line";
  return null;
}

export const isAndroidUa = (ua: string): boolean => /Android/i.test(ua);

/**
 * 바깥 브라우저로 여는 주소(누르면 바로 열림). 카카오톡은 자체 주소, 안드로이드는 크롬 intent(크롬이 없으면 같은 주소로 되돌아온다).
 * 아이폰의 인스타그램·페이스북 등은 사이트가 사파리를 열 방법이 없어 null(화면에서 메뉴 안내)
 */
export function externalOpenUrl(kind: InAppKind, url: string, ua: string): string | null {
  if (kind === "kakao") return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
  if (isAndroidUa(ua)) {
    const u = new URL(url);
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(":", "")};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
  }
  return null;
}
