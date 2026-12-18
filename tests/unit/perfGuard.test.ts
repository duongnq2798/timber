import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SCENE_DIR = path.join(ROOT, "src/scene");

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function sceneSources(): Array<{ file: string; text: string }> {
  return readdirSync(SCENE_DIR)
    .filter((name) => /\.(ts|tsx)$/.test(name))
    .map((name) => ({
      file: `src/scene/${name}`,
      text: read(`src/scene/${name}`),
    }));
}

describe("performance budget guards", () => {
  it("never auto-preloads heritage assets on mount in src/scene", () => {
    for (const { file, text } of sceneSources()) {
      expect(text, file).not.toMatch(
        /scheduleIdleHeritagePreload|preloadHeritageMaterials|preloadHeritageSculpts/,
      );
    }
  });

  it("does not schedule an idle callback that preloads heritage assets", () => {
    for (const { file, text } of sceneSources()) {
      const idleBlocks = text.match(/requestIdleCallback[\s\S]{0,400}/g) ?? [];
      for (const block of idleBlocks) {
        expect(block, file).not.toMatch(/heritage|preloadHeritage|useGLTF\.preload/i);
      }
    }
  });

  it("keeps the lotus decor on a single instanced mesh with castShadow disabled", () => {
    const decor = read("src/scene/HeritageDecor.tsx");
    expect(decor).toMatch(/<instancedMesh[\s\S]{0,300}castShadow=\{false\}/);
    expect(decor).toContain("LOTUS_CLUSTERS.length");
  });

  it("keeps every decorative mesh in HeritageDecor non-shadow-casting", () => {
    const decor = read("src/scene/HeritageDecor.tsx");
    const jsx = decor.slice(decor.indexOf("export function HeritageDecor"));
    const decorSubtree = decor.slice(decor.indexOf("function LotusClusters"));
    expect(jsx.length).toBeGreaterThan(0);
    expect(decorSubtree).not.toMatch(/castShadow=\{true\}/);
    expect(decorSubtree).not.toMatch(/\scastShadow(?=[\s/>])/);
    const disabled = decorSubtree.match(/castShadow=\{false\}/g) ?? [];
    expect(disabled.length).toBeGreaterThanOrEqual(3);
  });

  it("keeps the Khuê Văn Các details instanced and non-shadow-casting", () => {
    const details = read("src/scene/ManifestDetailLayer.tsx");
    expect(details).not.toMatch(/castShadow=\{true\}/);
    expect(details).not.toMatch(/\scastShadow(?=[\s/>])/);
    expect(details).not.toMatch(/castShadow: true/);
    expect(details).not.toMatch(/<pointLight|<spotLight|PointLight\(/);
    const instanced = details.match(/<instancedMesh[\s\S]{0,300}?castShadow=\{false\}/g) ?? [];
    expect(instanced.length).toBeGreaterThanOrEqual(2);
    // The calibrated Khuê Văn Các transforms live in the declarative spec.
    const specs = read("src/geometry/detailOverlaySpecs.ts");
    expect(specs).toContain("pillarReliefMatrices()");
    expect(specs).toContain("galleryFriezeMatrices()");
  });

  it("draws the 96 balustrade spindles as one InstancedMesh inside the balustrade part", () => {
    const part = read("src/scene/ScultaPart.tsx");
    const spindles = part.match(/<instancedMesh[\s\S]{0,200}?name="kvc-baluster-spindles"/g) ?? [];
    expect(spindles).toHaveLength(1);
    expect(part).toContain("kvcBalusterMatrices(layout)");
    // Rendered for every finish: the mount is not gated on `finish` or shading.
    const mount = part.slice(part.indexOf("export function ScultaPart"));
    expect(mount).toMatch(/KVC_BALUSTER_HOST \? \(\s*<KvcBalusterSpindles/);
  });

  it("mounts the Khuê Văn Các details only in the Hoàn thiện finish, also under provenance shading", () => {
    const details = read("src/scene/ManifestDetailLayer.tsx");
    const gate = details.slice(details.indexOf("export function ManifestDetailLayer"));
    expect(gate).toMatch(/finish !== "heritage"/);
    expect(gate).toMatch(/return null/);
    // Provenance shading keeps the details mounted with epistemic tier materials.
    expect(details).toContain("epistemicMaterial(groupEpistemicTier(group))");
    expect(details).toContain("epistemicMaterial(entry.tier)");
    // The three tiers of the Khuê Văn Các couplets/plaques stay declared.
    const specs = read("src/geometry/detailOverlaySpecs.ts");
    expect(specs).toContain('"observed_geometry"');
    expect(specs).toContain('"architectural_inference"');
    expect(specs).toContain('"ai_detail"');
  });
});
