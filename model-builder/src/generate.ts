import { mkdirSync, writeFileSync } from "node:fs";
import { loadBuildingData, type BuildingData } from "./load-data";
import { isMainModule, parseMonumentArg, scriptPath, workMonumentDir } from "./paths";
import { pillarScript } from "./parts/pillar";
import { pondScript } from "./parts/pond";
import { stepsScript } from "./parts/steps";

export const PART_NAMES = ["pond", "pillar", "steps"] as const;
export type PartName = (typeof PART_NAMES)[number];
export type ScriptName = PartName | "assembly";

/** Sculta-Pipe source for every part plus the combined assembly scene. */
export function generateScripts(data: BuildingData): Record<ScriptName, string> {
  const pond = pondScript(data);
  const pillar = pillarScript(data);
  const steps = stepsScript(data);
  return { pond, pillar, steps, assembly: [pond, pillar, steps].join("\n") };
}

export function writeScripts(
  monument: string,
  data: BuildingData,
): Record<ScriptName, string> {
  const scripts = generateScripts(data);
  mkdirSync(workMonumentDir(monument), { recursive: true });
  for (const [name, source] of Object.entries(scripts)) {
    writeFileSync(scriptPath(monument, name), source);
  }
  return scripts;
}

function main(): void {
  const monument = parseMonumentArg();
  const data = loadBuildingData();
  writeScripts(monument, data);
  console.log(`generated ${PART_NAMES.length} parts + assembly in work/${monument}`);
}

if (isMainModule(import.meta.url)) {
  main();
}
