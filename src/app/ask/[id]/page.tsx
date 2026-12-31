import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AskScreen } from "@/components/disciple/AskScreen";
import { Fresh } from "@/components/disciple/Fresh";
import { DISCIPLE_IDS, DISCIPLES, isDiscipleId } from "@/config/disciples";

type Props = { params: Promise<{ id: string }> };

/** 제자 셋의 화면을 미리 만들어 둔다 */
export const generateStaticParams = () => DISCIPLE_IDS.map((id) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: isDiscipleId(id) ? `${DISCIPLES[id].name} · 혜안아씨` : "혜안아씨", robots: { index: false, follow: false } };
}

export default async function AskPage({ params }: Props) {
  const { id } = await params;
  if (!isDiscipleId(id)) notFound();
  return (
    <Fresh>
      <AskScreen key={id} id={id} />
    </Fresh>
  );
}
