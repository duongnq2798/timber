import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BUILD_STRINGS } from "@/lib/i18n/build";
import { DEFAULT_BUILD, useView } from "@/lib/store";
import { BuildControls } from "@/ui/BuildControls";

function mockReducedMotion(reduced: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: reduced,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

beforeEach(() => {
  useView.setState({
    lang: "vi",
    exploded: false,
    selectedPart: null,
    build: { ...DEFAULT_BUILD },
    buildSpeed: 1,
  });
  window.sessionStorage.clear();
  mockReducedMotion(false);
});

afterEach(() => {
  cleanup();
});

describe("BuildControls autoplay", () => {
  it("starts the build on the first visit of a session", () => {
    render(<BuildControls />);
    const { build } = useView.getState();
    expect(build.progress).toBe(0);
    expect(build.playing).toBe(true);
  });

  it("does not autoplay a second time in the same session", () => {
    window.sessionStorage.setItem("timber.build.autoplayed.v1", "1");
    render(<BuildControls />);
    const { build } = useView.getState();
    expect(build.progress).toBe(1);
    expect(build.playing).toBe(false);
  });

  it("skips the autoplay when the visitor prefers reduced motion", () => {
    mockReducedMotion(true);
    render(<BuildControls />);
    const { build } = useView.getState();
    expect(build.progress).toBe(1);
    expect(build.playing).toBe(false);
    // It still marks the session, so a later visit does not surprise them.
    expect(
      window.sessionStorage.getItem("timber.build.autoplayed.v1"),
    ).toBe("1");
  });
});

describe("BuildControls readouts", () => {
  beforeEach(() => {
    // A completed build, so autoplay stays out of the way.
    window.sessionStorage.setItem("timber.build.autoplayed.v1", "1");
    useView.getState().setBuildTotal(1000);
    useView.getState().setBuildProgress(0.7);
  });

  it("shows the stage name and the piece counter in Vietnamese", () => {
    render(<BuildControls />);
    expect(
      screen.getByRole("heading", { name: "Dựng chùa" }),
    ).toBeTruthy();
    expect(screen.getByText("Lợp ngói")).toBeTruthy();
    expect(screen.getByText("700 / 1 000 cấu kiện")).toBeTruthy();
  });

  it("shows the stage name and the piece counter in English", () => {
    useView.setState({ lang: "en" });
    render(<BuildControls />);
    expect(screen.getByText("Building the pagoda")).toBeTruthy();
    expect(screen.getByText("Laying tiles")).toBeTruthy();
    expect(screen.getByText("700 / 1,000 pieces")).toBeTruthy();
  });

  it("has a bilingual string for every control and stage", () => {
    for (const [key, value] of Object.entries(BUILD_STRINGS)) {
      expect(value.vi.length, `${key} vi`).toBeGreaterThan(0);
      expect(value.en.length, `${key} en`).toBeGreaterThan(0);
    }
  });
});

describe("BuildControls actions", () => {
  beforeEach(() => {
    window.sessionStorage.setItem("timber.build.autoplayed.v1", "1");
    useView.getState().setBuildTotal(1000);
    useView.getState().setBuildProgress(0.4);
  });

  it("plays and pauses from mid-build", () => {
    render(<BuildControls />);
    fireEvent.click(screen.getByRole("button", { name: "Chạy" }));
    expect(useView.getState().build.playing).toBe(true);
    expect(useView.getState().build.progress).toBeCloseTo(0.4, 10);
    expect(screen.getByRole("button", { name: "Dừng" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Dừng" }));
    expect(useView.getState().build.playing).toBe(false);
  });

  it("collapses to a small Dựng lại button once the build ends", () => {
    useView.getState().setBuildProgress(1);
    render(<BuildControls />);

    expect(
      screen.queryByRole("button", { name: "Chạy" }),
    ).toBeNull();
    expect(screen.queryByRole("slider")).toBeNull();
    const rebuild = screen.getByRole("button", { name: "Dựng lại" });

    fireEvent.click(rebuild);
    expect(useView.getState().build).toMatchObject({
      progress: 0,
      playing: true,
    });
  });

  it("resets to the empty stage", () => {
    render(<BuildControls />);
    fireEvent.click(screen.getByRole("button", { name: "Đặt lại" }));
    expect(useView.getState().build).toMatchObject({
      progress: 0,
      playing: false,
      step: 0,
    });
  });

  it("replays from the Dựng chùa button", () => {
    render(<BuildControls />);
    fireEvent.click(screen.getByRole("button", { name: "Dựng chùa" }));
    expect(useView.getState().build).toMatchObject({
      progress: 0,
      playing: true,
    });
  });

  it("scrubs to any step and pauses", () => {
    render(<BuildControls />);
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "412" } });
    const { build } = useView.getState();
    expect(build.progress).toBeCloseTo(0.412, 10);
    expect(build.step).toBe(412);
    expect(build.playing).toBe(false);
  });

  it("switches the playback speed", () => {
    render(<BuildControls />);
    fireEvent.click(screen.getByRole("button", { name: "Tốc độ 4×" }));
    expect(useView.getState().buildSpeed).toBe(4);
    expect(
      screen.getByRole("button", { name: "Tốc độ 4×" }).getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
  });
});
