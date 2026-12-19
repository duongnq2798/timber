import { z } from "zod";
import chuaMotCotDetailJson from "../../data/monuments/chua-mot-cot.detail.json";
import khueVanCacDetailJson from "../../data/monuments/khue-van-cac.detail.json";
import thapRuaDetailJson from "../../data/monuments/thap-rua.detail.json";
import {
  EPISTEMIC_TIER_ORDER,
  EpistemicProvenanceSchema,
  type EpistemicSourceTier,
} from "@/lib/monumentManifest";

const DetailInstanceSchema = z.object({
  id: z.string().min(1),
  provenanceOverride: EpistemicProvenanceSchema.optional(),
});

const DetailEpistemicItemSchema = z.object({
  id: z.string().min(1),
  partId: z.string().min(1),
  titleVi: z.string().optional(),
  titleEn: z.string().optional(),
  tier: z.enum(["plaque_decal", "modular_relief", "hero_sculpt"]),
  epistemicProvenance: EpistemicProvenanceSchema.optional(),
  instances: z.array(DetailInstanceSchema).optional(),
});

const DetailEpistemicManifestSchema = z.object({
  items: z.array(DetailEpistemicItemSchema),
});

/** One Stage 6.5 detail item with its epistemic tier and per-instance overrides. */
export type DetailEpistemicItem = z.infer<typeof DetailEpistemicItemSchema>;

/**
 * Raw Stage 6.5 detail manifests keyed by monument id. A new monument with
 * Stage 6.5 details adds its `data/monuments/<id>.detail.json` import and
 * lists it here; its optional `sceneOverlays` array is then parsed and
 * rendered by `ManifestDetailLayer` with no new component code.
 */
const RAW_DETAIL_MANIFESTS: Readonly<Record<string, unknown>> = {
  "khue-van-cac": khueVanCacDetailJson,
  "chua-mot-cot": chuaMotCotDetailJson,
  "thap-rua": thapRuaDetailJson,
};

const manifestCache = new Map<string, DetailEpistemicItem[]>();

/**
 * Register a raw detail manifest (for example a test fixture or a monument
 * loaded at runtime). `getMonumentDetailSpec` picks up its `sceneOverlays`.
 */
export function registerDetailManifest(monumentId: string, raw: unknown): void {
  (RAW_DETAIL_MANIFESTS as Record<string, unknown>)[monumentId] = raw;
  manifestCache.delete(monumentId);
}

/** The raw detail manifest JSON for one monument, or undefined when absent. */
export function detailManifestRaw(monumentId: string): unknown {
  return RAW_DETAIL_MANIFESTS[monumentId];
}

/** Stage 6.5 detail items for one monument (empty when it has no detail manifest). */
export function detailEpistemicItems(monumentId: string): DetailEpistemicItem[] {
  const cached = manifestCache.get(monumentId);
  if (cached !== undefined) {
    return cached;
  }
  const raw = RAW_DETAIL_MANIFESTS[monumentId];
  const items =
    raw === undefined
      ? []
      : DetailEpistemicManifestSchema.parse(raw).items;
  manifestCache.set(monumentId, items);
  return items;
}

/**
 * Count how many detail items use each epistemic tier: the item's declared
 * tier, plus every distinct per-instance override tier (for example the
 * symmetry-inferred side faces of the couplets).
 */
export function epistemicTierCounts(
  monumentId: string,
): Record<EpistemicSourceTier, number> {
  const counts: Record<EpistemicSourceTier, number> = {
    observed_geometry: 0,
    architectural_inference: 0,
    ai_detail: 0,
  };
  for (const item of detailEpistemicItems(monumentId)) {
    const primary = item.epistemicProvenance?.tier;
    if (primary !== undefined) counts[primary] += 1;
    const overrides = new Set(
      (item.instances ?? [])
        .map((instance) => instance.provenanceOverride?.tier)
        .filter(
          (tier): tier is EpistemicSourceTier =>
            tier !== undefined && tier !== primary,
        ),
    );
    for (const tier of overrides) counts[tier] += 1;
  }
  return counts;
}

/** Stage 6.5 detail items hosted by one part, for the Inspector paradata. */
export function partEpistemicDetails(
  monumentId: string,
  partId: string,
): DetailEpistemicItem[] {
  return detailEpistemicItems(monumentId).filter((item) => item.partId === partId);
}

/** Bilingual title of one Stage 6.5 detail item in the requested language. */
export function detailItemTitle(
  item: Pick<DetailEpistemicItem, "id" | "titleVi" | "titleEn">,
  lang: "vi" | "en",
): string {
  const preferred = lang === "en" ? item.titleEn : item.titleVi;
  const fallback = lang === "en" ? item.titleVi : item.titleEn;
  return preferred ?? fallback ?? item.id;
}

export { EPISTEMIC_TIER_ORDER };
