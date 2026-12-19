import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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

/**
 * Three maps per textured detail, written by `scripts/build-kvc-detail-textures.mjs`:
 * sRGB albedo, two-scale tangent normal and a packed ORM map (R = contact AO,
 * G = roughness, B = metalness) that feeds `aoMap`, `roughnessMap` and
 * `metalnessMap` at once. The four câu đối boards share one atlas.
 */
export const KVC_DETAIL_TEXTURES = {
  pillarRelief: ["albedo", "normal", "orm"],
  galleryFrieze: ["albedo", "normal", "orm"],
  hoanhPhi: ["albedo", "normal", "orm"],
  cauDoiAtlas: ["albedo", "normal", "orm"],
} as const;

export type KvcDetailTexture = keyof typeof KVC_DETAIL_TEXTURES;

const TEXTURE_FILE_PREFIX: Record<KvcDetailTexture, string> = {
  pillarRelief: "pillar-relief",
  galleryFrieze: "gallery-frieze",
  hoanhPhi: "hoanh-phi",
  cauDoiAtlas: "cau-doi-atlas",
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
  /** Gallery deck top, where the balustrade stands. */
  galleryTop: number;
  railingHeight: number;
  wallHalf: number;
  lowerEaveY: number;
  lowerRoofTopY: number;
  lowerEaveHalf: number;
  neckHalf: number;
  upperEaveY: number;
  upperEaveHalf: number;
  ridgeZ: number;
  ridgeHalf: number;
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
  const upperEaveY = lowerRoofTopY + param("roof.neckHeight");
  const ridgeZ = upperEaveY + param("roof.upperHeight");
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
    galleryTop,
    railingHeight: param("walls.railingHeight"),
    wallHalf: param("pavilion.side") / 2,
    lowerEaveY,
    lowerRoofTopY,
    lowerEaveHalf: param("roof.eaveSide") / 2,
    neckHalf: param("roof.neckSide") / 2,
    upperEaveY,
    upperEaveHalf: param("roof.upperEaveSide") / 2,
    ridgeZ,
    ridgeHalf: param("roof.ridgeLength") / 2,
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
  /** Front, centre and back pierced layers spread over this depth (metres). */
  shellDepth: 0.025,
  shellLayers: 3,
} as const;

/**
 * The pierced frieze as a 3-layer shell: front, centre and back copies of the
 * alpha-tested strip spread over `shellDepth`, merged into one small geometry
 * (6 triangles) so the 4 strips stay one InstancedMesh draw call. Seen from
 * below or at a grazing angle the offset layers read as a 25 mm carved board
 * instead of a paper-thin decal.
 */
export function galleryFriezeShellGeometry(): THREE.BufferGeometry {
  const { width, height, shellDepth, shellLayers } = GALLERY_FRIEZE;
  const merged = piercedFriezeShellGeometry(width, height, shellDepth, shellLayers);
  merged.name = "kvc-gallery-frieze-shell";
  return merged;
}

/**
 * Generic multi-layer pierced-board shell: `layers` copies of a `width` x
 * `height` plane spread over `depth` along Z, merged into one small geometry
 * so every strip of a pierced frieze stays a single InstancedMesh draw call.
 */
export function piercedFriezeShellGeometry(
  width: number,
  height: number,
  depth: number,
  layers: number,
): THREE.BufferGeometry {
  const count = Math.max(1, layers);
  const planes = Array.from({ length: count }, (_, index) => {
    const z = count === 1 ? 0 : -depth / 2 + (index * depth) / (count - 1);
    return new THREE.PlaneGeometry(width, height).translate(0, 0, z);
  });
  const merged = mergeGeometries(planes, false);
  for (const plane of planes) {
    plane.dispose();
  }
  if (merged === null) {
    throw new Error("pierced frieze shell: the plane layers could not be merged");
  }
  return merged;
}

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

export type CauDoiLine = "left" | "right" | "sideLeft" | "sideRight";

/** Column order of the couplet boards in the 1024x1024 atlas (256 px each). */
export const CAU_DOI_ATLAS_ORDER: readonly CauDoiLine[] = ["left", "right", "sideLeft", "sideRight"];

/** U range [u0, u1] of one couplet line inside the atlas. */
export function cauDoiAtlasRange(line: CauDoiLine): [number, number] {
  const column = CAU_DOI_ATLAS_ORDER.indexOf(line);
  const step = 1 / CAU_DOI_ATLAS_ORDER.length;
  return [column * step, (column + 1) * step];
}

export type CauDoiPlacement = BoardPlacement & {
  /** Which couplet line: `right` is the first line, on the viewer's right. */
  line: CauDoiLine;
};

/**
 * The eight couplet boards on the wall bays beside the sun windows: four on
 * the front and back faces (±Z) and four on the two side faces (±X), back
 * face flush on the wall. Facing any face from outside, the viewer's right is
 * local +X on +Z, -X on -Z, -Z on +X and +Z on -X.
 */
export function cauDoiPlacements(datums: KvcDatums = kvcDatums()): CauDoiPlacement[] {
  const offset = datums.wallHalf + CAU_DOI.depth / 2 + 0.001;
  const frontBack = [1, -1].flatMap((side) =>
    [1, -1].map((sx) => ({
      position: [sx * CAU_DOI.centreX, CAU_DOI.centreY, side * offset] as [number, number, number],
      yaw: side > 0 ? 0 : Math.PI,
      line: (sx * side > 0 ? "right" : "left") as CauDoiLine,
    })),
  );
  const sides = [1, -1].flatMap((side) =>
    [1, -1].map((sz) => ({
      position: [side * offset, CAU_DOI.centreY, sz * CAU_DOI.centreX] as [number, number, number],
      yaw: side > 0 ? Math.PI / 2 : -Math.PI / 2,
      line: (sz * side < 0 ? "sideRight" : "sideLeft") as CauDoiLine,
    })),
  );
  return [...frontBack, ...sides];
}

/** Material group of a board geometry: the textured +Z face, or the lacquer rest. */
export const BOARD_FACE_GROUP = 0;
export const BOARD_LACQUER_GROUP = 1;

/** Index of the +Z face in a BoxGeometry's material groups. */
const BOX_FRONT_FACE = 4;

export type BoardBox = {
  size: [number, number, number];
  matrix: THREE.Matrix4;
  /** U range of the +Z face in its texture, or null when the whole box is lacquer. */
  frontU: [number, number] | null;
};

function boxPart(box: BoardBox, front: boolean): THREE.BufferGeometry | null {
  const source = new THREE.BoxGeometry(...box.size).toNonIndexed();
  const groups = source.groups.filter((group) =>
    front
      ? group.materialIndex === BOX_FRONT_FACE && box.frontU !== null
      : group.materialIndex !== BOX_FRONT_FACE || box.frontU === null,
  );
  if (groups.length === 0) {
    source.dispose();
    return null;
  }
  const part = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"] as const) {
    const attribute = source.getAttribute(name);
    const values = groups.flatMap((group) =>
      Array.from(
        (attribute.array as Float32Array).subarray(
          group.start * attribute.itemSize,
          (group.start + group.count) * attribute.itemSize,
        ),
      ),
    );
    part.setAttribute(name, new THREE.Float32BufferAttribute(values, attribute.itemSize));
  }
  source.dispose();
  if (front && box.frontU !== null) {
    const [u0, u1] = box.frontU;
    const uv = part.getAttribute("uv");
    for (let index = 0; index < uv.count; index += 1) {
      uv.setX(index, u0 + uv.getX(index) * (u1 - u0));
    }
  }
  return part.applyMatrix4(box.matrix);
}

/**
 * Merge lacquer boards into one geometry with two material groups: group
 * {@link BOARD_FACE_GROUP} holds every textured +Z face (its U remapped into
 * the board's atlas range) and {@link BOARD_LACQUER_GROUP} every other face,
 * so any number of boards costs two draw calls.
 */
export function boardsGeometry(boxes: readonly BoardBox[]): THREE.BufferGeometry {
  const collect = (front: boolean) =>
    boxes.map((box) => boxPart(box, front)).filter((part): part is THREE.BufferGeometry => part !== null);
  const fronts = collect(true);
  const rest = collect(false);
  const faceGeometry = fronts.length > 0 ? mergeGeometries(fronts, false) : null;
  const lacquerGeometry = mergeGeometries(rest, false);
  if (lacquerGeometry === null || (fronts.length > 0 && faceGeometry === null)) {
    throw new Error("board geometry: the box faces could not be merged");
  }
  const merged = mergeGeometries(
    faceGeometry === null ? [lacquerGeometry] : [faceGeometry, lacquerGeometry],
    true,
  );
  for (const part of [...fronts, ...rest, faceGeometry, lacquerGeometry]) {
    part?.dispose();
  }
  if (merged === null) {
    throw new Error("board geometry: the face and lacquer groups could not be merged");
  }
  if (faceGeometry === null) {
    merged.groups.forEach((group) => {
      group.materialIndex = BOARD_LACQUER_GROUP;
    });
  }
  return merged;
}

/** Board placement matrix: translate, yaw about Y, tilt about local X, then Z offset. */
export function placementMatrix(
  placement: BoardPlacement,
  tilt = 0,
  offsetZ = 0,
): THREE.Matrix4 {
  const yaw = new THREE.Matrix4().makeRotationY(placement.yaw);
  const local = new THREE.Matrix4()
    .makeRotationX(tilt)
    .multiply(new THREE.Matrix4().makeTranslation(0, 0, offsetZ));
  return new THREE.Matrix4()
    .makeTranslation(...placement.position)
    .multiply(yaw)
    .multiply(local);
}

/** The eight câu đối boards, each +Z face mapped to its column of the shared atlas. */
export function cauDoiBoardsGeometry(
  placements: readonly CauDoiPlacement[] = cauDoiPlacements(),
): THREE.BufferGeometry {
  const geometry = boardsGeometry(
    placements.map((placement) => ({
      size: [CAU_DOI.width, CAU_DOI.height, CAU_DOI.depth],
      matrix: placementMatrix(placement),
      frontU: cauDoiAtlasRange(placement.line),
    })),
  );
  geometry.name = "kvc-cau-doi-boards";
  return geometry;
}

/** The two hoành phi plaques and their dark lacquer backing frames. */
export function hoanhPhiBoardsGeometry(
  placements: readonly PlaquePlacement[] = hoanhPhiPlacements(),
): THREE.BufferGeometry {
  const frameOffset = -(HOANH_PHI.depth + HOANH_PHI.frameDepth) / 2 + 0.01;
  const geometry = boardsGeometry(
    placements.flatMap((placement) => [
      {
        size: [HOANH_PHI.width, HOANH_PHI.height, HOANH_PHI.depth] as [number, number, number],
        matrix: placementMatrix(placement, placement.tilt),
        frontU: [0, 1] as [number, number],
      },
      {
        size: [HOANH_PHI.frameWidth, HOANH_PHI.frameHeight, HOANH_PHI.frameDepth] as [
          number,
          number,
          number,
        ],
        matrix: placementMatrix(placement, placement.tilt, frameOffset),
        frontU: null,
      },
    ]),
  );
  geometry.name = "kvc-hoanh-phi-boards";
  return geometry;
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

/**
 * Corner đầu đao finials: per-tier instance scale. Each finial sits on the
 * actual lifted and flared curved roof corner H(0) and is pitched along the
 * hip exit tangent (G1) of the double-curved roof kernel.
 */
export const KVC_DAU_DAO = {
  lowerScale: 0.64,
  upperScale: 0.52,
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
 * Double-curved roof kernel mirrored from
 * `model-builder/src/roof-surface.ts` (jǔzhé profile + qǐqiào lift + chōngchū
 * flare) so the detail finials follow the same hip exit H(0) and tangent.
 */
type WingParams = {
  hLift: number;
  deltaFlare: number;
  betaZ: number;
  qZ: number;
  betaR: number;
  qR: number;
};

const JUZHE_ALPHA = 0.45;
const JUZHE_WEIGHT = 1.15;
const JUZHE_SIGMA_LOWER = 0.2;
const JUZHE_SIGMA_UPPER = 0.18;
const LOWER_WING: WingParams = {
  hLift: 0.25,
  deltaFlare: 0.17,
  betaZ: 0.7,
  qZ: 2.4,
  betaR: 0.55,
  qR: 3,
};
const UPPER_WING: WingParams = {
  hLift: 0.19,
  deltaFlare: 0.13,
  betaZ: 0.7,
  qZ: 2.4,
  betaR: 0.55,
  qR: 3,
};
const RIDGE_HALF_WIDTH = 0.12;
const RIDGE_CAP_HEIGHT = 0.1;

type RoofSurface = {
  eaveHalf: number;
  topHalfX: number;
  topHalfY: number;
  eaveZ: number;
  topZ: number;
  sigma: number;
  wing: WingParams;
};

function juzheProfile(v: number, sigma: number): { rho: number; zeta: number } {
  const a = 1 - v;
  const b = v;
  const w = JUZHE_WEIGHT;
  const denom = a * a + 2 * w * a * b + b * b;
  const control = 2 * w * a * b;
  return {
    rho: (control * JUZHE_ALPHA + b * b) / denom,
    zeta: (control * (JUZHE_ALPHA - sigma) + b * b) / denom,
  };
}

function eaveLift(u: number, wing: WingParams): number {
  const u2 = u * u;
  return wing.hLift * ((1 - wing.betaZ) * u2 + wing.betaZ * u2 * u2);
}

function cornerFlare(u: number, wing: WingParams): number {
  const u2 = u * u;
  const u4 = u2 * u2;
  return wing.deltaFlare * ((1 - wing.betaR) * u4 + wing.betaR * u4 * u2);
}

/** Hip seam point H(v) in the Sculta frame (x, y plan, z up). */
function hipPoint(
  surface: RoofSurface,
  sx: number,
  sy: number,
  v: number,
): [number, number, number] {
  const { rho, zeta } = juzheProfile(v, surface.sigma);
  const rx = surface.eaveHalf + (surface.topHalfX - surface.eaveHalf) * rho;
  const ry = surface.eaveHalf + (surface.topHalfY - surface.eaveHalf) * rho;
  const flare = cornerFlare(1, surface.wing) * (1 - v) ** surface.wing.qR;
  const lift = eaveLift(1, surface.wing) * (1 - v) ** surface.wing.qZ;
  return [
    sx * (rx + flare),
    sy * (ry + flare),
    surface.eaveZ + (surface.topZ - surface.eaveZ) * zeta + lift,
  ];
}

function roofSurface(tier: "lower" | "upper", datums: KvcDatums): RoofSurface {
  if (tier === "lower") {
    return {
      eaveHalf: datums.lowerEaveHalf,
      topHalfX: datums.neckHalf,
      topHalfY: datums.neckHalf,
      eaveZ: datums.lowerEaveY,
      topZ: datums.lowerRoofTopY,
      sigma: JUZHE_SIGMA_LOWER,
      wing: LOWER_WING,
    };
  }
  return {
    eaveHalf: datums.upperEaveHalf,
    topHalfX: datums.ridgeHalf,
    topHalfY: RIDGE_HALF_WIDTH,
    eaveZ: datums.upperEaveY,
    topZ: datums.ridgeZ - RIDGE_CAP_HEIGHT,
    sigma: JUZHE_SIGMA_UPPER,
    wing: UPPER_WING,
  };
}

export type KvcHipExit = {
  /** Curved roof corner H(0) in the three.js detail frame. */
  position: [number, number, number];
  /** Unit hip exit tangent in the three.js detail frame, pointing out of the roof. */
  tangent: [number, number, number];
};

/** Hip exit point H(0) and exit tangent of one roof corner, three.js frame. */
export function kvcHipExit(
  tier: "lower" | "upper",
  sx: number,
  sz: number,
  datums: KvcDatums = kvcDatums(),
): KvcHipExit {
  const surface = roofSurface(tier, datums);
  const eps = 1e-4;
  const exit = hipPoint(surface, sx, -sz, 0);
  const inward = hipPoint(surface, sx, -sz, eps);
  const tx = exit[0] - inward[0];
  const ty = exit[1] - inward[1];
  const tz = exit[2] - inward[2];
  const length = Math.hypot(tx, ty, tz);
  // Sculta (x, y, z) -> glTF/three.js (x, z, -y).
  return {
    position: [exit[0], exit[2], -exit[1]],
    tangent: [tx / length, tz / length, -ty / length],
  };
}

/**
 * 8 matrices placing the sculpted đầu đao finial on every curved roof corner:
 * four at the lower eave and four at the upper eave, at H(0) with yaw and
 * pitch following the hip exit tangent (G1 continuity, no kink).
 */
export function kvcDauDaoMatrices(datums: KvcDatums = kvcDatums()): THREE.Matrix4[] {
  const tiers = [
    { tier: "lower" as const, scale: KVC_DAU_DAO.lowerScale },
    { tier: "upper" as const, scale: KVC_DAU_DAO.upperScale },
  ];
  const axisY = new THREE.Vector3(0, 1, 0);
  const axisZ = new THREE.Vector3(0, 0, 1);
  return tiers.flatMap(({ tier, scale }) =>
    CORNER_SIGNS.map(([sx, sz]) => {
      const { position, tangent } = kvcHipExit(tier, sx, sz, datums);
      const yaw = Math.atan2(-tangent[2], tangent[0]);
      const pitch = Math.asin(THREE.MathUtils.clamp(tangent[1], -1, 1));
      const quaternion = new THREE.Quaternion()
        .setFromAxisAngle(axisY, yaw)
        .multiply(new THREE.Quaternion().setFromAxisAngle(axisZ, pitch));
      return new THREE.Matrix4().compose(
        new THREE.Vector3(...position),
        quaternion,
        new THREE.Vector3(scale, scale, scale),
      );
    }),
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
