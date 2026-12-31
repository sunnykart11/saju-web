import type { Metadata } from "next";
import { Fresh } from "@/components/disciple/Fresh";
import { MeScreen } from "@/components/disciple/MeScreen";

export const metadata: Metadata = { title: "내 복주머니 · 혜안아씨", robots: { index: false, follow: false } };

export default function MePage() {
  return (
    <Fresh>
      <MeScreen />
    </Fresh>
  );
}
