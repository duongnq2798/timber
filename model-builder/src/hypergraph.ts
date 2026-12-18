import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { PART_NAMES } from "./generate";
import { KVC_PART_NAMES } from "./khue-van-cac/part-names";
import { THAP_RUA_PART_NAMES } from "./thap-rua/part-names";
import { PROJECT_ROOT, hypergraphPath } from "./paths";

/** One structural pair declared in the hypergraph. */
const PairSchema = z.strictObject({
  a: z.string().min(1),
  b: z.string().min(1),
});

export type ContactRule = z.infer<typeof PairSchema>;

/** Part names of every monument the model builder knows. */
export const MONUMENT_PART_NAMES: Readonly<Record<string, readonly string[]>> = {
  "chua-mot-cot": PART_NAMES,
  "khue-van-cac": KVC_PART_NAMES,
  "thap-rua": THAP_RUA_PART_NAMES,
};

/** Datum names each monument's hypergraph must declare, no more and no less. */
export const MONUMENT_DATUM_NAMES: Readonly<Record<string, readonly string[]>> = {
  "chua-mot-cot": ["waterZ", "bankTopZ", "pillarTopZ", "floorTopZ", "eaveZ", "ridgeZ"],
  "khue-van-cac": [
    "groundZ",
    "plinthTopZ",
    "pillarTopZ",
    "galleryFloorZ",
    "lowerEaveZ",
    "upperEaveZ",
    "ridgeZ",
    "topZ",
  ],
  "thap-rua": [
    "waterZ",
    "isletTopZ",
    "plinthTopZ",
    "tier1TopZ",
    "tier2TopZ",
    "tier3TopZ",
    "eaveZ",
    "ridgeCapTopZ",
    "topZ",
  ],
};

const DatumsSchema = z.record(z.string().min(1), z.number());

export type Datums = z.infer<typeof DatumsSchema>;

const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

/** An axis-aligned walkway box that no part may enter. */
const ClearanceZoneSchema = z
  .strictObject({
    id: z.string().min(1),
    min: Vec3Schema,
    max: Vec3Schema,
  })
  .refine((zone) => zone.min.every((value, axis) => value < (zone.max[axis] ?? value)), {
    message: "entryClearance zone min must be below max on every axis",
  });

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
    entryClearance: z.array(ClearanceZoneSchema).min(1),
  })
  .superRefine((graph, ctx) => {
    const datumNames = MONUMENT_DATUM_NAMES[graph.id];
    if (datumNames !== undefined) {
      const declared = Object.keys(graph.datums).sort();
      const expected = [...datumNames].sort();
      if (declared.join(",") !== expected.join(",")) {
        ctx.addIssue({
          code: "custom",
          path: ["datums"],
          message: `${graph.id} datums must be exactly ${expected.join(", ")}; got ${declared.join(", ")}`,
        });
      }
    }
    const zoneIds = graph.entryClearance.map((zone) => zone.id);
    if (new Set(zoneIds).size !== zoneIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["entryClearance"],
        message: "entryClearance contains a duplicate zone id",
      });
    }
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
  const names = MONUMENT_PART_NAMES[graph.id];
  if (names === undefined) {
    throw new Error(`Hypergraph ${rel(file)} has unknown monument id "${graph.id}"`);
  }
  const known = new Set<string>(names);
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
  if (parsed.data.id !== monument) {
    throw new Error(
      `Hypergraph ${rel(file)} declares id "${parsed.data.id}" but was loaded for "${monument}"`,
    );
  }
  assertKnownParts(parsed.data, file);
  return parsed.data;
}
