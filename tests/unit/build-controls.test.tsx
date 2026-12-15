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
  beforeEach(() => {
    useView.getState().setBuildTotal(1000);
  });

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

  it("waits for the scene census before rendering or autoplaying", () => {
    useView.getState().setBuildTotal(0);
    const { container } = render(<BuildControls />);
    expect(container.querySelector("section")).toBeNull();
    expect(useView.getState().build.progress).toBe(1);
    expect(useView.getState().build.playing).toBe(false);
    expect(
      window.sessionStorage.getItem("timber.build.autoplayed.v1"),
    ).toBeNull();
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

  it("derives the stage and scrubber from progress, not the piece count", () => {
    // A scrub can land on a stage whose piece density is nothing like its
    // share of the time; the readout must follow time.
    useView.getState().setBuildProgress(0.7, 100);
    render(<BuildControls />);

    expect(screen.getByText("Lợp ngói")).toBeTruthy();
    expect(screen.getByText("100 / 1 000 cấu kiện")).toBeTruthy();
    expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("700");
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

  it("collapses to a small Dựng chùa button that expands the full panel", () => {
    useView.getState().setBuildProgress(1);
    render(<BuildControls />);

    expect(screen.queryByRole("button", { name: "Chạy" })).toBeNull();
    expect(screen.queryByRole("slider")).toBeNull();
    const expand = screen.getByRole("button", { name: "Dựng chùa" });
    expect(expand.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(expand);
    expect(screen.getByRole("slider")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Chạy" })).toBeTruthy();
    // Expanding alone must not start anything.
    expect(useView.getState().build.progress).toBe(1);
    expect(useView.getState().build.playing).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Chạy" }));
    expect(useView.getState().build.progress).toBe(0);
    expect(useView.getState().build.playing).toBe(true);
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

  it("scrubs to any step and pauses, keeping the thumb where it was dropped", () => {
    render(<BuildControls />);
    const slider = screen.getByRole("slider") as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "412" } });
    const { build } = useView.getState();
    expect(build.progress).toBeCloseTo(0.412, 10);
    expect(build.step).toBe(412);
    expect(build.playing).toBe(false);
    // The thumb is positioned from progress, so it stays at 412 even if the
    // driver later rewrites the piece count.
    expect(slider.value).toBe("412");

    fireEvent.click(screen.getByRole("button", { name: "Chạy" }));
    expect(useView.getState().build.playing).toBe(true);
    expect(useView.getState().build.progress).toBeCloseTo(0.412, 10);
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
