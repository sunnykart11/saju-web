import type { NextConfig } from "next";

// 개발 서버를 같은 와이파이의 폰으로 열 때(APP_BASE_URL=http://<PC 주소>:포트) 그 주소의 화면 스크립트·HMR을 막지 않는다.
// 이게 없으면 폰 화면이 첫 그림에서 멈춰 "쓰는 중"으로만 보인다. 운영 빌드에는 영향이 없다.
function devOriginHost(): string[] {
  try {
    const u = new URL(process.env.APP_BASE_URL ?? "");
    return /^https?:$/.test(u.protocol) && u.hostname !== "localhost" ? [u.hostname] : [];
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  allowedDevOrigins: devOriginHost(),
  // 메일 PDF(브라우저 바이너리 포함)는 번들하지 않고 서버 패키지로 둔다
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  // 메일 머리 그림은 메일 안에 넣어 보낸다(cid) — 발송 함수가 파일을 읽을 수 있게 함수 묶음에 포함한다.
  // chromium 실행 파일(bin/*.br)은 코드가 경로로만 읽어 자동 추적에 안 잡힌다 — 빠지면 Vercel에서 PDF·배경화면을 못 만들고 HTML 첨부로 나간다
  outputFileTracingIncludes: {
    // 키는 글롭이라 [step]을 그대로 쓰면 글자 묶음으로 읽혀 맞지 않는다
    "/api/jobs/*": ["./public/mail/mail-header.jpg", "./node_modules/@sparticuz/chromium/bin/**"],
    "/api/cron/watchdog": ["./public/mail/mail-header.jpg", "./node_modules/@sparticuz/chromium/bin/**"],
    // 웹 [PDF로 받기](메일 첨부와 같은 A4 PDF)
    "/api/report/*/pdf": ["./node_modules/@sparticuz/chromium/bin/**"],
  },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
