import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { JSX } from "react";
import { getMonument, listMonuments, MONUMENT_REGISTRY } from "@/lib/monument";
import { MonumentViewer } from "@/ui/MonumentViewer";

type MonumentPageProps = {
  params: Promise<{ slug: string }>;
};

const OG_IMAGE = "/og-moc-ban-v5.png";

const MONUMENT_DESCRIPTIONS: Record<string, string> = {
  "khue-van-cac":
    "Explore Khuê Văn Các (Temple of Literature, Hà Nội) in interactive 3D — inspect every cited structural part across Woodblock, Materials, and Finished craft stages.",
  "chua-mot-cot":
    "Explore the One Pillar Pagoda (Hà Nội) in interactive 3D — inspect every cited structural part across Woodblock, Materials, and Finished craft stages.",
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
    return { title: "Mộc Bản" };
  }
  const monument = getMonument(id);
  const title = `${monument.name.en} · Mộc Bản`;
  const description =
    MONUMENT_DESCRIPTIONS[id] ??
    `Explore ${monument.name.en} in interactive 3D — inspect every cited structural part across Woodblock, Materials, and Finished craft stages.`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: `/monument/${monument.slug}`,
      images: [
        {
          url: OG_IMAGE,
          width: 1200,
          height: 630,
          type: "image/png",
          alt: "Mộc Bản — 3D Atlas of Vietnamese Heritage Architecture",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [OG_IMAGE],
    },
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
