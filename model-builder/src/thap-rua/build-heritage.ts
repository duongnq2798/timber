import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadSculta } from "sculta-3d";
import { evalStrict } from "../build";
import { loadThapRuaData } from "./data";
import { roofFinialsHeritageScript } from "./heritage";
import { compactGlbWithUv, stripUnwrapOps } from "./roof-uv";
import { isMainModule, PROJECT_ROOT } from "../paths";

/** Write public/models/thap-rua/heritage/roofFinials.glb from the high-detail script. */
export async function buildThapRuaHeritage(): Promise<{ file: string; bytes: number }> {
  const data = loadThapRuaData();
  const engine = await loadSculta();
  const session = engine.createSession();
  try {
    const observation = evalStrict(
      session,
      stripUnwrapOps(roofFinialsHeritageScript(data)),
      "roofFinials-heritage",
    );
    const part = observation.parts.roofFinials;
    if (part === undefined || !part.watertight || part.non_manifold_edges > 0) {
      throw new Error("roofFinials heritage sculpt is not a watertight manifold");
    }
    const dir = path.join(PROJECT_ROOT, "../public/models/thap-rua/heritage");
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "roofFinials.glb");
    const bytes = Buffer.from(
      compactGlbWithUv(session.exportSceneBytes("glb"), { tangents: false }),
    );
    writeFileSync(file, bytes);
    return { file, bytes: bytes.length };
  } finally {
    session.free();
  }
}

if (isMainModule(import.meta.url)) {
  buildThapRuaHeritage()
    .then(({ file, bytes }) => console.log(`wrote ${file} (${bytes} B)`))
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    });
}
