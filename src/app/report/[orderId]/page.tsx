import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { ReportView } from "@/components/ReportView";

/** 메일의 "리포트 화면으로 바로 보기" 링크가 여는 고객 화면. 주소의 t(열람 토큰)로만 열린다. */
export const metadata: Metadata = {
  title: "혜안아씨 리포트",
  robots: { index: false, follow: false },
};

type Props = {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ t?: string | string[] }>;
};

async function Loader({ params, searchParams }: Props) {
  await connection();
  const { orderId } = await params;
  const { t } = await searchParams;
  const token = Array.isArray(t) ? t[0] : t;
  if (!token) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-[375px] items-center justify-center bg-[#1A1228] px-6 text-center text-sm text-white/70">
        링크가 올바르지 않아. 메일의 링크를 다시 눌러 줘.
      </div>
    );
  }
  return <ReportView orderId={orderId} viewToken={token} askJoin />;
}

export default function ReportPage(props: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#1A1228]" />}>
      <Loader {...props} />
    </Suspense>
  );
}
