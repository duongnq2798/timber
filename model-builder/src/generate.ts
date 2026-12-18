import { mkdirSync, writeFileSync } from "node:fs";
import { type BuildingData } from "./load-data";
import { type MonumentModel } from "./monument";
import { loadMonumentModel } from "./monuments";
import {
  isMainModule,
  parseMonumentArg,
  scriptPath,
  semanticScriptPath,
  semanticScriptsDir,
} from "./paths";
import { beamsScript } from "./parts/beams";
import { columnsScript } from "./parts/columns";
import { dauDaoScript } from "./parts/dau-dao";
import { floorFrameScript } from "./parts/floor-frame";
import { gateScript } from "./parts/gate";
import { pillarScript } from "./parts/pillar";
import { pondScript, pondSemanticScript } from "./parts/pond";
import { ridgeOrnamentScript } from "./parts/ridge-ornament";
import { roofFrameScript, roofFrameSemanticScript } from "./parts/roof-frame";
import { roofTilesScript, roofTilesSemanticScript } from "./parts/roof-tiles";
import { stepsScript, stepsSemanticScript } from "./parts/steps";
import { strutsScript } from "./parts/struts";
import { wallsScript } from "./parts/walls";
import { SEMANTIC_MATERIALS } from "./semantic";

export const PART_NAMES = [
  "pond",
  "pillar",
  "steps",
  "gate",
  "struts",
  "floorFrame",
  "columns",
  "beams",
  "walls",
  "roofFrame",
  "roofTiles",
  "dauDao",
  "ridgeOrnament",
] as const;
export type PartName = (typeof PART_NAMES)[number];
export type ScriptName = PartName | "assembly";

const PART_GENERATORS: Record<PartName, (data: BuildingData) => string> = {
  pond: pondScript,
  pillar: pillarScript,
  steps: stepsScript,
  gate: gateScript,
  struts: strutsScript,
  floorFrame: floorFrameScript,
  columns: columnsScript,
  beams: beamsScript,
  walls: wallsScript,
  roofFrame: roofFrameScript,
  roofTiles: roofTilesScript,
  dauDao: dauDaoScript,
  ridgeOrnament: ridgeOrnamentScript,
};

/**
 * Per-part export scripts carrying the seven semantic material slots. The
 * multi-material parts emit one sub-part per slot (<part>__<material>); the
 * single-material parts reuse the wooden geometry with a semantic tone.
 */
const SEMANTIC_PART_GENERATORS: Record<PartName, (data: BuildingData) => string> = {
  pond: pondSemanticScript,
  pillar: (data) => pillarScript(data, SEMANTIC_MATERIALS.limestone),
  steps: stepsSemanticScript,
  gate: (data) => gateScript(data, SEMANTIC_MATERIALS.lim_wood),
  struts: (data) => strutsScript(data, SEMANTIC_MATERIALS.lim_wood),
  floorFrame: (data) => floorFrameScript(data, SEMANTIC_MATERIALS.lim_wood),
  columns: (data) => columnsScript(data, SEMANTIC_MATERIALS.lim_wood),
  beams: (data) => beamsScript(data, SEMANTIC_MATERIALS.lim_wood),
  walls: (data) => wallsScript(data, SEMANTIC_MATERIALS.lim_wood),
  roofFrame: roofFrameSemanticScript,
  roofTiles: roofTilesSemanticScript,
  dauDao: (data) => dauDaoScript(data, SEMANTIC_MATERIALS.lime_plaster),
  ridgeOrnament: (data) => ridgeOrnamentScript(data, SEMANTIC_MATERIALS.lime_plaster),
};

/** Semantic export scripts for all thirteen parts, keyed by part name. */
export function generateSemanticScripts(
  data: BuildingData,
): Record<PartName, string> {
  const scripts = {} as Record<PartName, string>;
  for (const name of PART_NAMES) {
    scripts[name] = SEMANTIC_PART_GENERATORS[name](data);
  }
  return scripts;
}

/** Sculta-Pipe source for every part plus the combined assembly scene. */
export function generateScripts(data: BuildingData): Record<ScriptName, string> {
  const scripts = {} as Record<PartName, string>;
  for (const name of PART_NAMES) {
    scripts[name] = PART_GENERATORS[name](data);
  }
  const assembly = PART_NAMES.map((name) => scripts[name]).join("\n");
  return { ...scripts, assembly };
}

/** Write a monument's part, assembly and semantic scripts into work/<monument>. */
export function writeModelScripts(model: MonumentModel): {
  scripts: Record<string, string>;
  semanticScripts: Record<string, string>;
} {
  const scripts = model.scripts();
  const semanticScripts = model.semanticScripts();
  mkdirSync(semanticScriptsDir(model.id), { recursive: true });
  for (const [name, source] of Object.entries(scripts)) {
    writeFileSync(scriptPath(model.id, name), source);
  }
  for (const [name, source] of Object.entries(semanticScripts)) {
    writeFileSync(semanticScriptPath(model.id, name), source);
  }
  return { scripts, semanticScripts };
}

function main(): void {
  const model = loadMonumentModel(parseMonumentArg());
  writeModelScripts(model);
  console.log(`generated ${model.partNames.length} parts + assembly in work/${model.id}`);
}

if (isMainModule(import.meta.url)) {
  main();
}
