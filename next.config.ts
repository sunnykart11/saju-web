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
