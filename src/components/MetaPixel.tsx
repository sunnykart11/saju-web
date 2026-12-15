import { Suspense } from "react";
import Script from "next/script";
import { connection } from "next/server";
import { privacyRevisionInEffect } from "@/config/privacy-revision";
import { metaPixelBaseCode, validMetaPixelId } from "@/lib/metaPixel";
import { MetaPixelPageViews } from "./MetaPixelPageViews";

/**
 * Meta 픽셀 기본 코드. NEXT_PUBLIC_META_PIXEL_ID가 있고 개인정보처리방침 개정(Meta 픽셀 고지)이 시행된 뒤에만 넣는다.
 * 시행 여부는 요청 시각으로 정하므로 시행일에 다시 배포하지 않아도 켜진다.
 */
async function MetaPixelBody() {
  await connection();
  const id = validMetaPixelId(process.env.NEXT_PUBLIC_META_PIXEL_ID);
  if (!id || !privacyRevisionInEffect(new Date())) return null;
  return (
    <>
      <Script id="meta-pixel" strategy="afterInteractive">
        {metaPixelBaseCode(id)}
      </Script>
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element -- Meta 픽셀 noscript 표준 태그 */}
        <img height="1" width="1" style={{ display: "none" }} alt="" src={`https://www.facebook.com/tr?id=${id}&ev=PageView&noscript=1`} />
      </noscript>
      <MetaPixelPageViews />
    </>
  );
}

export function MetaPixel() {
  return (
    <Suspense fallback={null}>
      <MetaPixelBody />
    </Suspense>
  );
}
