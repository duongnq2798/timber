import * as THREE from "three";
import { z } from "zod";
import chuaMotCotOverlaysJson from "../../data/monuments/chua-mot-cot.overlays.json";
import thapRuaOverlaysJson from "../../data/monuments/thap-rua.overlays.json";
import type { SemanticMaterialId } from "@/geometry/heritageMaterials";
import { scultaModelRotationY } from "@/geometry/scultaAssets";
import { detailManifestRaw } from "@/lib/epistemicProvenance";
import {
  EPISTEMIC_TIER_ORDER,
  EpistemicSourceTierSchema,
  type EpistemicSourceTier,
} from "@/lib/monumentManifest";
import {
  CAU_DOI,
  CAU_DOI_ATLAS_ORDER,
  GALLERY_FRIEZE,
  HOANH_PHI,
  KVC_DAU_DAO_HOSTS,
  KVC_DAU_DAO_MODEL_URL,
  KVC_DETAILS_MONUMENT_ID,
  LANTERN,
  PILLAR_RELIEF,
  cauDoiPlacements,
  galleryFriezeMatrices,
  hoanhPhiPlacements,
  kvcDauDaoMatrices,
  kvcDetailTextureUrl,
  lanternLayout,
  pillarReliefMatrices,
} from "@/geometry/kvcDetails";

/**
 * Declarative Stage 6.5 overlay system: one typed spec per monument describes
 * every finish-only component detail as reusable primitives (instanced planar
 * relief panels, pierced frieze, framed plaques, couplet atlas boards,
 * instanced GLB sculpts, procedural lanterns). `ManifestDetailLayer` renders
 * any spec — and any `sceneOverlays` array read from
 * `data/monuments/<slug>.detail.json` — with no per-monument component code.
 */

/** Albedo / normal / ORM map URLs of one detail texture set. */
export type DetailTextureSet = {
  albedo: string;
  normal: string;
  orm: string;
};

export type BoardDims = { width: number; height: number; depth: number };

export type FrameDims = {
  width: number;
  height: number;
  depth: number;
  /** Z offset of the backing frame behind the board face (metres). */
  offsetZ: number;
};

/** One board placement in the monument's Sculta frame. */
export type BoardPlacementSpec = {
  position: [number, number, number];
  /** Yaw so the board's +Z face points out of the wall. */
  yaw: number;
  /** Forward tilt about the board's own X axis (radians). */
  tilt?: number;
  /** Board size override; defaults to the group's board dims. */
  size?: [number, number, number];
  /** Column of the shared atlas (couplets_atlas). */
  atlasColumn?: number;
  /** Epistemic tier override for this placement. */
  epistemicTier?: EpistemicSourceTier;
};

type GroupBase = {
  id: string;
  /** CAD part whose landing reveals this group during the build. */
  hostPartId: string;
  epistemicTier?: EpistemicSourceTier;
};

/** Instanced rectangular relief panels (pillar reliefs, glazed pond bays, …). */
export type PlanarPanelsGroup = GroupBase & {
  kind: "planar_panels";
  textures: DetailTextureSet;
  plane: { width: number; height: number };
  matrices: () => THREE.Matrix4[];
  normalScale?: number;
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  alphaTest?: number;
  doubleSide?: boolean;
  repeatU?: number;
};

/** Multi-layer pierced-board strip hanging under an eave or deck edge. */
export type PiercedFriezeGroup = GroupBase & {
  kind: "pierced_frieze";
  textures: DetailTextureSet;
  strip: {
    width: number;
    height: number;
    shellDepth: number;
    shellLayers: number;
    repeatU: number;
  };
  matrices: () => THREE.Matrix4[];
};

/** Molded frame + recessed gilt board (hoành phi plaques). */
export type FramedPlaquesGroup = GroupBase & {
  kind: "framed_plaques";
  textures: DetailTextureSet;
  board: BoardDims;
  frame?: FrameDims;
  placements: () => BoardPlacementSpec[];
};

/** Multi-board vertical couplets sharing one atlas texture. */
export type CoupletsAtlasGroup = GroupBase & {
  kind: "couplets_atlas";
  textures: DetailTextureSet;
  board: BoardDims;
  atlasColumns: number;
  placements: () => BoardPlacementSpec[];
};

/** Instanced GLB sculpts (đầu đao finials, repeated ornaments). */
export type InstancedGlbGroup = GroupBase & {
  kind: "instanced_glb";
  modelUrl: string;
  matrices: () => THREE.Matrix4[];
  /** Optional per-instance host part id: each instance reveals with its own host. */
  instanceHostPartIds?: readonly string[];
} & (
    | {
        /** Keep the GLB's own embedded PBR materials (e.g. Meshy ceramic mosaic). */
        preserveEmbeddedMaterials: true;
        heritageSlot?: SemanticMaterialId;
      }
    | {
        preserveEmbeddedMaterials?: false;
        /** Heritage material slot resolved through `heritageMaterial(slot, monumentId)`. */
        heritageSlot: SemanticMaterialId;
      }
  );

/** Hanging lantern: brass rod, lacquered caps and ribs, glowing silk body. */
export type ProceduralLanternGroup = GroupBase & {
  kind: "procedural_lantern";
  lantern: {
    centreY: number;
    height: number;
    radius: number;
    sides: number;
    capHeight: number;
    rodTopY: () => number;
  };
};

export type DetailOverlayGroup =
  | PlanarPanelsGroup
  | PiercedFriezeGroup
  | FramedPlaquesGroup
  | CoupletsAtlasGroup
  | InstancedGlbGroup
  | ProceduralLanternGroup;

/** The complete declarative Stage 6.5 scene of one monument. */
export type MonumentDetailSceneSpec = {
  monumentId: string;
  groups: DetailOverlayGroup[];
};

/** Shared lacquer / gilt material constants of the Stage 6.5 board details. */
export const DETAIL_LACQUER = {
  color: "#3E0F0D",
  roughness: 0.45,
} as const;

export const DETAIL_GILT = {
  glow: "#C89B32",
  intensity: 0.28,
} as const;

export const DETAIL_LANTERN = {
  brass: "#9C7A3C",
  silk: "#F2D79A",
  silkGlow: "#E2AE52",
  silkGlowIntensity: 0.28,
} as const;

/** Gilt metalness is baked into the ORM blue channel; the factor stays 1. */
export const DETAIL_ORM_METALNESS_FACTOR = 1;

const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

/** One placement of a JSON `sceneOverlays` entry. */
export const SceneOverlayPlacementSchema = z.object({
  position: Vec3Schema,
  rotation: Vec3Schema.optional(),
  size: Vec3Schema,
});

/**
 * One JSON `sceneOverlays` entry inside `data/monuments/<slug>.detail.json`.
 * Adding such entries renders Stage 6.5 details with zero new component code.
 */
export const SceneOverlaySchema = z.object({
  kind: z.enum(["planar_panels", "framed_plaques", "couplets_atlas"]),
  id: z.string().min(1).optional(),
  hostPartId: z.string().min(1),
  epistemicTier: EpistemicSourceTierSchema.optional(),
  textures: z.object({
    albedo: z.string().min(1),
    normal: z.string().min(1),
    orm: z.string().min(1),
  }),
  normalScale: z.number().optional(),
  roughness: z.number().optional(),
  metalness: z.number().optional(),
  emissive: z.string().optional(),
  emissiveIntensity: z.number().optional(),
  repeatU: z.number().positive().optional(),
  frame: z
    .object({
      width: z.number().positive(),
      height: z.number().positive(),
      depth: z.number().positive(),
      offsetZ: z.number().optional(),
    })
    .optional(),
  placements: z.array(SceneOverlayPlacementSchema).min(1),
});

export type SceneOverlayJson = z.infer<typeof SceneOverlaySchema>;
export type SceneOverlayPlacementJson = z.infer<typeof SceneOverlayPlacementSchema>;

/** Normalise a texture path from a detail manifest to a public URL. */
export function detailTextureUrl(value: string): string {
  if (value.startsWith("public/")) {
    return `/${value.slice("public/".length)}`;
  }
  return value.startsWith("/") ? value : `/${value}`;
}

function eulerQuaternion(rotation?: [number, number, number]): THREE.Quaternion {
  const [x, y, z] = rotation ?? [0, 0, 0];
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "XYZ"));
}

/** Matrix for a JSON placement: translate, rotate (XYZ euler) and scale. */
export function overlayPlacementMatrix(
  placement: SceneOverlayPlacementJson,
  scale: [number, number, number] = [1, 1, 1],
): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...placement.position),
    eulerQuaternion(placement.rotation),
    new THREE.Vector3(...scale),
  );
}

function boardPlacementFromJson(
  placement: SceneOverlayPlacementJson,
  extra: Partial<BoardPlacementSpec> = {},
): BoardPlacementSpec {
  const [rx, ry] = placement.rotation ?? [0, 0, 0];
  return {
    position: placement.position,
    yaw: ry,
    tilt: rx,
    size: placement.size,
    ...extra,
  };
}

/** Default molded frame around a board of the given dims. */
export function defaultFrameFor(board: BoardDims): FrameDims {
  const depth = 0.005;
  return {
    width: board.width + 0.08,
    height: board.height + 0.06,
    depth,
    offsetZ: -(board.depth + depth) / 2 + 0.01,
  };
}

/** Convert one JSON `sceneOverlays` entry to a runtime overlay group. */
export function sceneOverlayToGroup(
  overlay: SceneOverlayJson,
  index: number,
): DetailOverlayGroup {
  const textures: DetailTextureSet = {
    albedo: detailTextureUrl(overlay.textures.albedo),
    normal: detailTextureUrl(overlay.textures.normal),
    orm: detailTextureUrl(overlay.textures.orm),
  };
  const id = overlay.id ?? `${overlay.kind}-${index}`;
  const first = overlay.placements[0];
  const base: GroupBase = {
    id,
    hostPartId: overlay.hostPartId,
    ...(overlay.epistemicTier === undefined
      ? {}
      : { epistemicTier: overlay.epistemicTier }),
  };
  if (overlay.kind === "planar_panels") {
    return {
      ...base,
      kind: "planar_panels",
      textures,
      plane: { width: 1, height: 1 },
      matrices: () =>
        overlay.placements.map((placement) =>
          overlayPlacementMatrix(placement, [
            placement.size[0],
            placement.size[1],
            1,
          ]),
        ),
      ...(overlay.normalScale === undefined ? {} : { normalScale: overlay.normalScale }),
      ...(overlay.roughness === undefined ? {} : { roughness: overlay.roughness }),
      ...(overlay.metalness === undefined ? {} : { metalness: overlay.metalness }),
      ...(overlay.emissive === undefined ? {} : { emissive: overlay.emissive }),
      ...(overlay.emissiveIntensity === undefined
        ? {}
        : { emissiveIntensity: overlay.emissiveIntensity }),
      ...(overlay.repeatU === undefined ? {} : { repeatU: overlay.repeatU }),
    };
  }
  const board: BoardDims = {
    width: first.size[0],
    height: first.size[1],
    depth: first.size[2],
  };
  if (overlay.kind === "framed_plaques") {
    const frame: FrameDims | undefined =
      overlay.frame === undefined
        ? undefined
        : {
            width: overlay.frame.width,
            height: overlay.frame.height,
            depth: overlay.frame.depth,
            offsetZ:
              overlay.frame.offsetZ ??
              -(board.depth + overlay.frame.depth) / 2 + 0.01,
          };
    return {
      ...base,
      kind: "framed_plaques",
      textures,
      board,
      ...(frame === undefined ? {} : { frame }),
      placements: () =>
        overlay.placements.map((placement) => boardPlacementFromJson(placement)),
    };
  }
  return {
    ...base,
    kind: "couplets_atlas",
    textures,
    board,
    atlasColumns: overlay.placements.length,
    placements: () =>
      overlay.placements.map((placement, column) =>
        boardPlacementFromJson(placement, { atlasColumn: column }),
      ),
  };
}

/** Parse and validate a raw `sceneOverlays` array into runtime groups. */
export function parseSceneOverlays(
  rawOverlays: readonly unknown[],
): DetailOverlayGroup[] {
  return rawOverlays.map((raw, index) =>
    sceneOverlayToGroup(SceneOverlaySchema.parse(raw), index),
  );
}

// ── Declarative `.overlays.json` files (world-space placements) ────────────

const OverlayVec3Schema = z.tuple([z.number(), z.number(), z.number()]);

/** One world-space placement inside `data/monuments/<slug>.overlays.json`. */
export const MonumentOverlayPlacementSchema = z.object({
  id: z.string().min(1).optional(),
  position: OverlayVec3Schema,
  rotation: OverlayVec3Schema.optional(),
  normal: OverlayVec3Schema.optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  /** Uniform scale of an `instanced_glb` placement (defaults to 1). */
  scale: z.number().positive().optional(),
  note: z.string().optional(),
  hostPartId: z.string().min(1).optional(),
});

/** One overlay entry inside `data/monuments/<slug>.overlays.json`. */
export const MonumentOverlayEntrySchema = z
  .object({
    id: z.string().min(1),
    detailId: z.string().min(1).optional(),
    hostPartId: z.string().min(1),
    hostPartIds: z.array(z.string().min(1)).optional(),
    kind: z.enum([
      "planar_panels",
      "framed_plaques",
      "couplets_atlas",
      "instanced_glb",
    ]),
    epistemicTier: EpistemicSourceTierSchema.optional(),
    titleVi: z.string().optional(),
    titleEn: z.string().optional(),
    textures: z
      .object({
        albedo: z.string().min(1),
        normal: z.string().min(1),
        orm: z.string().min(1),
      })
      .optional(),
    geometry: z
      .object({
        width: z.number().positive(),
        height: z.number().positive(),
        thickness: z.number().positive(),
      })
      .optional(),
    /** GLB model URL of an `instanced_glb` overlay. */
    modelUrl: z.string().min(1).optional(),
    /** Render the GLB's own embedded PBR materials instead of a heritage slot. */
    preserveEmbeddedMaterials: z.literal(true).optional(),
    frame: z
      .object({
        width: z.number().positive(),
        height: z.number().positive(),
        depth: z.number().positive(),
        offsetZ: z.number().optional(),
      })
      .optional(),
    normalScale: z.number().optional(),
    roughness: z.number().optional(),
    metalness: z.number().optional(),
    emissive: z.string().optional(),
    emissiveIntensity: z.number().optional(),
    repeatU: z.number().positive().optional(),
    instanced: z.boolean().optional(),
    castShadow: z.boolean().optional(),
    placements: z.array(MonumentOverlayPlacementSchema).min(1),
  })
  .superRefine((entry, ctx) => {
    if (entry.kind === "instanced_glb") {
      if (entry.modelUrl === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["modelUrl"],
          message: "instanced_glb overlay requires modelUrl",
        });
      }
      return;
    }
    if (entry.textures === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["textures"],
        message: `${entry.kind} overlay requires textures`,
      });
    }
    if (entry.geometry === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["geometry"],
        message: `${entry.kind} overlay requires geometry`,
      });
    }
  });

/** Full `data/monuments/<slug>.overlays.json` file. */
export const MonumentOverlaysFileSchema = z.object({
  monument: z.string().min(1),
  version: z.string().optional(),
  finishTab: z.string().optional(),
  modelRotationY: z.number().optional(),
  coordinateSpace: z.string().optional(),
  coordinateNote: z.string().optional(),
  overlays: z.array(MonumentOverlayEntrySchema),
});

export type MonumentOverlayEntry = z.infer<typeof MonumentOverlayEntrySchema>;
export type MonumentOverlayPlacement = z.infer<typeof MonumentOverlayPlacementSchema>;
export type MonumentOverlaysFile = z.infer<typeof MonumentOverlaysFileSchema>;

/**
 * Convert one world-space overlay placement into the Sculta part frame that
 * `ManifestDetailLayer` rotates by `modelRotationY` (local = R_y(-θ) · world).
 */
export function worldToScultaPlacement(
  placement: Pick<MonumentOverlayPlacement, "position" | "rotation">,
  modelRotationY: number,
): { position: [number, number, number]; rotation: [number, number, number] } {
  const inv = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    -modelRotationY,
  );
  const position = new THREE.Vector3(...placement.position).applyQuaternion(inv);
  const world = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(...(placement.rotation ?? [0, 0, 0]), "XYZ"),
  );
  const local = inv.clone().multiply(world);
  const euler = new THREE.Euler().setFromQuaternion(local, "XYZ");
  const clean = (value: number): number => (Math.abs(value) < 1e-12 ? 0 : value);
  return {
    position: [clean(position.x), clean(position.y), clean(position.z)],
    rotation: [clean(euler.x), clean(euler.y), clean(euler.z)],
  };
}

/** Convert one `.overlays.json` entry into a runtime overlay group. */
export function monumentOverlayEntryToGroup(
  entry: MonumentOverlayEntry,
  modelRotationY: number,
): DetailOverlayGroup {
  const base: GroupBase = {
    id: entry.id,
    hostPartId: entry.hostPartId,
    ...(entry.epistemicTier === undefined
      ? {}
      : { epistemicTier: entry.epistemicTier }),
  };
  if (entry.kind === "instanced_glb") {
    if (entry.modelUrl === undefined) {
      throw new Error(`instanced_glb overlay "${entry.id}" has no modelUrl`);
    }
    const modelUrl = detailTextureUrl(entry.modelUrl);
    const matrices = entry.placements.map((placement) => {
      const local = worldToScultaPlacement(placement, modelRotationY);
      const scale = placement.scale ?? 1;
      return new THREE.Matrix4().compose(
        new THREE.Vector3(...local.position),
        eulerQuaternion(local.rotation),
        new THREE.Vector3(scale, scale, scale),
      );
    });
    return {
      ...base,
      kind: "instanced_glb",
      modelUrl,
      preserveEmbeddedMaterials: true,
      matrices: () => matrices,
    };
  }
  if (entry.textures === undefined || entry.geometry === undefined) {
    throw new Error(
      `${entry.kind} overlay "${entry.id}" requires textures and geometry`,
    );
  }
  const geometry = entry.geometry;
  const placements: SceneOverlayPlacementJson[] = entry.placements.map(
    (placement) => {
      const local = worldToScultaPlacement(placement, modelRotationY);
      const width = placement.width ?? geometry.width;
      const height = placement.height ?? geometry.height;
      const size: [number, number, number] =
        entry.kind === "planar_panels"
          ? [width, height, 1]
          : [geometry.width, geometry.height, geometry.thickness];
      return { position: local.position, rotation: local.rotation, size };
    },
  );
  const frame =
    entry.frame !== undefined
      ? {
          width: entry.frame.width,
          height: entry.frame.height,
          depth: entry.frame.depth,
          offsetZ:
            entry.frame.offsetZ ??
            -(geometry.thickness + entry.frame.depth) / 2 + 0.01,
        }
      : entry.kind === "framed_plaques"
        ? {
            // Unframed plaque: a thin flush backing slab behind the board.
            width: geometry.width,
            height: geometry.height,
            depth: 0.006,
            offsetZ: -(geometry.thickness + 0.006) / 2 + 0.002,
          }
        : undefined;
  const overlay: SceneOverlayJson = {
    kind: entry.kind,
    id: entry.id,
    hostPartId: entry.hostPartId,
    ...(entry.epistemicTier === undefined
      ? {}
      : { epistemicTier: entry.epistemicTier }),
    textures: entry.textures,
    ...(entry.normalScale === undefined ? {} : { normalScale: entry.normalScale }),
    ...(entry.roughness === undefined ? {} : { roughness: entry.roughness }),
    ...(entry.metalness === undefined ? {} : { metalness: entry.metalness }),
    ...(entry.emissive === undefined ? {} : { emissive: entry.emissive }),
    ...(entry.emissiveIntensity === undefined
      ? {}
      : { emissiveIntensity: entry.emissiveIntensity }),
    ...(entry.repeatU === undefined ? {} : { repeatU: entry.repeatU }),
    ...(frame === undefined ? {} : { frame }),
    placements,
  };
  return sceneOverlayToGroup(SceneOverlaySchema.parse(overlay), 0);
}

/** Raw declarative overlay files keyed by monument id. */
const RAW_MONUMENT_OVERLAYS: Readonly<Record<string, unknown>> = {
  "chua-mot-cot": chuaMotCotOverlaysJson,
  "thap-rua": thapRuaOverlaysJson,
};

const overlayFileCache = new WeakMap<object, DetailOverlayGroup[]>();

/**
 * Runtime overlay groups of a monument's `data/monuments/<slug>.overlays.json`
 * file (empty when it has none). World-space placements are converted into
 * the Sculta part frame that `ManifestDetailLayer` rotates by `modelRotationY`.
 */
export function monumentOverlayGroups(monumentId: string): DetailOverlayGroup[] {
  const raw = RAW_MONUMENT_OVERLAYS[monumentId];
  if (raw === null || typeof raw !== "object") {
    return EMPTY_OVERLAYS;
  }
  const cached = overlayFileCache.get(raw);
  if (cached !== undefined) {
    return cached;
  }
  const parsed = MonumentOverlaysFileSchema.parse(raw);
  const rotationY = scultaModelRotationY(monumentId);
  const groups = parsed.overlays.map((entry) =>
    monumentOverlayEntryToGroup(entry, rotationY),
  );
  overlayFileCache.set(raw, groups);
  return groups;
}

const jsonOverlayCache = new WeakMap<object, DetailOverlayGroup[]>();
const EMPTY_OVERLAYS: DetailOverlayGroup[] = [];

/**
 * The `sceneOverlays` array of a monument's detail manifest (empty when the
 * manifest is absent or carries none). Cached per raw manifest object, so a
 * re-registered manifest is picked up automatically.
 */
export function detailSceneOverlays(monumentId: string): DetailOverlayGroup[] {
  const raw = detailManifestRaw(monumentId);
  if (raw === null || typeof raw !== "object") {
    return EMPTY_OVERLAYS;
  }
  const cached = jsonOverlayCache.get(raw);
  if (cached !== undefined) {
    return cached;
  }
  const sceneOverlays = (raw as { sceneOverlays?: unknown }).sceneOverlays;
  const overlays = Array.isArray(sceneOverlays)
    ? parseSceneOverlays(sceneOverlays)
    : EMPTY_OVERLAYS;
  jsonOverlayCache.set(raw, overlays);
  return overlays;
}

const specRegistry = new Map<string, MonumentDetailSceneSpec>();
const specCache = new Map<
  string,
  {
    registered: MonumentDetailSceneSpec | undefined;
    raw: unknown;
    spec: MonumentDetailSceneSpec | null;
  }
>();

/** Register a code-defined Stage 6.5 overlay spec for one monument. */
export function registerMonumentDetailSpec(spec: MonumentDetailSceneSpec): void {
  specRegistry.set(spec.monumentId, spec);
  specCache.delete(spec.monumentId);
}

/**
 * The full Stage 6.5 overlay spec of a monument: its registered code spec
 * plus any `sceneOverlays` read from its detail manifest, or null when the
 * monument has neither.
 */
export function getMonumentDetailSpec(
  monumentId: string,
): MonumentDetailSceneSpec | null {
  const registered = specRegistry.get(monumentId);
  const raw = detailManifestRaw(monumentId);
  const cached = specCache.get(monumentId);
  if (
    cached !== undefined &&
    cached.registered === registered &&
    cached.raw === raw
  ) {
    return cached.spec;
  }
  const fromJson = [
    ...detailSceneOverlays(monumentId),
    ...monumentOverlayGroups(monumentId),
  ];
  let spec: MonumentDetailSceneSpec | null;
  if (registered === undefined && fromJson.length === 0) {
    spec = null;
  } else if (fromJson.length === 0) {
    spec = registered ?? null;
  } else {
    spec = {
      monumentId,
      groups: [...(registered?.groups ?? []), ...fromJson],
    };
  }
  specCache.set(monumentId, { registered, raw, spec });
  return spec;
}

/** True when the monument has any Stage 6.5 detail overlay to render. */
export function hasMonumentDetailSpec(monumentId: string): boolean {
  return getMonumentDetailSpec(monumentId) !== null;
}

/** Every distinct detail map URL referenced by a spec, in group order. */
export function detailSpecTextureUrls(spec: MonumentDetailSceneSpec): string[] {
  const urls = new Set<string>();
  for (const group of spec.groups) {
    if (group.kind === "instanced_glb" || group.kind === "procedural_lantern") {
      continue;
    }
    urls.add(group.textures.albedo);
    urls.add(group.textures.normal);
    urls.add(group.textures.orm);
  }
  return [...urls];
}

/** The epistemic tier of a whole group (defaults to AI-synthesized detail). */
export function groupEpistemicTier(group: DetailOverlayGroup): EpistemicSourceTier {
  return group.epistemicTier ?? "ai_detail";
}

/** The epistemic tier of one board placement within its group. */
export function placementEpistemicTier(
  group: FramedPlaquesGroup | CoupletsAtlasGroup,
  placement: BoardPlacementSpec,
): EpistemicSourceTier {
  return placement.epistemicTier ?? group.epistemicTier ?? "ai_detail";
}

export type BoardTierPlan = {
  tier: EpistemicSourceTier;
  placements: BoardPlacementSpec[];
};

/**
 * Split board placements by epistemic tier for provenance shading: one mesh
 * per tier, in canonical tier order, each keeping its placements' order.
 */
export function boardTierPlan(
  group: FramedPlaquesGroup | CoupletsAtlasGroup,
  placements: readonly BoardPlacementSpec[],
): BoardTierPlan[] {
  const byTier = new Map<EpistemicSourceTier, BoardPlacementSpec[]>();
  for (const placement of placements) {
    const tier = placementEpistemicTier(group, placement);
    const list = byTier.get(tier);
    if (list === undefined) {
      byTier.set(tier, [placement]);
    } else {
      list.push(placement);
    }
  }
  return EPISTEMIC_TIER_ORDER.filter((tier) => byTier.has(tier)).map((tier) => ({
    tier,
    placements: byTier.get(tier) ?? [],
  }));
}

/**
 * The Khuê Văn Các Stage 6.5 spec, reusing the calibrated transforms and
 * dimensions of `src/geometry/kvcDetails.ts` so the declarative renderer
 * reproduces the original detail layer exactly.
 */
export const KVC_DETAIL_SPEC: MonumentDetailSceneSpec = {
  monumentId: KVC_DETAILS_MONUMENT_ID,
  groups: [
    {
      kind: "planar_panels",
      id: "pillarReliefs",
      hostPartId: "pillars",
      epistemicTier: "ai_detail",
      textures: {
        albedo: kvcDetailTextureUrl("pillarRelief", "albedo"),
        normal: kvcDetailTextureUrl("pillarRelief", "normal"),
        orm: kvcDetailTextureUrl("pillarRelief", "orm"),
      },
      plane: { width: PILLAR_RELIEF.width, height: PILLAR_RELIEF.height },
      matrices: () => pillarReliefMatrices(),
    },
    {
      kind: "pierced_frieze",
      id: "galleryFrieze",
      hostPartId: "galleryFloor",
      epistemicTier: "ai_detail",
      textures: {
        albedo: kvcDetailTextureUrl("galleryFrieze", "albedo"),
        normal: kvcDetailTextureUrl("galleryFrieze", "normal"),
        orm: kvcDetailTextureUrl("galleryFrieze", "orm"),
      },
      strip: {
        width: GALLERY_FRIEZE.width,
        height: GALLERY_FRIEZE.height,
        shellDepth: GALLERY_FRIEZE.shellDepth,
        shellLayers: GALLERY_FRIEZE.shellLayers,
        repeatU: GALLERY_FRIEZE.repeatU,
      },
      matrices: () => galleryFriezeMatrices(),
    },
    {
      kind: "framed_plaques",
      id: "hoanhPhi",
      hostPartId: "upperWalls",
      epistemicTier: "observed_geometry",
      textures: {
        albedo: kvcDetailTextureUrl("hoanhPhi", "albedo"),
        normal: kvcDetailTextureUrl("hoanhPhi", "normal"),
        orm: kvcDetailTextureUrl("hoanhPhi", "orm"),
      },
      board: {
        width: HOANH_PHI.width,
        height: HOANH_PHI.height,
        depth: HOANH_PHI.depth,
      },
      frame: {
        width: HOANH_PHI.frameWidth,
        height: HOANH_PHI.frameHeight,
        depth: HOANH_PHI.frameDepth,
        offsetZ: -(HOANH_PHI.depth + HOANH_PHI.frameDepth) / 2 + 0.01,
      },
      placements: () =>
        hoanhPhiPlacements().map((placement) => ({
          position: placement.position,
          yaw: placement.yaw,
          tilt: placement.tilt,
        })),
    },
    {
      kind: "couplets_atlas",
      id: "cauDoi",
      hostPartId: "upperWalls",
      epistemicTier: "observed_geometry",
      textures: {
        albedo: kvcDetailTextureUrl("cauDoiAtlas", "albedo"),
        normal: kvcDetailTextureUrl("cauDoiAtlas", "normal"),
        orm: kvcDetailTextureUrl("cauDoiAtlas", "orm"),
      },
      board: {
        width: CAU_DOI.width,
        height: CAU_DOI.height,
        depth: CAU_DOI.depth,
      },
      atlasColumns: CAU_DOI_ATLAS_ORDER.length,
      placements: () =>
        cauDoiPlacements().map((placement) => ({
          position: placement.position,
          yaw: placement.yaw,
          atlasColumn: CAU_DOI_ATLAS_ORDER.indexOf(placement.line),
          epistemicTier:
            placement.line === "left" || placement.line === "right"
              ? "observed_geometry"
              : "architectural_inference",
        })),
    },
    {
      kind: "instanced_glb",
      id: "dauDao",
      hostPartId: "lowerRoof",
      epistemicTier: "ai_detail",
      modelUrl: KVC_DAU_DAO_MODEL_URL,
      heritageSlot: "lime_plaster",
      matrices: () => kvcDauDaoMatrices(),
      instanceHostPartIds: KVC_DAU_DAO_HOSTS,
    },
    {
      kind: "procedural_lantern",
      id: "lantern",
      hostPartId: "sunWindows",
      epistemicTier: "ai_detail",
      lantern: {
        centreY: LANTERN.centreY,
        height: LANTERN.height,
        radius: LANTERN.radius,
        sides: LANTERN.sides,
        capHeight: 0.06,
        rodTopY: () => lanternLayout().rodTopY,
      },
    },
  ],
};

registerMonumentDetailSpec(KVC_DETAIL_SPEC);
