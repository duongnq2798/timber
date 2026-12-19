import { existsSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, type JSX } from "react";
import { getMonument, listMonuments, MONUMENT_REGISTRY } from "@/lib/monument";
import { MonumentViewer } from "@/ui/MonumentViewer";

type MonumentPageProps = {
  params: Promise<{ slug: string }>;
};

/** Shared fallback card for `/` and any monument without its own OG card. */
const OG_IMAGE = "/og-moc-ban-v6.png";

const MONUMENT_DESCRIPTIONS: Record<string, string> = {
  "khue-van-cac":
    "Explore Khuê Văn Các (Temple of Literature, Hà Nội) in interactive 3D — inspect every cited structural part across Woodblock, Materials, and Finished craft stages.",
  "chua-mot-cot":
    "Explore the One Pillar Pagoda (Hà Nội) in interactive 3D — inspect every cited structural part across Woodblock, Materials, and Finished craft stages.",
  "thap-rua":
    "Explore Turtle Tower (Tháp Rùa, Hoàn Kiếm Lake, Hà Nội) in interactive 3D — inspect every cited structural part across Woodblock, Materials, and Finished craft stages.",
};

/**
 * Per-monument OG card when `public/og-<slug>.png` exists (built by
 * `scripts/build-og-card.mjs`), otherwise the shared Mộc Bản card.
 */
function resolveOgImage(slug: string): string {
  const candidate = `/og-${slug}.png`;
  const file = path.join(process.cwd(), "public", candidate.replace(/^\//, ""));
  return existsSync(file) ? candidate : OG_IMAGE;
}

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
  const ogImage = resolveOgImage(monument.slug);
  const alt =
    ogImage === OG_IMAGE
      ? "Mộc Bản — 3D Atlas of Vietnamese Heritage Architecture"
      : `${monument.name.en} — Mộc Bản 3D Atlas of Vietnamese Heritage Architecture`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: `/monument/${monument.slug}`,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          type: "image/png",
          alt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  };
}

async function MonumentRoute({
  params,
}: MonumentPageProps): Promise<JSX.Element> {
  const { slug } = await params;
  const id = findMonumentId(slug);
  if (id === null) {
    notFound();
  }
  return <MonumentViewer monumentId={id} showBackToAtlas />;
}

export default function MonumentPage({
  params,
}: MonumentPageProps): JSX.Element {
  return (
    <Suspense fallback={null}>
      <MonumentRoute params={params} />
    </Suspense>
  );
}
