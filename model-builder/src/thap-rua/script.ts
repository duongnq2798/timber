import { fmt, materialOp, type WoodTone } from "../load-data";
import { semanticMaterialOp, type SemanticMaterialId } from "../semantic";
import type { Vec3 } from "../monument";
import { usesGeneratedRoofUv } from "./roof-uv";

/** One group of Sculta-Pipe mesh expressions sharing a semantic material. */
export type PartPiece = {
  material: SemanticMaterialId;
  comment: string;
  members: string[];
};

/** A Tháp Rùa part as its semantic pieces, plus the wood tone of the plain maquette. */
export type ThapRuaPart = {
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

function listName(part: string, index: number): string {
  return `_${part}_${index}`;
}

function pieceLines(part: ThapRuaPart): string[] {
  return [
    ...(part.prelude ?? []),
    ...part.pieces.flatMap((piece, index) => [
      `# ${piece.comment}`,
      `${listName(part.name, index)} = union([`,
      ...piece.members.map((member) => `  ${member},`),
      "])",
    ]),
  ];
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
export function plainPartScript(part: ThapRuaPart): string {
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
export function semanticPartScript(part: ThapRuaPart): string {
  const groups = new Map<SemanticMaterialId, string[]>();
  part.pieces.forEach((piece, index) => {
    groups.set(piece.material, [...(groups.get(piece.material) ?? []), listName(part.name, index)]);
  });
  const generatedUv = usesGeneratedRoofUv(part.name);
  const subParts = [...groups.entries()].flatMap(([material, lists]) => [
    `${part.name}__${material} = ${unionExpression(lists)}`,
    ...(generatedUv ? [] : ["  | unwrap()"]),
    semanticMaterialOp(material),
    "",
  ]);
  return ['units("m")', ...pieceLines(part), "", ...subParts].join("\n");
}

/** Semantic slots of a part, in first-use order. */
export function partMaterials(part: ThapRuaPart): SemanticMaterialId[] {
  return [...new Set(part.pieces.map((piece) => piece.material))];
}

/** Format a 2D polygon for extrude2d(). */
export function polygonLiteral(points: readonly [number, number][]): string {
  return `[${points.map(([x, y]) => `(${fmt(x)}, ${fmt(y)})`).join(", ")}]`;
}
