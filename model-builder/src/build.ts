import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadSculta, type ScultaObservation, type ScultaSession } from "sculta-3d";
import { writeModelScripts } from "./generate";
import { type MonumentModel } from "./monument";
import { loadMonumentModel } from "./monuments";
import { applyThapRuaRoofUv } from "./thap-rua/roof-uv";
import {
  blueprintsDir,
  isMainModule,
  parseMonumentArg,
  partsDir,
  previewsDir,
} from "./paths";

/** Size of the studio quad preview PNG in pixels. */
export const PREVIEW_SIZE = 1024;
/** Size of the pavilion closeup PNG in pixels. */
export const CLOSEUP_SIZE = 1200;
export type PartBuildResult = {
  name: string;
  bytes: number;
  verts: number;
  tris: number;
  watertight: boolean;
  semanticParts: string[];
};

export type BuildResult = {
  parts: PartBuildResult[];
  previewBytes: number;
  closeupBytes: number;
  blueprintBytes: number;
};

/** Evaluate a script in strict mode and fail fast on any broken solid. */
export function evalStrict(
  session: ScultaSession,
  source: string,
  label: string,
): ScultaObservation {
  const observation = session.eval(source, { strict: true });
  if (!observation.ok || observation.boolean_approximate) {
    throw new Error(
      `sculta strict eval failed for ${label}: ${observation.text ?? JSON.stringify(observation)}`,
    );
  }
  for (const [name, invariants] of Object.entries(observation.parts)) {
    if (!invariants.watertight || invariants.non_manifold_edges > 0) {
      throw new Error(
        `${label} part "${name}" is not a watertight manifold ` +
          `(watertight=${invariants.watertight}, non-manifold edges=${invariants.non_manifold_edges})`,
      );
    }
  }
  return observation;
}

function requireScript(scripts: Record<string, string>, name: string): string {
  const source = scripts[name];
  if (source === undefined) {
    throw new Error(`missing generated script "${name}"`);
  }
  return source;
}

/** Generate scripts, export per-part GLBs, preview PNG and blueprint SVG. */
export async function buildMonument(
  model: MonumentModel,
): Promise<BuildResult> {
  const monument = model.id;
  const { scripts, semanticScripts } = writeModelScripts(model);
  mkdirSync(partsDir(monument), { recursive: true });
  mkdirSync(previewsDir(monument), { recursive: true });
  mkdirSync(blueprintsDir(monument), { recursive: true });

  const engine = await loadSculta();
  const parts: PartBuildResult[] = [];
  for (const name of model.partNames) {
    const source = semanticScripts[name];
    if (source === undefined) {
      throw new Error(`monument ${monument} has no semantic script for part "${name}"`);
    }
    const session = engine.createSession();
    const observation = evalStrict(session, source, name);
    const subNames = Object.keys(observation.parts);
    const invariants = subNames.map((sub) => observation.parts[sub]);
    if (subNames.length === 0 || invariants.some((entry) => entry === undefined)) {
      throw new Error(`part "${name}" exported no semantic sub-meshes`);
    }
    const glb = Buffer.from(
      applyThapRuaRoofUv(monument, name, session.exportSceneBytes("glb")),
    );
    writeFileSync(path.join(partsDir(monument), `${name}.glb`), glb);
    parts.push({
      name,
      bytes: glb.length,
      verts: invariants.reduce((sum, entry) => sum + (entry?.verts ?? 0), 0),
      tris: invariants.reduce((sum, entry) => sum + (entry?.tris ?? 0), 0),
      watertight: invariants.every((entry) => entry?.watertight === true),
      semanticParts: subNames,
    });
    session.free();
  }

  const scene = engine.createSession();
  evalStrict(scene, requireScript(scripts, "assembly"), "assembly");
  const png = Buffer.from(scene.exportScenePngBytes(PREVIEW_SIZE, "quad"));
  writeFileSync(path.join(previewsDir(monument), "assembly-quad.png"), png);
  const svg = scene.exportSceneSvg();
  writeFileSync(path.join(blueprintsDir(monument), "assembly.svg"), svg);
  scene.free();

  const closeup = engine.createSession();
  evalStrict(
    closeup,
    model.closeupParts.map((name) => requireScript(scripts, name)).join("\n"),
    "closeup",
  );
  const closeupPng = Buffer.from(
    closeup.exportScenePngBytes(CLOSEUP_SIZE, "iso"),
  );
  writeFileSync(
    path.join(previewsDir(monument), "closeup-pavilion.png"),
    closeupPng,
  );
  closeup.free();

  return {
    parts,
    previewBytes: png.length,
    closeupBytes: closeupPng.length,
    blueprintBytes: Buffer.byteLength(svg),
  };
}

async function main(): Promise<void> {
  const monument = parseMonumentArg();
  const result = await buildMonument(loadMonumentModel(monument));
  const total = result.parts.reduce((sum, part) => sum + part.bytes, 0);
  console.log(
    `built ${result.parts.length} parts for ${monument} ` +
      `(${result.parts.map((part) => `${part.name}.glb ${part.bytes} B`).join(", ")})`,
  );
  console.log(
    `total GLB ${total} B, preview ${result.previewBytes} B, ` +
      `closeup ${result.closeupBytes} B, blueprint ${result.blueprintBytes} B`,
  );
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
