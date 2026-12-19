import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { classifyPhotoOctant } from "../research/quality-screen.js";
import { digest, readEvidence } from "../research/evidence.js";
import {
  createFireworksVlmClient,
  type VlmVisionRequest,
} from "../vlm-client.js";
import {
  ComponentAuditRecordSchema,
  ComponentCategorySchema,
  buildComponentChecklistPrompt,
  evaluateComponentCoverage,
  readMonumentPartIds,
} from "./checklist.js";

const names = z
  .array(z.string().regex(/^[A-Za-z0-9_-]+$/))
  .refine((v) => new Set(v).size === v.length && v.length >= 2);
const planSchema = z.record(
  z.string(),
  z.object({
    shots: names,
    refs: names,
    category: ComponentCategorySchema,
    focus: z.string().min(12),
  }),
);
const receiptSchema = z.object({
  partId: z.string(),
  model: z.string().min(1),
  inputTokens: z.number().positive(),
  outputTokens: z.number().positive(),
  hashes: z.record(z.string(), z.string().length(64)),
  promptHash: z.string().length(64),
  record: ComponentAuditRecordSchema,
});
type Receipt = z.infer<typeof receiptSchema>;
interface Inspection {
  partId: string;
  request: VlmVisionRequest;
  hashes: Record<string, string>;
  plan: z.infer<typeof planSchema>[string];
  sculpt: boolean;
}
export function inspections(root: string, id: string): Inspection[] {
  const parts = readMonumentPartIds(root, id);
  const dir = "data/research/" + id;
  const read = (p: string) => readFileSync(join(root, p));
  const plan = planSchema.parse(
    JSON.parse(read(dir + "/inspection.json").toString()),
  );
  const photos = readEvidence(root, id);
  const detail = JSON.parse(
    read("data/monuments/" + id + ".detail.json").toString(),
  );
  const sculptIds: string[] =
    JSON.parse(read("data/monuments.json").toString()).monuments.find(
      (m: { id: string }) => m.id === id,
    ).heritageSculptPartIds ?? [];
  if (Object.keys(plan).length !== parts.length || !parts.length)
    throw Error("Incomplete inspection plan");
  return parts.map((partId) => {
    const item = plan[partId];
    if (!item) throw Error("No inspection for " + partId);
    const sculpt = sculptIds.includes(partId);
    const refs = item.refs.map((label) => {
      const p = photos.find((x) => x.id === label);
      if (!p) throw Error("Unknown reference " + label);
      return {
        kind: "reference" as const,
        label,
        path: join(root, p.localPath),
      };
    });
    if (
      sculpt &&
      !item.refs.some((label) =>
        photos.some(
          (p) => p.id === label && classifyPhotoOctant(p) === "closeup_detail",
        ),
      )
    )
      throw Error("Missing sculpt close-up for " + partId);
    if (
      id === "thap-rua" &&
      partId === "roofFinials" &&
      !["dragon0", "dragon1", "dragon2", "dragon3"].every((x) =>
        item.shots.includes(x),
      )
    )
      throw Error("Four dragon views required");
    const images = [
      ...item.shots.map((label) => ({
        kind: "render" as const,
        label,
        path: join(root, dir, "renders", label + ".jpg"),
      })),
      ...refs,
    ];
    const hashes: Record<string, string> = {};
    for (const image of images)
      hashes[image.kind + "/" + image.label] = digest(readFileSync(image.path));
    if (new Set(Object.values(hashes)).size !== images.length)
      throw Error("Duplicate images for " + partId);
    const model =
      "public/models/" +
      id +
      "/" +
      (sculpt ? "heritage/" : "") +
      partId +
      ".glb";
    const bytes = read(model);
    hashes[model] = digest(bytes);
    const gltf = JSON.parse(
      bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)),
    );
    let triangles = 0;
    for (const mesh of gltf.meshes)
      for (const p of mesh.primitives)
        triangles +=
          gltf.accessors[p.indices ?? p.attributes.POSITION].count / 3;
    const overlays = detail.items
      .filter((x: { partId: string }) => x.partId === partId)
      .map(
        ({
          estimatedTriangles,
          instanceCount,
          instanced,
          castShadow,
        }: Record<string, unknown>) => ({
          estimatedTriangles,
          instanceCount,
          instanced,
          castShadow,
        }),
      );
    if(sculpt && bytes.length > 512000 && id==="thap-rua") throw Error("Tháp Rùa sculpt over budget");
    const prompt = [
      buildComponentChecklistPrompt(id, partId, item.refs, item.category),
      "Inspection focus: " + item.focus,
      "This is an exterior scale model on a studio background. Check fidelity within its footprint. Omit distant scenery, people and temporary equipment. Identify visible defects, do not infer unseen detail. Write evidence, fixes and notes in Vietnamese.",
      "C6 measurements: GLB " +
        bytes.length +
        " bytes, " +
        triangles +
        " mesh triangles. Overlay-only cap " +
        detail.maxAddedTriangles +
        " added triangles. Overlays for this part: " +
        JSON.stringify(overlays) +
        ". The overlay cap is separate from CAD.",
      sculpt
        ? (id==="thap-rua" ? "This sculpt has a 512000 byte budget. " : "")+"A sculpt cannot use no_detail_needed. Inspect the motif in C4 even if it has no inscription. Mention each photographed corner and visible differences."
        : "",
      "Give all six criteria and all category checks. For C1 and C2 choose pass or fail. Cite the supplied reference IDs. Omit researchGap unless C1 fails. Return JSON only.",
    ].join("\n");
    return { partId, sculpt, plan: item, request: { prompt, images }, hashes };
  });
}

export function checkScan(
  id: string,
  work: Inspection[],
  data: unknown,
  options: { requireAllAccepted?: boolean } = {},
) {
  const entries = z.array(receiptSchema).length(work.length).parse(data);
  const records = work.map(({ partId, plan, hashes, request, sculpt }, i) => {
    const entry = entries[i],
      record = entry.record;
    if (
      entry.partId !== partId ||
      record.partId !== partId ||
      record.category !== plan.category ||
      entry.promptHash !== digest(request.prompt) ||
      JSON.stringify(entry.hashes) !== JSON.stringify(hashes)
    )
      throw Error("Missing or stale scan for " + partId);
    if (
      !record.referencePhotoIds.length ||
      record.referencePhotoIds.some((x) => !plan.refs.includes(x)) ||
      (sculpt &&
        (record.coverageStatus === "no_detail_needed" ||
          !plan.refs.every((x) => record.referencePhotoIds.includes(x)))) ||
      record.criteria.some(
        (c) => /^C[12]_/.test(c.criterion) && c.status === "not_applicable",
      )
    )
      throw Error("Invalid component evidence for " + partId);
    return record;
  });
  return evaluateComponentCoverage(
    id,
    work.map((x) => x.partId),
    records,
    { requireAllAccepted: options.requireAllAccepted ?? true },
  );
}

async function scan(root: string, id: string) {
  const work = inspections(root, id);
  const file = join(root, "data/research", id, "component-scan.json");
  const client = createFireworksVlmClient();
  const results: Receipt[] = [];
  let next = 0;
  async function worker() {
    while (next < work.length) {
      const index = next++;
      const { partId, request, hashes } = work[index];
      const { text, model, inputTokens, outputTokens } =
        await client.evaluate(request);
      const record = ComponentAuditRecordSchema.parse(
        JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)),
      );
      results[index] = {
        partId,
        model,
        inputTokens,
        outputTokens,
        hashes,
        promptHash: digest(request.prompt),
        record,
      };
      console.log(partId, record.coverageStatus, record.overallScore);
    }
  }
  // Invalidate the last receipt before any network call. Keep old results for diagnosis.
  writeFileSync(file + ".pending", "Running component scan\n");
  await Promise.all([worker(), worker()]);
  writeFileSync(file + ".pending", JSON.stringify(results, null, 2) + "\n");
  renameSync(file + ".pending", file);
  const report = checkScan(id, work, results);
  // The manifest is a projection of the observations, including failed grades.
  const manifest = join(root, "data/monuments", id + ".detail.json");
  const detail = JSON.parse(readFileSync(manifest, "utf8"));
  detail.componentCoverage = results.map((x) => x.record);
  writeFileSync(manifest, JSON.stringify(detail, null, 2) + "\n");
  if (!report.ok) throw Error(report.issues.join("\n"));
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await scan(
    fileURLToPath(new URL("../../../", import.meta.url)),
    process.argv[2],
  );
}
