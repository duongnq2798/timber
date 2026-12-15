import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BUILD_STRINGS } from "@/lib/i18n/build";
import { DEFAULT_BUILD, useView } from "@/lib/store";
import { BuildControls } from "@/ui/BuildControls";

beforeEach(() => {
  useView.setState({
    lang: "vi",
    exploded: false,
    selectedPart: null,
    build: { ...DEFAULT_BUILD },
    buildSpeed: 1,
  });
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("BuildControls census gate", () => {
  it("records the autoplay session flag only once a build starts", () => {
    useView.getState().setBuildTotal(1000);
    render(<BuildControls />);

    // Mounting must not mark the session, or the first visit would never
    // autoplay (Home's hydrate reads the flag after child effects run).
    expect(window.sessionStorage.getItem("timber.build.autoplayed.v1")).toBeNull();

    act(() => {
      useView.getState().startBuild();
    });
    expect(
      window.sessionStorage.getItem("timber.build.autoplayed.v1"),
    ).toBe("1");
  });

  it("waits for the scene census before rendering", () => {
    const { container } = render(<BuildControls />);
    expect(container.querySelector("section")).toBeNull();
    expect(screen.queryByRole("slider")).toBeNull();
  });
});

describe("BuildControls readouts", () => {
  beforeEach(() => {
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

  it("replays in one click from the collapsed Dựng chùa button", () => {
    useView.getState().setBuildProgress(1);
    render(<BuildControls />);

    expect(screen.queryByRole("slider")).toBeNull();
    const collapsed = screen.getByRole("button", { name: "Dựng chùa" });
    expect(collapsed.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(collapsed);
    // One click: the build restarts and the full panel is there.
    expect(useView.getState().build.progress).toBe(0);
    expect(useView.getState().build.playing).toBe(true);
    expect(screen.getByRole("slider")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dừng" })).toBeTruthy();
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
