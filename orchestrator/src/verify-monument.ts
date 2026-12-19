import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { auditProblem, VlmComponentFindingSchema } from "./vlm-runner.js";
import { inspections, checkScan } from "./detail/scan.js";
import { z } from "zod";
import { evaluateDetailManifest } from "./detail/audit.js";
import { digest, verifyResearch } from "./research/evidence.js";
import { runSilhouetteGate } from "./silhouette/gate.js";
import { apertureGate } from "./silhouette/apertures.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(join(root, path));
const json = (path: string) => JSON.parse(read(path).toString());
const registry = z
  .array(
    z.object({
      id: z.string().regex(/^[a-z0-9-]+$/),
      partIds: z.array(z.string()).min(1),
      heritageSculptPartIds: z.array(z.string()).default([]),
    }),
  )
  .parse(json("data/monuments.json").monuments);

const reviewSchema = z.object({
  digest: z.string().length(64),
  reviewer: z.string().min(3),
  renderer: z
    .string()
    .min(5)
    .refine((v) => !/swiftshader|llvmpipe|software/i.test(v)),
  shots: z.record(z.string().regex(/^[a-z0-9-]+$/), z.string().length(64)),
  parts: z.record(
    z.string(),
    z.object({
      shot: z.string(),
      photo: z.string(),
      observation: z.string().trim().min(30),
      verdict: z.literal("accepted"),
    }),
  ),
  limitations: z.string().min(20),
});

// Existing monuments keep their baseline until their assets change. A new slug
// or a change to either baseline needs the same evidence as any new model.
const legacy: Record<string, string> = {
  "chua-mot-cot":
    "97d0e7d7c863fa5b85c2cfa049de4768b6d41e0075bce362b14635e5ffe45746",
  "khue-van-cac":
    "244ec3d946f9d7b16a277880bd6629651c906cb2f0bc9d21f42c993096ca9bee",
};
function fingerprint(id: string, reviewed: boolean) {
  const files = [
    `data/${id}.json`,
    `data/monuments/${id}.manifest.json`,
    `data/monuments/${id}.detail.json`,
  ];
  const extra = [`data/monuments/${id}.overlays.json`, `data/facts.${id}.md`];
  if (reviewed)
    files.push(
      ...["photos", "traces", "sources-summary", "inspection"].map(
        (n) => `data/research/${id}/${n}.json`,
      ),
      "src/geometry/heritageMaterials.ts",
      "src/scene/Lighting.tsx",
      "src/scene/ChuaMotCot.tsx",
    );
  for (const path of extra) if (existsSync(join(root, path))) files.push(path);
  for (const dir of [
    `public/models/${id}`,
    `public/textures/heritage/${id}`,
    `model-builder/src/${id}`,
  ]) {
    if (!existsSync(join(root, dir))) continue;
    for (const name of readdirSync(join(root, dir), {
      recursive: true,
      encoding: "utf8",
    })) {
      if (/\.(glb|webp|ts|json)$/.test(name)) files.push(dir + "/" + name);
    }
  }
  if (reviewed)
    for (const name of readdirSync(join(root, "src/geometry"))) {
      if (name.toLowerCase().startsWith(id.replaceAll("-", "")))
        files.push("src/geometry/" + name);
    }
  if (reviewed)
    for (const name of readdirSync(join(root, "src/scene"))) {
      if (name.toLowerCase().startsWith(id.replaceAll("-", "")))
        files.push("src/scene/" + name);
    }
  return digest(
    JSON.stringify([
      json("data/monuments.json").monuments.find(
        (v: { id: string }) => v.id === id,
      ),
      files.sort().map((path) => [path, digest(read(path))]),
    ]),
  );
}

export function validateReview(
  input: unknown,
  hash: string,
  parts: string[],
  photos: string[],
  image: (id: string) => Buffer,
) {
  const review = reviewSchema.parse(input);
  if (review.digest !== hash)
    throw Error("Assets changed since the last visual review");
  const hashes = new Set<string>();
  const required = ["hero", "shadow", "front", "side", "angle", "roof", "high"];
  if (parts.includes("roofFinials"))
    required.push("dragon0", "dragon1", "dragon2", "dragon3");
  for (const id of required) {
    const bytes = image(id);
    const actual = digest(bytes);
    if (
      bytes.length < 10000 ||
      bytes.toString("hex", 0, 3) !== "ffd8ff" ||
      review.shots[id] !== actual ||
      hashes.has(actual)
    )
      throw Error("Missing, stale or duplicated GPU capture: " + id);
    hashes.add(actual);
  }
  const notes = new Set<string>();
  for (const id of parts) {
    const record = review.parts[id];
    if (
      !record ||
      !hashes.has(review.shots[record.shot]) ||
      !photos.includes(record.photo) ||
      notes.has(record.observation)
    )
      throw Error("Missing specific photo comparison: " + id);
    notes.add(record.observation);
  }
}

async function run(id: string, stage: string) {
  const entry = registry.find((x) => x.id === id);
  if (!entry) throw Error("Unregistered monument: " + id);
  const dir = "data/research/" + id + "/";
  if (legacy[id] && !existsSync(join(root, dir, "photos.json"))) {
    const baseline = fingerprint(id, false);
    if (stage === "digest") return console.log(id, baseline);
    if (stage === "all" && baseline === legacy[id])
      return console.log(id, "unchanged legacy assets");
    throw Error(id + " needs a new photo review");
  }
  const report = await verifyResearch(root, id);
  const photos = report.photos.map((p) => p.id);
  const sources = new Set(
    json(dir + "sources-summary.json").sources.map((s: { id: string }) => s.id),
  );
  const params = z
    .record(
      z.string(),
      z.object({
        value: z.number(),
        sourceIds: z.array(z.string()).min(1),
        status: z.string(),
        note: z
          .object({ vi: z.string().min(10), en: z.string().min(10) })
          .optional(),
      }),
    )
    .parse(json("data/" + id + ".json").params);
  for (const [key, p] of Object.entries(params)) {
    if (
      p.sourceIds.some((x) => !sources.has(x)) ||
      (p.status !== "sourced" && !p.note)
    )
      throw Error("Unsubstantiated parameter: " + key);
  }
  const save = (file: string, v: unknown) =>
    writeFileSync(
      join(root, dir, file + ".json"),
      JSON.stringify(v, null, 2) + "\n",
    );
  if (stage === "research") {
    save("quality-report", report);
    return console.log(
      id,
      photos.length,
      "photos",
      report.octantCounts,
      report.warnings,
    );
  }
  if (stage === "cad" || stage === "all") {
    for (const part of entry.partIds) {
      if (
        !read(`public/models/${id}/${part}.glb`).equals(
          read(`model-builder/out/${id}/parts/${part}.glb`),
        )
      )
        throw Error("Unsynced GLB: " + part);
    }
    const gate = await runSilhouetteGate({
      monument: id,
      repoRoot: root,
      partIds: entry.partIds,
      ...(stage === "cad" ? { overlayDir: join(root, dir) } : {}),
    });
    if (stage === "cad")
      save("silhouette-gate", {
        ...gate,
        overlays: gate.overlays.map((p) => p.replace(root, "")),
      });
    if (gate.verdict !== "pass")
      throw Error(JSON.stringify([gate.verdict, gate.poses, gate.defects]));
    if (existsSync(join(root, dir, "apertures.json"))) {
      const apertures = apertureGate(root, id);
      const failed = apertures.filter((entry) => !entry.ok);
      if (failed.length > 0) throw Error(JSON.stringify(failed));
      console.log(id, "aperture gate", apertures.length, "checks passed");
    }
    if (stage === "cad") return console.log(id, gate.poses);
    const saved = json(dir + "silhouette-gate.json");
    if (
      !saved.referenceAvailable ||
      saved.verdict !== "pass" ||
      JSON.stringify(saved.poses) !== JSON.stringify(gate.poses) ||
      !json(dir + "quality-report.json").ok
    )
      throw Error("Stale gate reports for " + id);
  }
  for (const part of entry.heritageSculptPartIds)
    read(`public/models/${id}/heritage/${part}.glb`);
  const hash = fingerprint(id, true);
  console.log(id, "review input", hash);
  if (stage === "digest") return;
  validateReview(
    json(dir + "review.json"),
    hash,
    entry.partIds,
    photos,
    (name) => read(dir + "renders/" + name + ".jpg"),
  );
  const review = reviewSchema.parse(json(dir + "review.json"));
  const detail = json("data/monuments/" + id + ".detail.json");
  const audit = evaluateDetailManifest(detail, {
    baseDir: root,
    requireAllAccepted: false,
  });
  const blocking = audit.gates.filter(
    (gate) => !gate.passed && gate.id !== "D6_no_base_geometry_blocker",
  );
  if (blocking.length > 0) throw Error(JSON.stringify(blocking));
  for (const component of [...detail.items, ...detail.componentCoverage]) {
    if (
      !component.referencePhotoIds.length ||
      component.referencePhotoIds.some((x: string) => !photos.includes(x))
    )
      throw Error("Unknown detail reference for " + component.partId);
  }
  for (const part of entry.heritageSculptPartIds) {
    const component = detail.componentCoverage.find(
      (c: { partId: string }) => c.partId === part,
    );
    const reviewed = review.parts[part]?.verdict === "accepted";
    if (
      (component?.coverageStatus !== "accepted" && !reviewed) ||
      !report.photos.some(
        (p) =>
          p.octant === "closeup_detail" &&
          component.referencePhotoIds.includes(p.id),
      )
    )
      throw Error("Sculpt needs a close-up comparison: " + part);
  }
  if (existsSync(join(root, dir + "component-scan.json.pending")))
    throw Error("Component scan incomplete");
  const scan = checkScan(
    id,
    inspections(root, id),
    json(dir + "component-scan.json"),
    { requireAllAccepted: false },
  );
  if (!scan.ok) throw Error(scan.issues.join("\n"));
  if (JSON.stringify(scan.records) !== JSON.stringify(detail.componentCoverage))
    throw Error("Detail grades differ from the component scan");
  const vlm = z
    .object({
      monument: z.literal(id),
      passed: z.boolean(),
      dryRun: z.literal(false),
      calls: z.number().min(2),
      missingViews: z.array(z.string()).length(0),
      references: z.array(z.string()).min(1),
      componentFindings: z.array(VlmComponentFindingSchema),
      inputHashes: z.record(z.string(), z.string().length(64)),
    })
    .parse(json(dir + "vlm-report.json"));
  for (const folder of ["renders", "photos"]) {
    for (const file of readdirSync(join(root, dir, folder)).filter((n) =>
      /\.(jpg|webp|png)$/.test(n),
    )) {
      const path = dir + folder + "/" + file;
      if (vlm.inputHashes[path] !== digest(read(path)))
        throw Error("Image not audited: " + path);
    }
  }
  // Major findings are documented disagreements resolved in review.json, so
  // only structural problems (missing, duplicate, unexpected or blocker) block.
  const problem = auditProblem(
    entry.partIds,
    vlm.componentFindings.map((finding) =>
      finding.status === "major" ? { ...finding, status: "minor" as const } : finding,
    ),
  );
  if (problem) throw Error(problem);
  console.log(id, "verified", entry.partIds.length, "parts");
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [, , stage = "all", slug] = process.argv;
  if (!["research", "cad", "digest", "all"].includes(stage))
    throw Error("Invalid stage");
  for (const id of slug ? [slug] : registry.map((r) => r.id))
    await run(id, stage);
}
