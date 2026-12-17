import { describe, expect, it } from "vitest";
import { sculptsYamlPath } from "../src/paths";
import {
  DEFAULT_MAX_OUTPUT_BYTES,
  DEFAULT_SIMPLIFY_TRIGGER_BYTES,
  loadSculptsManifest,
  parseSculptsManifest,
} from "../src/sculpt-schema";

const BASE = `monument: test-monument
sculpts:
  - id: ridge
    sourceFile: ridge.glb
    material: lime_plaster
    simplifyTargetTris: 18000
    meshy:
      mode: image-to-3d
      imagePath: SOURCES/test-monument/ref-crops/ref.png
    placement:
      kind: ridge
      targetLengthM: 2.5
      minYM: 7.885
`;

describe("sculpts.yaml schema", () => {
  it("validates SOURCES/chua-mot-cot/sculpts.yaml", () => {
    const manifest = loadSculptsManifest(sculptsYamlPath("chua-mot-cot"));
    expect(manifest.monument).toBe("chua-mot-cot");
    expect(manifest.maxOutputBytes).toBe(512000);
    expect(manifest.simplifyTriggerBytes).toBe(460800);
    expect(manifest.sculpts.map((entry) => entry.id)).toEqual([
      "ridgeOrnament",
      "dauDao",
      "lotusCluster",
    ]);

    const ridge = manifest.sculpts[0]!;
    expect(ridge.material).toBe("lime_plaster");
    expect(ridge.simplifyTargetTris).toBe(18000);
    expect(ridge.meshy.mode).toBe("image-to-3d");
    expect(ridge.meshy.aiModel).toBe("latest");
    expect(ridge.meshy.shouldRemesh).toBe(true);
    expect(ridge.meshy.shouldTexture).toBe(false);
    expect(ridge.meshy.targetPolycount).toBe(30000);
    expect(ridge.meshy.topology).toBe("triangle");
    expect(ridge.placement).toEqual({
      kind: "ridge",
      targetLengthM: 2.5,
      minYM: 7.885,
    });

    const dauDao = manifest.sculpts[1]!;
    expect(dauDao.simplifyTargetTris).toBeNull();
    expect(dauDao.placement).toEqual({
      kind: "corners",
      targetHeightM: 0.76,
      cornerCentreM: 2.06,
      baseYM: 6.925,
      corners: [
        { sx: 1, sz: 1 },
        { sx: 1, sz: -1 },
        { sx: -1, sz: 1 },
        { sx: -1, sz: -1 },
      ],
    });

    const lotus = manifest.sculpts[2]!;
    expect(lotus.material).toBe("glazed_green");
    expect(lotus.simplifyTargetTris).toBe(6000);
    expect(lotus.meshy.mode).toBe("text-to-3d");
    expect(lotus.meshy.prompt).toContain("lotus blossom");
    expect(lotus.meshy.targetPolycount).toBe(3500);
    expect(lotus.placement).toEqual({
      kind: "anchor",
      targetHeightM: 0.32,
      position: [0, 0, 0],
      rotationYDeg: 0,
    });
  });

  it("fills defaults for budgets and meshy options", () => {
    const manifest = parseSculptsManifest(BASE);
    expect(manifest.maxOutputBytes).toBe(DEFAULT_MAX_OUTPUT_BYTES);
    expect(manifest.simplifyTriggerBytes).toBe(DEFAULT_SIMPLIFY_TRIGGER_BYTES);
    const meshy = manifest.sculpts[0]!.meshy;
    expect(meshy.aiModel).toBe("latest");
    expect(meshy.shouldRemesh).toBe(true);
    expect(meshy.shouldTexture).toBe(false);
    expect(meshy.targetPolycount).toBe(30000);
    expect(meshy.topology).toBe("triangle");
  });

  it("accepts ridge, corners and anchor placement kinds", () => {
    const yaml = `monument: demo
sculpts:
  - id: ridgeOne
    sourceFile: ridgeOne.glb
    material: lime_plaster
    simplifyTargetTris: 12000
    meshy: { mode: text-to-3d, prompt: "ridge ornament" }
    placement: { kind: ridge, targetLengthM: 3, minYM: 5 }
  - id: cornersOne
    sourceFile: cornersOne.glb
    material: limestone
    simplifyTargetTris: null
    meshy: { mode: text-to-3d, prompt: "corner finial" }
    placement:
      kind: corners
      targetHeightM: 0.5
      cornerCentreM: 1.5
      baseYM: 4.25
      corners: [{ sx: 1, sz: 1 }, { sx: -1, sz: -1 }]
  - id: anchorOne
    sourceFile: anchorOne.glb
    material: lim_wood
    simplifyTargetTris: null
    meshy: { mode: text-to-3d, prompt: "lotus bud", topology: quad }
    placement:
      kind: anchor
      targetHeightM: 1.1
      position: [0.5, 2.25, -1.5]
      rotationYDeg: 45
`;
    const manifest = parseSculptsManifest(yaml);
    expect(manifest.sculpts).toHaveLength(3);
    expect(manifest.sculpts[2]!.placement).toEqual({
      kind: "anchor",
      targetHeightM: 1.1,
      position: [0.5, 2.25, -1.5],
      rotationYDeg: 45,
    });
    expect(manifest.sculpts[2]!.meshy.topology).toBe("quad");
  });

  it("allows anchor placement without rotationYDeg", () => {
    const yaml = BASE.replace(
      "kind: ridge\n      targetLengthM: 2.5\n      minYM: 7.885",
      "kind: anchor\n      targetHeightM: 1\n      position: [0, 0, 0]",
    );
    const manifest = parseSculptsManifest(yaml);
    expect(manifest.sculpts[0]!.placement).toEqual({
      kind: "anchor",
      targetHeightM: 1,
      position: [0, 0, 0],
    });
  });

  it("rejects text-to-3d without a prompt", () => {
    const yaml = BASE.replace(
      "mode: image-to-3d\n      imagePath: SOURCES/test-monument/ref-crops/ref.png",
      "mode: text-to-3d",
    );
    expect(() => parseSculptsManifest(yaml)).toThrow(/requires a prompt/);
  });

  it("rejects duplicate ids, bad materials, unknown placement kinds and bad budgets", () => {
    const duplicated = BASE + BASE.slice(BASE.indexOf("  - id: ridge"));
    expect(() => parseSculptsManifest(duplicated)).toThrow(/duplicate sculpt id/);

    expect(() =>
      parseSculptsManifest(BASE.replace("material: lime_plaster", "material: gold")),
    ).toThrow(/material/);

    expect(() =>
      parseSculptsManifest(BASE.replace("kind: ridge", "kind: spiral")),
    ).toThrow(/placement|Invalid/);

    expect(() =>
      parseSculptsManifest(
        `monument: test\nmaxOutputBytes: 100\nsimplifyTriggerBytes: 200\n${BASE.slice(
          BASE.indexOf("sculpts:"),
        )}`,
      ),
    ).toThrow(/simplifyTriggerBytes/);
  });

  it("rejects invalid YAML with the source name", () => {
    expect(() => parseSculptsManifest("sculpts: [unclosed", "bad.yaml")).toThrow(
      /bad\.yaml/,
    );
  });
});
