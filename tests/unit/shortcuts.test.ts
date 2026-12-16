import { beforeEach, describe, expect, it } from "vitest";
import { onCameraReset } from "@/scene/camera";
import { handleKey, shortcutForKey } from "@/lib/shortcuts";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE });
});

describe("shortcut mapping", () => {
  it("maps H, Esc, Space and R", () => {
    expect(shortcutForKey("h")).toBe("toggle-ui");
    expect(shortcutForKey("H")).toBe("toggle-ui");
    expect(shortcutForKey("Escape")).toBe("escape");
    expect(shortcutForKey(" ")).toBe("toggle-build");
    expect(shortcutForKey("r")).toBe("reset-camera");
    expect(shortcutForKey("R")).toBe("reset-camera");
    expect(shortcutForKey("q")).toBeNull();
  });
});

describe("shortcut actions", () => {
  it("H hides and shows all UI", () => {
    expect(handleKey("h")).toBe(true);
    expect(useTimber.getState().uiHidden).toBe(true);
    expect(handleKey("H")).toBe(true);
    expect(useTimber.getState().uiHidden).toBe(false);
  });

  it("Esc closes the inspector or drawer and deselects", () => {
    useTimber.setState({
      selectedPartId: "pillar",
      partsDrawerOpen: true,
      infoOpen: true,
    });
    expect(handleKey("Escape")).toBe(true);
    const state = useTimber.getState();
    expect(state.selectedPartId).toBeNull();
    expect(state.partsDrawerOpen).toBe(false);
    expect(state.infoOpen).toBe(false);
  });

  it("Space toggles play/pause only in build mode", () => {
    useTimber.setState({ mode: "overview", buildProgress: 0.5 });
    expect(handleKey(" ")).toBe(false);
    expect(useTimber.getState().buildPlaying).toBe(false);

    useTimber.setState({ mode: "build", buildProgress: 0.5 });
    expect(handleKey(" ")).toBe(true);
    expect(useTimber.getState().buildPlaying).toBe(true);
    expect(handleKey(" ")).toBe(true);
    expect(useTimber.getState().buildPlaying).toBe(false);
  });

  it("R resets the camera", () => {
    let resets = 0;
    const unsubscribe = onCameraReset(() => {
      resets += 1;
    });
    expect(handleKey("r")).toBe(true);
    expect(resets).toBe(1);
    unsubscribe();
  });
});

describe("typing and modifiers", () => {
  it("never fires while typing in an input", () => {
    expect(handleKey("h", { typing: true })).toBe(false);
    expect(handleKey(" ", { typing: true })).toBe(false);
    expect(handleKey("Escape", { typing: true })).toBe(false);
    expect(useTimber.getState().uiHidden).toBe(false);
  });

  it("ignores shortcuts with modifier keys held", () => {
    expect(handleKey("h", { metaKey: true })).toBe(false);
    expect(handleKey("r", { ctrlKey: true })).toBe(false);
    expect(handleKey(" ", { altKey: true })).toBe(false);
  });
});
