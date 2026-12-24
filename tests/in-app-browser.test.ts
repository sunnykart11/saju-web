/** 앱 안 브라우저 파일 받기 안내(2026-12-24) · 후기 칸 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { externalOpenUrl, inAppBrowserOf } from "../src/lib/in-app-browser.ts";

const IG_ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.230 Mobile Safari/537.36 Instagram 312.0.0.32.112 Android (34/14; 480dpi; 1080x2340; samsung; SM-S918N; dm3q; qcom; ko_KR; 548323748)";
const IG_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0.0.24.110 (iPhone15,2; iOS 17_1; ko_KR; ko; scale=3.00; 1179x2556; 548230133)";
const KAKAO = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.5";
const CHROME = "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1";
const URL_ = "https://www.hyeanassi.kr/report/o_abc?t=tok";

describe("앱 안 브라우저 알아보기", () => {
  it("인스타그램·카카오톡은 앱 안, 크롬·사파리는 아님", () => {
    assert.equal(inAppBrowserOf(IG_ANDROID), "instagram");
    assert.equal(inAppBrowserOf(IG_IOS), "instagram");
    assert.equal(inAppBrowserOf(KAKAO), "kakao");
    assert.equal(inAppBrowserOf(CHROME), null);
    assert.equal(inAppBrowserOf(SAFARI), null);
  });

  it("바깥 브라우저 주소: 안드로이드는 크롬 intent, 카카오톡은 자체 주소, 아이폰 인스타는 메뉴 안내(null)", () => {
    assert.equal(externalOpenUrl("instagram", URL_, IG_ANDROID), `intent://www.hyeanassi.kr/report/o_abc?t=tok#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(URL_)};end`);
    assert.equal(externalOpenUrl("kakao", URL_, KAKAO), `kakaotalk://web/openExternal?url=${encodeURIComponent(URL_)}`);
    assert.equal(externalOpenUrl("instagram", URL_, IG_IOS), null);
  });

  it("PDF·캘린더·배경화면 버튼이 앱 안 브라우저에서는 안내 창을 띄운다", () => {
    const mail = fs.readFileSync("src/components/report/MailBox.tsx", "utf8");
    assert.match(mail, /inApp\.ask\(\{ what: "PDF", hereHref: href \}\)/);
    const wall = fs.readFileSync("src/components/report/WallpaperCalendar.tsx", "utf8");
    assert.match(wall, /inApp\.ask\(\{ what: "배경화면 이미지" \}\)/);
    assert.match(wall, /inApp\.ask\(\{ what: "배경화면 12장" \}\)/);
    const view = fs.readFileSync("src/components/ReportView.tsx", "utf8");
    assert.match(view, /<InAppLinkGuard what="캘린더 파일">/);
    assert.match(view, /<InAppGuideProvider>/);
  });
});

describe("후기 칸(2026-12-24)", () => {
  it("별은 크게, 보여 줄 이름은 비워 두고(별표 없이) 예시만", () => {
    const form = fs.readFileSync("src/components/ReviewForm.tsx", "utf8");
    assert.match(form, /text-\[40px\] leading-none/);
    assert.match(form, /placeholder="예: 지민, 30대 직장인"/);
    assert.match(fs.readFileSync("src/components/ReportView.tsx", "utf8"), /defaultName="" \/>/);
  });
});
