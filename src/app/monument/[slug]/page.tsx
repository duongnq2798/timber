import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { JSX } from "react";
import { getMonument, listMonuments, MONUMENT_REGISTRY } from "@/lib/monument";
import { MonumentViewer } from "@/ui/MonumentViewer";

type MonumentPageProps = {
  params: Promise<{ slug: string }>;
};


export function generateStaticParams(): { slug: string }[] {
  return listMonuments().map((monument) => ({ slug: monument.slug }));
}

function findMonumentId(slug: string): string | null {
  const entry = MONUMENT_REGISTRY.monuments.find(
    (monument) => monument.slug === slug || monument.id === slug,
  );
  return entry === undefined ? null : entry.id;
}

export async function generateMetadata({
  params,
}: MonumentPageProps): Promise<Metadata> {
  const { slug } = await params;
  const id = findMonumentId(slug);
  if (id === null) {
    return { title: "Không tìm thấy · Timber · Mộc Bản" };
  }
  const monument = getMonument(id);
  const title = `${monument.name.vi} · ${monument.name.en} — Timber · Mộc Bản`;
  const description =
    id === "khue-van-cac"
      ? "Khuê Văn Các kể lại bằng không gian 3D có trích dẫn nguồn — một khung CAD, hai hoàn thiện: Mộc bản & Hoàn thiện di sản."
      : "Chùa Một Cột kể lại bằng không gian 3D có trích dẫn nguồn — một khung CAD, hai hoàn thiện: Mộc bản & Hoàn thiện di sản.";
  return {
    title,
    description,
    openGraph: { title, description, url: `/monument/${monument.slug}` },
    twitter: { title, description },
  };
}

export default async function MonumentPage({
  params,
}: MonumentPageProps): Promise<JSX.Element> {
  const { slug } = await params;
  const id = findMonumentId(slug);
  if (id === null) {
    notFound();
  }
  return <MonumentViewer monumentId={id} showBackToAtlas />;
}
