import { fmt, materialOp, type WoodTone } from "../load-data";
import { semanticMaterialOp, type SemanticMaterialId } from "../semantic";
import type { Vec3 } from "../monument";

/** One group of Sculta-Pipe mesh expressions sharing a semantic material. */
export type PartPiece = {
  material: SemanticMaterialId;
  comment: string;
  members: string[];
};

/** A part as its semantic pieces, plus the wood tone of the plain maquette. */
export type KvcPart = {
  name: string;
  tone: WoodTone;
  /** Helper statements (underscore variables) the pieces refer to. */
  prelude?: string[];
  pieces: PartPiece[];
};

/** Format a point as a Sculta-Pipe tuple. */
export function pt([x, y, z]: Vec3): string {
  return `(${fmt(x)}, ${fmt(y)}, ${fmt(z)})`;
}

/** Axis-aligned box from its size and centre. */
export function boxAt(size: Vec3, centre: Vec3): string {
  return `box(${size.map(fmt).join(", ")}, at=${pt(centre)})`;
}

/** Axis-aligned box spanning z0..z1 over a plan rectangle centred on (x, y). */
export function slab(sx: number, sy: number, x: number, y: number, z0: number, z1: number): string {
  return boxAt([sx, sy, z1 - z0], [x, y, (z0 + z1) / 2]);
}

/** The four plan corners (±1, ±1) in counter-clockwise order from (-, -). */
export const CORNER_SIGNS: [number, number][] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

/** Square plan profile of half-side `half` for loft(). */
export function squareProfile(half: number): string {
  return rectProfile(half, half);
}

/** Rectangular plan profile for loft(), corners counter-clockwise from (-, -). */
export function rectProfile(halfX: number, halfY: number): string {
  const points = CORNER_SIGNS.map(([sx, sy]) => `(${fmt(sx * halfX)}, ${fmt(sy * halfY)})`);
  return `[${points.join(", ")}]`;
}

function listName(part: string, index: number): string {
  return `_${part}_${index}`;
}

function pieceLines(part: KvcPart): string[] {
  return [...(part.prelude ?? []), ...pieceListLines(part)];
}

function pieceListLines(part: KvcPart): string[] {
  return part.pieces.flatMap((piece, index) => [
    `# ${piece.comment}`,
    `${listName(part.name, index)} = union([`,
    ...piece.members.map((member) => `  ${member},`),
    "])",
  ]);
}

/** Pairwise-nested union: Sculta's batch union is slow on 3+ complex meshes. */
function unionExpression(names: string[]): string {
  const [first] = names;
  if (first === undefined) {
    throw new Error("unionExpression needs at least one member");
  }
  if (names.length === 1) return first;
  if (names.length === 2) return `union([${first}, ${names[1]}])`;
  return `union([${unionExpression(names.slice(0, -1))}, ${names[names.length - 1]}])`;
}

/** Plain maquette script: every piece unioned into one part with one wood tone. */
export function plainPartScript(part: KvcPart): string {
  const names = part.pieces.map((_, index) => listName(part.name, index));
  if (names.length === 0) {
    throw new Error(`part "${part.name}" has no pieces`);
  }
  return [
    'units("m")',
    ...pieceLines(part),
    "",
    `${part.name} = ${unionExpression(names)}`,
    materialOp(part.tone),
    "",
  ].join("\n");
}

/** Semantic export script: one sub-part per material slot (<part>__<material>). */
export function semanticPartScript(part: KvcPart): string {
  const groups = new Map<SemanticMaterialId, string[]>();
  part.pieces.forEach((piece, index) => {
    groups.set(piece.material, [...(groups.get(piece.material) ?? []), listName(part.name, index)]);
  });
  const subParts = [...groups.entries()].flatMap(([material, lists]) => [
    `${part.name}__${material} = ${unionExpression(lists)}`,
    "  | unwrap()",
    semanticMaterialOp(material),
    "",
  ]);
  return ['units("m")', ...pieceLines(part), "", ...subParts].join("\n");
}

/** Semantic slots of a part, in first-use order. */
export function partMaterials(part: KvcPart): SemanticMaterialId[] {
  return [...new Set(part.pieces.map((piece) => piece.material))];
}
