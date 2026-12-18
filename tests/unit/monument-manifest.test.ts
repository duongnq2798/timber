// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  EXPLODE_ORDER,
  PARTS,
  PART_ORDER,
  getPartsForMonument,
} from "@/geometry/parts";
import { stageCaption, stageString } from "@/lib/i18n/build";
import { ACTIVE_MONUMENT, getMonument, type MonumentEntry } from "@/lib/monument";
import {
  MonumentManifestSchema,
  getMonumentManifest,
  registerMonumentManifest,
} from "@/lib/monumentManifest";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import {
  BUILD_DURATION_S,
  DROP_FRACTION,
  DROP_HEIGHT_M,
  PART_STAGE,
  STAGES,
  getAssemblyForMonument,
  type StageId,
} from "@/scene/assembly";
import { FRAME_FOV, presetFraming } from "@/scene/camera";
import { CameraPresets } from "@/ui/CameraPresets";
import { MonumentSwitcher } from "@/ui/MonumentSwitcher";

const root = process.cwd();
const manifestPath = path.join(
  root,
  "data",
  "monuments",
  "chua-mot-cot.manifest.json",
);
const khueManifestPath = path.join(
  root,
  "data",
  "monuments",
  "khue-van-cac.manifest.json",
);

function rawManifest(): unknown {
  return JSON.parse(readFileSync(manifestPath, "utf8"));
}

function rawKhueManifest(): unknown {
  return JSON.parse(readFileSync(khueManifestPath, "utf8"));
}

const KHUE_MANIFEST_RAW = {
  id: "khue-van-cac",
  parts: [
    {
      id: "pillar",
      label: { vi: "Cột", en: "Pillar" },
      description: { vi: "Cột đá mẫu.", en: "Sample stone pillar." },
      paramKeys: ["pillar.diameter"],
      explodeOffset: [0, 0, 0],
      stageId: "pillar",
    },
  ],
  assembly: {
    durationS: 8,
    dropHeightM: 2,
    dropFraction: 0.5,
    stages: [
      {
        id: "pillar",
        seconds: 8,
        parts: ["pillar"],
        label: { vi: "Dựng cột", en: "Raising the pillar" },
        caption: { vi: "Dựng cột mẫu.", en: "Raising the sample pillar." },
      },
    ],
  },
  cameraPresets: [
    {
      id: "hero",
      shortcut: "1",
      label: { vi: "Toàn cảnh", en: "Overview" },
      framingMode: "fixed",
      fixedPose: { position: [4, 2, 4], target: [0, 1, 0] },
    },
  ],
  decor: { enabled: false, kind: "none" },
};

const KHUE_ENTRY: MonumentEntry = {
  ...ACTIVE_MONUMENT,
  id: "khue-van-cac",
  slug: "khue-van-cac",
  name: { vi: "Khuê Văn Các", en: "Khue Van Cac" },
  assets: {
    ...ACTIVE_MONUMENT.assets,
    modelsBase: "/models/khue-van-cac",
  },
  manifest: "monuments/khue-van-cac.manifest.json",
};

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE, lang: "vi" });
  registerMonumentManifest(KHUE_MANIFEST_RAW);
});

afterEach(() => {
  cleanup();
});

describe("monument manifest schema", () => {
  it("validates data/monuments/chua-mot-cot.manifest.json", () => {
    const parsed = MonumentManifestSchema.parse(rawManifest());
    expect(parsed.id).toBe("chua-mot-cot");
    expect(parsed.parts).toHaveLength(13);
    expect(parsed.assembly.durationS).toBe(20);
    expect(parsed.assembly.dropHeightM).toBe(1.5);
    expect(parsed.assembly.dropFraction).toBe(0.4);
    expect(parsed.assembly.stages).toHaveLength(14);
    expect(parsed.cameraPresets.map((preset) => preset.id)).toEqual([
      "hero",
      "roof",
      "struts",
      "pillar",
    ]);
    expect(parsed.decor).toEqual({
      enabled: true,
      kind: "chua-mot-cot-lotus-shrine",
    });
    expect(getMonumentManifest("chua-mot-cot")).toEqual(parsed);
  });

  it("validates data/monuments/khue-van-cac.manifest.json", () => {
    const parsed = MonumentManifestSchema.parse(rawKhueManifest());
    expect(parsed.id).toBe("khue-van-cac");
    expect(parsed.cameraPresets.map((preset) => preset.id)).toEqual([
      "hero",
      "roof",
      "sunWindow",
      "pillars",
    ]);
  });

  it("binds every non-hero preset to its part with the exact part labels", () => {
    const chua = MonumentManifestSchema.parse(rawManifest());
    const roof = chua.cameraPresets.find((preset) => preset.id === "roof");
    expect(roof?.partId).toBe("ridgeOrnament");
    expect(roof?.label).toEqual({ vi: "Lưỡng long chầu nguyệt", en: "Ridge ornament" });

    const khue = MonumentManifestSchema.parse(rawKhueManifest());
    for (const manifest of [chua, khue]) {
      for (const preset of manifest.cameraPresets) {
        if (preset.id === "hero") {
          expect(preset.label).toEqual({ vi: "Toàn cảnh", en: "Overview" });
          continue;
        }
        const part = manifest.parts.find((candidate) => candidate.id === preset.partId);
        expect(part, `${manifest.id}/${preset.id}`).toBeDefined();
        expect(preset.label).toEqual(part?.label);
      }
    }
  });

  it("rejects invented preset labels and presets without a partId", () => {
    const base = rawManifest() as Record<string, unknown>;
    const presets = base.cameraPresets as Record<string, unknown>[];
    const roof = presets.find((preset) => preset.id === "roof");
    expect(roof).toBeDefined();

    expect(() =>
      MonumentManifestSchema.parse({
        ...base,
        cameraPresets: [
          ...presets.filter((preset) => preset.id !== "roof"),
          { ...roof, label: { vi: "Nóc rồng", en: "Roof" } },
        ],
      }),
    ).toThrow(/label must match part .*ridgeOrnament/);

    expect(() =>
      MonumentManifestSchema.parse({
        ...base,
        cameraPresets: [
          ...presets.filter((preset) => preset.id !== "roof"),
          { ...roof, partId: "notAPart" },
        ],
      }),
    ).toThrow(/refers to unknown part/);

    const roofWithoutPartId = Object.fromEntries(
      Object.entries(roof as Record<string, unknown>).filter(([key]) => key !== "partId"),
    );
    expect(() =>
      MonumentManifestSchema.parse({
        ...base,
        cameraPresets: [
          ...presets.filter((preset) => preset.id !== "roof"),
          roofWithoutPartId,
        ],
      }),
    ).toThrow(/needs a partId/);

    const hero = presets.find((preset) => preset.id === "hero");
    expect(() =>
      MonumentManifestSchema.parse({
        ...base,
        cameraPresets: [{ ...hero, label: { vi: "Tổng quan", en: "Overview" } }, ...presets.slice(1)],
      }),
    ).toThrow(/must be labelled/);

    const khue = rawKhueManifest() as Record<string, unknown>;
    const khuePresets = khue.cameraPresets as Record<string, unknown>[];
    const khueRoof = khuePresets.find((preset) => preset.id === "roof");
    expect(() =>
      MonumentManifestSchema.parse({
        ...khue,
        cameraPresets: khuePresets.map((preset) =>
          preset.id === "roof" ? { ...khueRoof, label: { vi: "Mái chồng diêm", en: "Two-tier roof" } } : preset,
        ),
      }),
    ).toThrow(/label must match part .*upperRoof/);
  });

  it("links the manifest from the monument registry", () => {
    const entry = getMonument("chua-mot-cot");
    expect(entry.manifest).toBe("monuments/chua-mot-cot.manifest.json");
    const linked = path.join(root, "data", entry.manifest);
    expect(MonumentManifestSchema.parse(JSON.parse(readFileSync(linked, "utf8"))).id).toBe(
      entry.id,
    );
  });

  it("rejects malformed manifests with clear messages", () => {
    const base = rawManifest() as Record<string, unknown>;
    const parts = base.parts as Record<string, unknown>[];
    expect(() =>
      MonumentManifestSchema.parse({
        ...base,
        parts: [...parts, parts[0]],
      }),
    ).toThrow(/duplicate part id/);
    expect(() =>
      MonumentManifestSchema.parse({
        ...base,
        parts: [{ ...parts[0], stageId: "missing" }, ...parts.slice(1)],
      }),
    ).toThrow(/unknown stage/);
    expect(() =>
      MonumentManifestSchema.parse({
        ...base,
        cameraPresets: [
          {
            id: "hero",
            shortcut: "1",
            label: { vi: "Toàn cảnh", en: "Overview" },
            framingMode: "fixed",
          },
        ],
      }),
    ).toThrow(/fixedPose/);
    expect(() =>
      MonumentManifestSchema.parse({
        ...base,
        parts: [{ ...parts[0], paramKeys: ["not.a.param"] }, ...parts.slice(1)],
      }),
    ).toThrow();
  });
});

describe("data-driven parts and assembly", () => {
  it("builds PARTS, PART_ORDER and EXPLODE_ORDER from the manifest", () => {
    const manifest = getMonumentManifest("chua-mot-cot");
    expect(PART_ORDER).toEqual(manifest.parts.map((part) => part.id));
    expect(EXPLODE_ORDER).toEqual(PART_ORDER);
    expect(Object.keys(PARTS)).toEqual(PART_ORDER);
    for (const part of manifest.parts) {
      const info = PARTS[part.id as keyof typeof PARTS];
      expect(info.label).toEqual(part.label);
      expect(info.description).toEqual(part.description);
      expect(info.paramKeys).toEqual(part.paramKeys);
      expect(info.extraParamKeys).toEqual(part.extraParamKeys);
      expect(info.explodeOffset).toEqual(part.explodeOffset);
      expect(info.stageId).toBe(part.stageId);
    }
  });

  it("builds STAGES, PART_STAGE and timing from the manifest", () => {
    const manifest = getMonumentManifest("chua-mot-cot");
    const specs = manifest.assembly.stages;
    const total = specs.reduce((sum, spec) => sum + spec.seconds, 0);
    expect(BUILD_DURATION_S).toBe(manifest.assembly.durationS);
    expect(DROP_HEIGHT_M).toBe(manifest.assembly.dropHeightM);
    expect(DROP_FRACTION).toBe(manifest.assembly.dropFraction);
    expect(STAGES.map((stage) => stage.id)).toEqual(specs.map((spec) => spec.id));
    STAGES.forEach((stage, index) => {
      const spec = specs[index];
      expect(stage.parts).toEqual(spec.parts);
      expect(stage.duration).toBeCloseTo(spec.seconds / total, 12);
      expect(stage.label).toEqual(spec.label);
      expect(stage.caption).toEqual(spec.caption);
    });
    for (const part of manifest.parts) {
      expect(PART_STAGE[part.id as keyof typeof PART_STAGE]).toBe(part.stageId);
    }
  });

  it("reads stage labels and captions from the manifest", () => {
    const manifest = getMonumentManifest("chua-mot-cot");
    for (const spec of manifest.assembly.stages) {
      const stageId = spec.id as StageId;
      expect(stageString(stageId, "vi")).toBe(spec.label.vi.normalize("NFC"));
      expect(stageString(stageId, "en")).toBe(spec.label.en.normalize("NFC"));
      expect(stageCaption(stageId, "vi")).toBe(spec.caption.vi.normalize("NFC"));
      expect(stageCaption(stageId, "en")).toBe(spec.caption.en.normalize("NFC"));
    }
  });

  it("serves another monument's parts and assembly without new code", () => {
    const parts = getPartsForMonument("khue-van-cac");
    expect(parts.pillar.label).toEqual({ vi: "Cột", en: "Pillar" });
    const assembly = getAssemblyForMonument("khue-van-cac");
    expect(assembly.durationS).toBe(8);
    expect(assembly.stages.map((stage) => stage.id)).toEqual(["pillar"]);
    expect(assembly.partStage).toEqual({ pillar: "pillar" });
  });
});

describe("CameraPresets from the manifest", () => {
  it("renders every manifest preset with its shortcut and label", () => {
    const manifest = getMonumentManifest("chua-mot-cot");
    render(createElement(CameraPresets));
    for (const preset of manifest.cameraPresets) {
      const button = screen.getByRole("button", {
        name: `${preset.shortcut} ${preset.label.vi}`,
      });
      expect(button).toBeTruthy();
      expect(button.getAttribute("aria-pressed")).toBe(
        preset.id === "hero" ? "true" : "false",
      );
    }
    fireEvent.click(screen.getByRole("button", { name: "2 Lưỡng long chầu nguyệt" }));
    expect(useTimber.getState().cameraPreset).toBe("roof");
  });

  it("renders a second monument's presets from its registered manifest", () => {
    useTimber.setState({ monumentId: "khue-van-cac" });
    render(createElement(CameraPresets));
    expect(screen.getByRole("button", { name: "1 Toàn cảnh" })).toBeTruthy();
  });
});

describe("presetFraming with framingMode fixed", () => {
  it("returns the manifest's fixedPose directly for a second monument", () => {
    const framing = presetFraming("hero", 1.6, { monumentId: "khue-van-cac" });
    expect(framing).toEqual({
      position: [4, 2, 4],
      target: [0, 1, 0],
      fov: FRAME_FOV,
    });
  });

  it("honours an explicit fov in fixedPose", () => {
    const manifest = registerMonumentManifest({
      ...KHUE_MANIFEST_RAW,
      id: "khue-van-cac-wide",
      cameraPresets: [
        {
          id: "hero",
          shortcut: "1",
          label: { vi: "Toàn cảnh", en: "Overview" },
          framingMode: "fixed",
          fixedPose: { position: [8, 4, 8], target: [0, 2, 0], fov: 55 },
        },
      ],
    });
    expect(presetFraming("hero", 1.6, { manifest })).toEqual({
      position: [8, 4, 8],
      target: [0, 2, 0],
      fov: 55,
    });
  });

  it("throws for a preset id the manifest does not declare", () => {
    expect(() =>
      presetFraming("roof", 1.6, { monumentId: "khue-van-cac" }),
    ).toThrow(/Unknown camera preset "roof"/);
  });
});

describe("MonumentSwitcher", () => {
  it("renders nothing while the registry holds one monument", () => {
    const { container } = render(
      createElement(MonumentSwitcher, { monuments: [ACTIVE_MONUMENT] }),
    );
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole("group", { name: "Chuyển công trình" })).toBeNull();
  });

  it("shows the pills once more than one monument exists", () => {
    render(
      createElement(MonumentSwitcher, {
        monuments: [ACTIVE_MONUMENT, KHUE_ENTRY],
      }),
    );
    const group = screen.getByRole("group", { name: "Chuyển công trình" });
    expect(group).toBeTruthy();
    const active = screen.getByRole("button", { name: "Chùa Một Cột" });
    const other = screen.getByRole("button", { name: "Khuê Văn Các" });
    expect(active.getAttribute("aria-pressed")).toBe("true");
    expect(other.getAttribute("aria-pressed")).toBe("false");

    act(() => {
      useTimber.setState({ monumentId: "khue-van-cac" });
    });
    fireEvent.click(active);
    expect(useTimber.getState().monumentId).toBe("chua-mot-cot");
  });
});

describe("monumentId store action", () => {
  it("resets selection, build progress and camera preset on a valid switch", () => {
    useTimber.setState({
      selectedPartId: "pillar",
      buildProgress: 0.3,
      cameraPreset: "roof",
      mode: "build",
    });
    const tick = useTimber.getState().cameraPresetTick;
    useTimber.getState().setMonumentId("chua-mot-cot");
    const state = useTimber.getState();
    expect(state.monumentId).toBe("chua-mot-cot");
    expect(state.selectedPartId).toBeNull();
    expect(state.buildProgress).toBe(INITIAL_TIMBER_STATE.buildProgress);
    expect(state.cameraPreset).toBe("hero");
    expect(state.cameraPresetTick).toBe(tick + 1);
  });

  it("ignores an unknown monument id", () => {
    useTimber.getState().setMonumentId("not-registered");
    expect(useTimber.getState().monumentId).toBe("chua-mot-cot");
  });
});
