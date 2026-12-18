import * as THREE from "three";
import { getBuilding } from "@/lib/data/load";

/**
 * Stage 6.5 component details of Khuê Văn Các: the carved stucco pillar
 * reliefs, the gilded hoành phi, the câu đối couplets, the pierced gallery
 * frieze and the hanging lantern.
 *
 * Every placement is in the Sculta part frame (three.js Y-up, before the
 * monument's `scultaModelRotationY`), derived from `data/khue-van-cac.json`
 * and the CAD members of `model-builder/src/khue-van-cac/parts/{base,gallery}.ts`.
 * Local +Z is the face the camera's hero view looks at after the rotation.
 */

export const KVC_DETAILS_MONUMENT_ID = "khue-van-cac";

/** Public directory of the maps written by `scripts/build-kvc-detail-textures.mjs`. */
export const KVC_DETAIL_TEXTURE_BASE = "/textures/heritage/khue-van-cac/details";

/** Heritage sculpt GLB of the corner đầu đao finial (instanced 8× on the roofs). */
export const KVC_DAU_DAO_MODEL_URL = "/models/khue-van-cac/heritage/dauDao.glb";

export const KVC_DETAIL_TEXTURES = {
  pillarRelief: ["albedo", "normal", "roughness"],
  galleryFrieze: ["albedo", "normal", "roughness"],
  hoanhPhi: ["albedo", "normal", "roughness", "emissive"],
  cauDoiLeft: ["albedo", "normal", "emissive"],
  cauDoiRight: ["albedo", "normal", "emissive"],
} as const;

export type KvcDetailTexture = keyof typeof KVC_DETAIL_TEXTURES;

const TEXTURE_FILE_PREFIX: Record<KvcDetailTexture, string> = {
  pillarRelief: "pillar-relief",
  galleryFrieze: "gallery-frieze",
  hoanhPhi: "hoanh-phi",
  cauDoiLeft: "cau-doi-left",
  cauDoiRight: "cau-doi-right",
};

/** Public URL of one detail map, e.g. `.../pillar-relief-normal.webp`. */
export function kvcDetailTextureUrl(
  texture: KvcDetailTexture,
  map: (typeof KVC_DETAIL_TEXTURES)[KvcDetailTexture][number],
): string {
  return `${KVC_DETAIL_TEXTURE_BASE}/${TEXTURE_FILE_PREFIX[texture]}-${map}.webp`;
}

/** Every detail map URL, for the asset tests. */
export function kvcDetailTextureUrls(): string[] {
  return (Object.keys(KVC_DETAIL_TEXTURES) as KvcDetailTexture[]).flatMap((texture) =>
    KVC_DETAIL_TEXTURES[texture].map((map) => kvcDetailTextureUrl(texture, map)),
  );
}

/** CAD constants mirrored from model-builder/src/khue-van-cac/parts/base.ts. */
const PILLAR_BASE_HEIGHT = 0.2;
const PILLAR_BAND_HEIGHT = 0.08;
const PILLAR_PANEL_MARGIN = 0.12;
const PILLAR_PANEL_DEPTH = 0.02;
const WELD = 0.01;

/** The CAD datums the details are fitted to, in metres. */
export type KvcDatums = {
  pillarCentre: number;
  pillarWidth: number;
  /** Centre height and size of the recessed panel cut into each pillar face. */
  panelCentreY: number;
  panelCutWidth: number;
  panelCutHeight: number;
  /** Distance from a pillar centre to the back wall of its panel recess. */
  panelRecessBack: number;
  beamsTop: number;
  galleryHalf: number;
  wallHalf: number;
  lowerEaveY: number;
  lowerRoofTopY: number;
  lowerEaveHalf: number;
  upperEaveY: number;
  upperEaveHalf: number;
  windowOpening: number;
  windowCentreY: number;
};

function param(key: string): number {
  const params = getBuilding(KVC_DETAILS_MONUMENT_ID).params as Record<
    string,
    { value: number } | undefined
  >;
  const entry = params[key];
  if (entry === undefined) {
    throw new Error(`data/khue-van-cac.json is missing param "${key}"`);
  }
  return entry.value;
}

/** CAD datums of Khuê Văn Các, derived like the model-builder does. */
export function kvcDatums(): KvcDatums {
  const plinthTop = param("plinth.height");
  const pillarWidth = param("pillar.width");
  const pillarTop = plinthTop + param("pillar.height");
  const beamsTop = pillarTop + param("lowerBeams.height");
  const galleryTop = beamsTop + param("gallery.deckThickness");
  const lowerEaveY = galleryTop + param("pavilion.floorToEave");
  const lowerRoofTopY = lowerEaveY + param("roof.lowerHeight");
  const shaftBottom = plinthTop + PILLAR_BASE_HEIGHT - WELD;
  return {
    pillarCentre: (param("pillar.span") - pillarWidth) / 2,
    pillarWidth,
    panelCentreY: (shaftBottom + pillarTop) / 2,
    panelCutWidth: pillarWidth - 2 * PILLAR_PANEL_MARGIN,
    panelCutHeight:
      pillarTop - shaftBottom - 2 * (PILLAR_BAND_HEIGHT + PILLAR_PANEL_MARGIN),
    panelRecessBack: pillarWidth / 2 - PILLAR_PANEL_DEPTH,
    beamsTop,
    galleryHalf: param("gallery.side") / 2,
    wallHalf: param("pavilion.side") / 2,
    lowerEaveY,
    lowerRoofTopY,
    lowerEaveHalf: param("roof.eaveSide") / 2,
    upperEaveY: lowerRoofTopY + param("roof.neckHeight"),
    upperEaveHalf: param("roof.upperEaveSide") / 2,
    windowOpening: param("sunWindow.openingSide"),
    windowCentreY: galleryTop + param("sunWindow.centreHeight"),
  };
}

/** Relief plane size and its offset from the pillar centre (inside the recess). */
export const PILLAR_RELIEF = { width: 0.59, height: 2.28, offset: 0.413 } as const;

/** Pierced frieze strip hanging under the gallery deck edge. */
export const GALLERY_FRIEZE = {
  offset: 2.525,
  centreY: 3.85,
  width: 5.04,
  height: 0.3,
  /** Texture repeats along U, keeping the carving close to its photo aspect. */
  repeatU: 3,
} as const;

export const HOANH_PHI = {
  width: 1.28,
  height: 0.36,
  depth: 0.045,
  centreY: 5.83,
  offset: 1.815,
  tilt: THREE.MathUtils.degToRad(7),
  /** Dark lacquer backing frame behind the plaque. */
  frameWidth: 1.36,
  frameHeight: 0.42,
  frameDepth: 0.05,
} as const;

export const CAU_DOI = {
  width: 0.24,
  height: 1.12,
  depth: 0.022,
  centreX: 1.26,
  /** Bottom edge clears the gallery railing at 4.65 m. */
  centreY: 5.3,
} as const;

export const LANTERN = {
  centreY: 5.56,
  height: 0.42,
  radius: 0.14,
  sides: 6,
} as const;

/** Unit normals of the four faces, in the order +X, -X, +Z, -Z. */
const FACE_NORMALS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const CORNER_SIGNS: readonly [number, number][] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

/** Matrix for a +Z-facing plane turned to face the outward normal (nx, nz). */
function facingMatrix(x: number, y: number, z: number, nx: number, nz: number): THREE.Matrix4 {
  const yaw = Math.atan2(nx, nz);
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
    new THREE.Vector3(1, 1, 1),
  );
}

/** 16 relief planes: 4 pillars x 4 faces, each inside its CAD recess. */
export function pillarReliefMatrices(datums: KvcDatums = kvcDatums()): THREE.Matrix4[] {
  const c = datums.pillarCentre;
  return CORNER_SIGNS.flatMap(([sx, sz]) =>
    FACE_NORMALS.map(([nx, nz]) =>
      facingMatrix(
        sx * c + nx * PILLAR_RELIEF.offset,
        datums.panelCentreY,
        sz * c + nz * PILLAR_RELIEF.offset,
        nx,
        nz,
      ),
    ),
  );
}

/** 4 frieze strips around the gallery deck edge, facing outward. */
export function galleryFriezeMatrices(): THREE.Matrix4[] {
  return FACE_NORMALS.map(([nx, nz]) =>
    facingMatrix(
      nx * GALLERY_FRIEZE.offset,
      GALLERY_FRIEZE.centreY,
      nz * GALLERY_FRIEZE.offset,
      nx,
      nz,
    ),
  );
}

export type BoardPlacement = {
  position: [number, number, number];
  /** Yaw so the board's +Z face points out of the wall. */
  yaw: number;
};

export type PlaquePlacement = BoardPlacement & {
  /** Forward tilt about the board's own X axis, top edge out. */
  tilt: number;
};

/** The two hoành phi, front (+Z) and back (-Z), just under the lower eave. */
export function hoanhPhiPlacements(): PlaquePlacement[] {
  return [1, -1].map((side) => ({
    position: [0, HOANH_PHI.centreY, side * HOANH_PHI.offset],
    yaw: side > 0 ? 0 : Math.PI,
    tilt: HOANH_PHI.tilt,
  }));
}

export type CauDoiPlacement = BoardPlacement & {
  /** Which couplet line: `right` is the first line, on the viewer's right. */
  line: "left" | "right";
};

/**
 * The four couplet boards on the wall bays beside the front and back sun
 * windows, back face flush on the wall. Facing the front, the viewer's right
 * is local +X; facing the back it is local -X.
 */
export function cauDoiPlacements(datums: KvcDatums = kvcDatums()): CauDoiPlacement[] {
  const z = datums.wallHalf + CAU_DOI.depth / 2 + 0.001;
  return [1, -1].flatMap((side) =>
    [1, -1].map((sx) => ({
      position: [sx * CAU_DOI.centreX, CAU_DOI.centreY, side * z] as [number, number, number],
      yaw: side > 0 ? 0 : Math.PI,
      line: sx * side > 0 ? ("right" as const) : ("left" as const),
    })),
  );
}

export type LanternLayout = {
  centre: [number, number, number];
  /** Brass rod from the lantern top up to the underside of the roof neck. */
  rodBottomY: number;
  rodTopY: number;
  /** Silk body, cap and foot heights. */
  bodyHeight: number;
  capHeight: number;
  ribs: [number, number, number][];
};

/** The hexagonal lantern hanging on the pavilion's central axis. */
export function lanternLayout(datums: KvcDatums = kvcDatums()): LanternLayout {
  const capHeight = 0.06;
  const bodyHeight = LANTERN.height - 2 * capHeight;
  const top = LANTERN.centreY + LANTERN.height / 2;
  const ribs = Array.from({ length: LANTERN.sides }, (_, i) => {
    const angle = (i / LANTERN.sides) * Math.PI * 2;
    return [
      Math.sin(angle) * LANTERN.radius,
      LANTERN.centreY,
      Math.cos(angle) * LANTERN.radius,
    ] as [number, number, number];
  });
  return {
    centre: [0, LANTERN.centreY, 0],
    rodBottomY: top,
    rodTopY: datums.lowerRoofTopY,
    bodyHeight,
    capHeight,
    ribs,
  };
}

/** Corner đầu đao finials: lower-tier and upper-tier instance scales and lifts. */
export const KVC_DAU_DAO = {
  lowerScale: 0.58,
  upperScale: 0.46,
  lowerLift: 0.04,
  upperLift: 0.03,
} as const;

/** Host CAD part of each of the 8 finial instances (4 lower, then 4 upper). */
export const KVC_DAU_DAO_HOSTS = [
  "lowerRoof",
  "lowerRoof",
  "lowerRoof",
  "lowerRoof",
  "upperRoof",
  "upperRoof",
  "upperRoof",
  "upperRoof",
] as const;

/**
 * Yaw around +Y that points the finial's +X curl out along the corner diagonal
 * (sx, sz): rotating +X by theta gives (cos theta, 0, -sin theta).
 */
function dauDaoYaw(sx: number, sz: number): number {
  return Math.atan2(-sz, sx);
}

/**
 * 8 matrices placing the sculpted đầu đao finial on every roof corner: four at
 * the lower eave and four at the upper eave, each swept out along its diagonal.
 */
export function kvcDauDaoMatrices(datums: KvcDatums = kvcDatums()): THREE.Matrix4[] {
  const tiers = [
    {
      eaveHalf: datums.lowerEaveHalf,
      y: datums.lowerEaveY + KVC_DAU_DAO.lowerLift,
      scale: KVC_DAU_DAO.lowerScale,
    },
    {
      eaveHalf: datums.upperEaveHalf,
      y: datums.upperEaveY + KVC_DAU_DAO.upperLift,
      scale: KVC_DAU_DAO.upperScale,
    },
  ];
  return tiers.flatMap((tier) =>
    CORNER_SIGNS.map(([sx, sz]) =>
      new THREE.Matrix4().compose(
        new THREE.Vector3(sx * tier.eaveHalf, tier.y, sz * tier.eaveHalf),
        new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          dauDaoYaw(sx, sz),
        ),
        new THREE.Vector3(tier.scale, tier.scale, tier.scale),
      ),
    ),
  );
}

/** Host CAD part (Khuê Văn Các part id) each detail group reveals with during the build. */
export const KVC_DETAIL_HOSTS = {
  pillarReliefs: "pillars",
  galleryFrieze: "galleryFloor",
  hoanhPhi: "upperWalls",
  cauDoi: "upperWalls",
  lantern: "sunWindows",
  dauDaoLower: "lowerRoof",
  dauDaoUpper: "upperRoof",
} as const;

export type KvcDetailGroup = keyof typeof KVC_DETAIL_HOSTS;
