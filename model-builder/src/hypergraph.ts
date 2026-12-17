import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { PART_NAMES, type PartName } from "./generate";
import { PROJECT_ROOT, hypergraphPath } from "./paths";

/** One structural pair declared in the hypergraph. */
const PairSchema = z.strictObject({
  a: z.string().min(1),
  b: z.string().min(1),
});

export type ContactRule = z.infer<typeof PairSchema>;

const DatumsSchema = z.strictObject({
  waterZ: z.number(),
  bankTopZ: z.number(),
  pillarTopZ: z.number(),
  floorTopZ: z.number(),
  eaveZ: z.number(),
  ridgeZ: z.number(),
});

export type DatumName = keyof z.infer<typeof DatumsSchema>;
export type Datums = z.infer<typeof DatumsSchema>;

/** Normalised unordered key for a part pair. */
export function pairKey(a: string, b: string): string {
  return [a, b].sort().join("|");
}

function uniquePairs(pairs: ContactRule[]): boolean {
  const keys = new Set(pairs.map((pair) => pairKey(pair.a, pair.b)));
  return keys.size === pairs.length;
}

export const HypergraphSchema = z
  .strictObject({
    id: z.string().min(1),
    version: z.string().min(1),
    root: z.string().min(1).default("pond"),
    datums: DatumsSchema,
    requiredContacts: z.array(PairSchema).min(1),
    forbiddenIntersections: z.array(PairSchema),
  })
  .superRefine((graph, ctx) => {
    const lists = [
      ["requiredContacts", graph.requiredContacts],
      ["forbiddenIntersections", graph.forbiddenIntersections],
    ] as const;
    for (const [field, pairs] of lists) {
      if (!uniquePairs(pairs)) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `${field} contains a duplicate pair`,
        });
      }
      pairs.forEach((pair, index) => {
        if (pair.a === pair.b) {
          ctx.addIssue({
            code: "custom",
            path: [field, index],
            message: `${field} pairs a part with itself (${pair.a})`,
          });
        }
      });
    }
    const required = new Set(
      graph.requiredContacts.map((pair) => pairKey(pair.a, pair.b)),
    );
    graph.forbiddenIntersections.forEach((pair, index) => {
      if (required.has(pairKey(pair.a, pair.b))) {
        ctx.addIssue({
          code: "custom",
          path: ["forbiddenIntersections", index],
          message: `${pair.a}<->${pair.b} cannot be both required and forbidden`,
        });
      }
    });
  });

export type Hypergraph = z.infer<typeof HypergraphSchema>;

function rel(filePath: string): string {
  return path.relative(PROJECT_ROOT, filePath).split(path.sep).join("/");
}

function assertKnownParts(graph: Hypergraph, file: string): void {
  const known = new Set<string>(PART_NAMES);
  const referenced = [
    graph.root,
    ...graph.requiredContacts.flatMap((pair) => [pair.a, pair.b]),
    ...graph.forbiddenIntersections.flatMap((pair) => [pair.a, pair.b]),
  ];
  const unknown = [...new Set(referenced)].filter((name) => !known.has(name));
  if (unknown.length > 0) {
    throw new Error(
      `Hypergraph ${rel(file)} references unknown parts: ${unknown.join(", ")}`,
    );
  }
}

/**
 * Load and validate a monument's scene hypergraph.
 *
 * @param monument Monument id (e.g. "chua-mot-cot").
 * @param file Override path for the spec file; defaults to specs/<monument>.hypergraph.json.
 */
export function loadHypergraph(monument: string, file = hypergraphPath(monument)): Hypergraph {
  if (!existsSync(file)) {
    throw new Error(`Missing hypergraph spec ${rel(file)} for monument "${monument}"`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid JSON in hypergraph spec ${rel(file)}: ${reason}`);
  }
  const parsed = HypergraphSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid hypergraph spec ${rel(file)}: ${issues}`);
  }
  assertKnownParts(parsed.data, file);
  return parsed.data;
}

/** True when `name` is a known part id. */
export function isPartName(name: string): name is PartName {
  return PART_NAMES.some((part) => part === name);
}
