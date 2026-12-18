// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { stageCaption } from "@/lib/i18n/build";
import { handleKey, shortcutForKey } from "@/lib/shortcuts";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import { STAGES } from "@/scene/assembly";
import {
  CAMERA_PRESET_ANIMATION_MS,
  FRAME_FOV,
  frameFor,
  lerpFraming,
  presetFraming,
  roofFraming,
  strutsFraming,
} from "@/scene/camera";
import { BuildControls } from "@/ui/BuildControls";
import { CameraPresets } from "@/ui/CameraPresets";
import { ModeBar } from "@/ui/ModeBar";

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE });
});

afterEach(() => {
  cleanup();
});

describe("camera preset store state", () => {
  it("starts on hero with zero ticks", () => {
    const state = useTimber.getState();
    expect(state.cameraPreset).toBe("hero");
    expect(state.cameraPresetTick).toBe(0);
    expect(state.cameraResetTick).toBe(0);
  });

  it("selectCameraPreset sets the preset and bumps the tick, even when repeated", () => {
    useTimber.getState().selectCameraPreset("roof");
    expect(useTimber.getState().cameraPreset).toBe("roof");
    expect(useTimber.getState().cameraPresetTick).toBe(1);
    useTimber.getState().selectCameraPreset("roof");
    expect(useTimber.getState().cameraPresetTick).toBe(2);
    useTimber.getState().selectCameraPreset("pillar");
    expect(useTimber.getState().cameraPreset).toBe("pillar");
    expect(useTimber.getState().cameraPresetTick).toBe(3);
  });

  it("resetCamera returns to hero and bumps cameraResetTick", () => {
    useTimber.getState().selectCameraPreset("struts");
    useTimber.getState().resetCamera();
    expect(useTimber.getState().cameraPreset).toBe("hero");
    expect(useTimber.getState().cameraResetTick).toBe(1);
    useTimber.getState().resetCamera();
    expect(useTimber.getState().cameraResetTick).toBe(2);
  });
});

describe("preset shortcuts 1-4", () => {
  it("maps 1-4 to the four presets and keeps the old keys", () => {
    expect(shortcutForKey("1")).toBe("preset-hero");
    expect(shortcutForKey("2")).toBe("preset-roof");
    expect(shortcutForKey("3")).toBe("preset-struts");
    expect(shortcutForKey("4")).toBe("preset-pillar");
    expect(shortcutForKey("h")).toBe("toggle-ui");
    expect(shortcutForKey("r")).toBe("reset-camera");
  });

  it("selects presets via handleKey", () => {
    expect(handleKey("2")).toBe(true);
    expect(useTimber.getState().cameraPreset).toBe("roof");
    expect(handleKey("3")).toBe(true);
    expect(useTimber.getState().cameraPreset).toBe("struts");
    expect(handleKey("4")).toBe(true);
    expect(useTimber.getState().cameraPreset).toBe("pillar");
    expect(handleKey("1")).toBe(true);
    expect(useTimber.getState().cameraPreset).toBe("hero");
  });

  it("ignores presets while typing or with modifiers held", () => {
    expect(handleKey("2", { typing: true })).toBe(false);
    expect(handleKey("3", { metaKey: true })).toBe(false);
    expect(handleKey("4", { ctrlKey: true })).toBe(false);
    expect(handleKey("1", { altKey: true })).toBe(false);
    expect(useTimber.getState().cameraPreset).toBe("hero");
    expect(useTimber.getState().cameraPresetTick).toBe(0);
  });
});

describe("CameraPresets UI", () => {
  it("renders four bilingual buttons with aria-pressed on the active preset", () => {
    render(createElement(CameraPresets));
    const group = screen.getByRole("group", { name: "Góc nhìn camera" });
    expect(group).toBeTruthy();
    for (const label of [
      "1 Toàn cảnh",
      "2 Lưỡng long chầu nguyệt",
      "3 Cánh gỗ đỡ",
      "4 Cột đá",
    ]) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
    expect(
      screen.getByRole("button", { name: "1 Toàn cảnh" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen
        .getByRole("button", { name: "2 Lưỡng long chầu nguyệt" })
        .getAttribute("aria-pressed"),
    ).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "2 Lưỡng long chầu nguyệt" }));
    expect(useTimber.getState().cameraPreset).toBe("roof");
    expect(
      screen
        .getByRole("button", { name: "2 Lưỡng long chầu nguyệt" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen.getByRole("button", { name: "1 Toàn cảnh" }).getAttribute("aria-pressed"),
    ).toBe("false");
  });

  it("switches labels to English", () => {
    useTimber.setState({ lang: "en" });
    render(createElement(CameraPresets));
    for (const label of [
      "1 Overview",
      "2 Ridge ornament",
      "3 Wooden struts",
      "4 Stone pillar",
    ]) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
    expect(screen.getByRole("group", { name: "Camera views" })).toBeTruthy();
  });

  it("shows the preset bar only in overview mode", () => {
    render(createElement(ModeBar));
    expect(screen.getByRole("group", { name: "Góc nhìn camera" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dựng" }));
    expect(screen.queryByRole("group", { name: "Góc nhìn camera" })).toBeNull();
  });
});

describe("preset framings and glide math", () => {
  it("gives each preset its own pose with the shared fov", () => {
    const hero = presetFraming("hero", 1.6);
    const roof = presetFraming("roof", 1.6);
    const struts = presetFraming("struts", 1.6);
    const pillar = presetFraming("pillar", 1.6);
    expect(hero).toEqual(frameFor(1.6, false));
    expect(roof).toEqual(roofFraming(1.6));
    expect(struts).toEqual(strutsFraming(1.6));
    for (const framing of [hero, roof, struts, pillar]) {
      expect(framing.fov).toBe(FRAME_FOV);
    }
    expect(new Set([hero, roof, struts, pillar].map((f) => f.position.join(","))).size).toBe(4);
    expect(pillar.position[1]).toBeLessThan(roof.position[1]);
  });

  it("lerps framings with ease-in-out endpoints and midpoint", () => {
    const from = presetFraming("hero", 1.6);
    const to = presetFraming("roof", 1.6);
    expect(lerpFraming(from, to, 0)).toEqual(from);
    expect(lerpFraming(from, to, 1)).toEqual(to);
    const mid = lerpFraming(from, to, 0.5);
    expect(mid.position[1]).toBeGreaterThan(Math.min(from.position[1], to.position[1]));
    expect(mid.position[1]).toBeLessThan(Math.max(from.position[1], to.position[1]));
    expect(CAMERA_PRESET_ANIMATION_MS).toBe(1100);
  });

  it("glides the position on a spherical shortest arc around the target", () => {
    const from = { position: [0, 0, 10] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: FRAME_FOV };
    const to = { position: [10, 0, 0] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: FRAME_FOV };
    const mid = lerpFraming(from, to, 0.5);
    expect(Math.hypot(...mid.position)).toBeCloseTo(10, 5);
    expect(mid.position[0]).toBeCloseTo(10 * Math.SQRT1_2, 5);
    expect(mid.position[2]).toBeCloseTo(10 * Math.SQRT1_2, 5);

    const deg = (d: number) => (d * Math.PI) / 180;
    const seamFrom = { position: [10 * Math.sin(deg(170)), 0, 10 * Math.cos(deg(170))] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: FRAME_FOV };
    const seamTo = { position: [10 * Math.sin(deg(-170)), 0, 10 * Math.cos(deg(-170))] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: FRAME_FOV };
    const seamMid = lerpFraming(seamFrom, seamTo, 0.5);
    // 170° to -170° crosses the ±pi seam in +20°, so the midpoint is at 180°.
    expect(seamMid.position[0]).toBeCloseTo(0, 5);
    expect(seamMid.position[2]).toBeCloseTo(-10, 5);
  });

  it("eases in and out rather than starting at full speed", () => {
    const from = { position: [0, 0, 10] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: FRAME_FOV };
    const to = { position: [10, 0, 0] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: FRAME_FOV };
    const early = lerpFraming(from, to, 0.25);
    const late = lerpFraming(from, to, 0.75);
    // Cubic ease-in-out reaches only 6.25% of the arc at t=0.25.
    expect(Math.atan2(early.position[0], early.position[2])).toBeCloseTo(
      (Math.PI / 2) * 0.0625,
      5,
    );
    expect(Math.atan2(late.position[0], late.position[2])).toBeCloseTo(
      (Math.PI / 2) * (1 - 0.0625),
      5,
    );
  });
});

describe("build entry camera glide", () => {
  it("glides back to hero when entering build", () => {
    useTimber.getState().selectCameraPreset("roof");
    const tick = useTimber.getState().cameraPresetTick;
    useTimber.getState().setMode("build");
    expect(useTimber.getState().cameraPreset).toBe("hero");
    expect(useTimber.getState().cameraPresetTick).toBe(tick + 1);
  });

  it("does not re-trigger the glide on scrub or speed change", () => {
    useTimber.getState().setMode("build");
    const tick = useTimber.getState().cameraPresetTick;
    useTimber.getState().scrubBuild(0.5);
    useTimber.getState().setBuildSpeed(2);
    expect(useTimber.getState().cameraPreset).toBe("hero");
    expect(useTimber.getState().cameraPresetTick).toBe(tick);
  });

  it("glides back to hero on replayBuild", () => {
    useTimber.getState().setMode("build");
    useTimber.getState().selectCameraPreset("pillar");
    const tick = useTimber.getState().cameraPresetTick;
    useTimber.getState().replayBuild();
    expect(useTimber.getState().cameraPreset).toBe("hero");
    expect(useTimber.getState().cameraPresetTick).toBe(tick + 1);
  });
});

describe("stageCaption", () => {
  it("has a non-empty bilingual caption for every assembly stage", () => {
    for (const stage of STAGES) {
      const vi = stageCaption(stage.id, "vi");
      const en = stageCaption(stage.id, "en");
      expect(vi.length, `${stage.id} vi`).toBeGreaterThan(0);
      expect(en.length, `${stage.id} en`).toBeGreaterThan(0);
      expect(vi).toBe(vi.normalize("NFC"));
      expect(en).toBe(en.normalize("NFC"));
      expect(vi).not.toBe(en);
    }
  });

  it("uses the canonical wooden strut term in the struts caption", () => {
    expect(stageCaption("struts", "vi")).toContain("cánh gỗ đỡ");
    expect(stageCaption("struts", "vi")).not.toContain("kẻ");
  });

  it("renders the stage caption with aria-live in BuildControls", () => {
    useTimber.setState({ mode: "build", buildProgress: 0.35 });
    render(createElement(BuildControls));
    const captions = document.querySelectorAll('[aria-live="polite"]');
    expect(captions.length).toBe(1);
    expect(captions[0]?.textContent?.length).toBeGreaterThan(0);
  });
});
