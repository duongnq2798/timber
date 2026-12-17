import {
  BASE_PLINTH_MARGIN,
  POND_WALL_THICKNESS,
  WOOD_MID,
  assemblyDimensions,
  fmt,
  materialOp,
  type BuildingData,
  type WoodTone,
} from "../load-data";
import { STEP_BUD_PROFILE, STEP_BUD_SEGMENTS } from "./steps";

/** Square gate posts on the threshold slab (metres). */
export const GATE_POST_SIZE = 0.16;
/** Post height as a fraction of the cited gate height. */
export const GATE_POST_HEIGHT_RATIO = 0.88;
/** Clear gap between the two leaves and the posts, as a fraction of width. */
export const GATE_LEAF_GAP_RATIO = 0.014;
/** Leaf thickness as a fraction of the cited gate width. */
export const GATE_LEAF_THICKNESS_RATIO = 0.035;
/** Open angle of each leaf from closed, in degrees (spec: 120-150). */
export const GATE_OPEN_ANGLE_DEG = 135;
/** Leaf bottom above the threshold slab, clear of the pond coping. */
export const GATE_LEAF_BOTTOM_CLEARANCE = 0.12;
/** Post distance inside the pond bank inner face (clear of the railing). */
export const GATE_POST_BANK_OFFSET = 0.42;
export const GATE_SLOT_WIDTH = 0.07;
export const GATE_SLOT_HEIGHT = 0.45;
export const GATE_POST_BEVEL = 0.012;
export const GATE_LEAF_BEVEL = 0.006;
export const GATE_SLAB_BEVEL = 0.015;

type GateLayout = {
  slab: { x: number; y: number; z: number; sx: number; sy: number; sz: number };
  postX: number;
  postY: number;
  postTop: number;
  leafWidth: number;
  leafThickness: number;
  leafBottom: number;
  leafHeight: number;
  budZ: number;
};

/** Pure layout of the two-leaf gate at the stair foot on the -y pond face. */
export function gateLayout(data: BuildingData): GateLayout {
  const d = assemblyDimensions(data);
  const gapHalf = d.stepsGapWidth / 2;
  const outerY = -(d.pondHalf + BASE_PLINTH_MARGIN);
  const innerY = -(d.pondHalf - POND_WALL_THICKNESS);
  const postY = innerY - GATE_POST_BANK_OFFSET;
  const postHeight = d.gateHeight * GATE_POST_HEIGHT_RATIO;
  const gap = d.gateWidth * GATE_LEAF_GAP_RATIO;
  return {
    slab: {
      x: 0,
      y: (outerY + innerY) / 2,
      z: d.bankHeight / 2,
      sx: 2 * gapHalf,
      sy: innerY - outerY,
      sz: d.bankHeight,
    },
    postX: d.gateWidth / 2 + GATE_POST_SIZE / 2,
    postY,
    postTop: d.bankHeight + postHeight,
    leafWidth: (d.gateWidth - 2 * gap) / Math.max(1, d.gateLeafCount),
    leafThickness: d.gateWidth * GATE_LEAF_THICKNESS_RATIO,
    leafBottom: d.bankHeight + GATE_LEAF_BOTTOM_CLEARANCE,
    leafHeight: d.gateHeight,
    budZ: d.bankHeight + postHeight - 0.005,
  };
}

function budLine(name: string, x: number, y: number, z: number): string {
  const profile = STEP_BUD_PROFILE.map(([r, h]) => `(${fmt(r)}, ${fmt(h)})`).join(", ");
  return `_gate_${name} = revolve([${profile}], segs=${STEP_BUD_SEGMENTS}) | move(${fmt(x)}, ${fmt(y)}, ${fmt(z)})`;
}

/** Sculta-Pipe source for the gate threshold, posts, buds and open leaves. */
export function gateScript(
  data: BuildingData,
  tone: WoodTone = WOOD_MID,
): string {
  const d = assemblyDimensions(data);
  const g = gateLayout(data);
  const l = g.slab;
  const half = Math.max(1, d.gateLeafCount);
  const signs = Array.from({ length: half }, (_, i) => (i === 0 ? 1 : -1));
  const leafAngles = signs.map((sign) =>
    sign > 0 ? -(180 - GATE_OPEN_ANGLE_DEG) : -GATE_OPEN_ANGLE_DEG,
  );
  const leafLines = leafAngles.map(
    (angle, i) =>
      `_gate_leaf_${i} = _gate_leaf | rot(0, 0, ${fmt(angle)}) | move(${fmt(signs[i] * (d.gateWidth / 2))}, ${fmt(g.postY)}, ${fmt(g.leafBottom)})`,
  );
  const slots = [0.3, 0.5, 0.7].map(
    (fraction) =>
      `  | cut(box(${fmt(GATE_SLOT_WIDTH)}, ${fmt(g.leafThickness + 0.2)}, ${fmt(GATE_SLOT_HEIGHT)}, at=(${fmt(g.leafWidth * fraction)}, 0, ${fmt(g.leafHeight * 0.62)})))`,
  );
  const postLines = signs.map(
    (sign) =>
      `  box(${fmt(GATE_POST_SIZE)}, ${fmt(GATE_POST_SIZE)}, ${fmt(g.postTop - d.bankHeight)}, at=(${fmt(sign * g.postX)}, ${fmt(g.postY)}, ${fmt((g.postTop + d.bankHeight) / 2)})) | bevel(vertical, ${fmt(GATE_POST_BEVEL)}),`,
  );
  const budLines = signs.map((sign, i) =>
    budLine(`bud_${i}`, sign * g.postX, g.postY, g.budZ),
  );
  return [
    'units("m")',
    `gate_slab_x = ${fmt(l.x)}`,
    `gate_slab_y = ${fmt(l.y)}`,
    `gate_slab_z = ${fmt(l.z)}`,
    `gate_slab_sx = ${fmt(l.sx)}`,
    `gate_slab_sy = ${fmt(l.sy)}`,
    `gate_slab_sz = ${fmt(l.sz)}`,
    `gate_leaf_w = ${fmt(g.leafWidth)}`,
    `gate_leaf_t = ${fmt(g.leafThickness)}`,
    `gate_leaf_h = ${fmt(g.leafHeight)}`,
    "",
    "# Threshold slab filling the pond gap at the stair foot (bottom on the plinth).",
    `_gate_slab = box(gate_slab_sx, gate_slab_sy, gate_slab_sz, at=(gate_slab_x, gate_slab_y, gate_slab_z)) | bevel(vertical, ${fmt(GATE_SLAB_BEVEL)})`,
    "",
    "# Two square gate posts standing on the threshold, with lotus-bud finials.",
    "_gate_posts = [",
    ...postLines,
    "]",
    ...budLines,
    "",
    "# One openwork leaf hinged at the post face; the two leaves swing outward.",
    `_gate_leaf = box(gate_leaf_w, gate_leaf_t, gate_leaf_h) | bevel(vertical, ${fmt(GATE_LEAF_BEVEL)}) | move(gate_leaf_w / 2, 0, gate_leaf_h / 2)`,
    ...slots,
    ...leafLines,
    "",
    "gate = _gate_slab",
    "  | add(_gate_posts)",
    `  | add([${signs.map((_, i) => `_gate_bud_${i}`).join(", ")}])`,
    `  | add([${signs.map((_, i) => `_gate_leaf_${i}`).join(", ")}])`,
    "  | unwrap()",
    materialOp(tone),
    "",
  ].join("\n");
}
