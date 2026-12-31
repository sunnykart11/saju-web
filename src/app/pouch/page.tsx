import type { Metadata } from "next";
import { PouchScreen } from "@/components/disciple/PouchScreen";

export const metadata: Metadata = { title: "복주머니 충전 · 혜안아씨", robots: { index: false, follow: false } };

export default function PouchPage() {
  return <PouchScreen />;
}
