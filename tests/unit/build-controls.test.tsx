import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BUILD_STRINGS, formatSpeed } from "@/lib/i18n/build";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import { BuildControls } from "@/ui/BuildControls";

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE, mode: "build" });
});

afterEach(() => {
  cleanup();
});

describe("BuildControls", () => {
  it("shows one dynamic button: Replay when finished, Play when paused, Pause when playing", () => {
    useTimber.setState({ buildProgress: 1, buildPlaying: false });
    const { rerender } = render(<BuildControls />);
    expect(screen.getByRole("button", { name: "Dựng lại" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Chạy" })).toBeNull();

    act(() => {
      useTimber.setState({ buildProgress: 0.4, buildPlaying: false });
    });
    rerender(<BuildControls />);
    expect(screen.getByRole("button", { name: "Chạy" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Dựng lại" })).toBeNull();

    act(() => {
      useTimber.setState({ buildPlaying: true });
    });
    rerender(<BuildControls />);
    expect(screen.getByRole("button", { name: "Tạm dừng" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Chạy" })).toBeNull();
  });

  it("plays, pauses and replays with the single button", () => {
    useTimber.getState().setBuildTotal(1000);
    useTimber.getState().setBuildProgress(0.4);
    render(<BuildControls />);

    fireEvent.click(screen.getByRole("button", { name: "Chạy" }));
    expect(useTimber.getState().buildPlaying).toBe(true);
    expect(useTimber.getState().buildProgress).toBeCloseTo(0.4, 10);
    fireEvent.click(screen.getByRole("button", { name: "Tạm dừng" }));
    expect(useTimber.getState().buildPlaying).toBe(false);

    act(() => {
      useTimber.setState({ buildProgress: 1, buildPlaying: false });
    });
    fireEvent.click(screen.getByRole("button", { name: "Dựng lại" }));
    expect(useTimber.getState().buildProgress).toBe(0);
    expect(useTimber.getState().buildPlaying).toBe(true);
  });

  it("shows the stage name and the piece counter in both languages", () => {
    useTimber.getState().setBuildTotal(1000);
    useTimber.getState().setBuildProgress(0.7);
    const { rerender } = render(<BuildControls />);
    expect(screen.getByText("Lợp ngói · 700 / 1 000 cấu kiện")).toBeTruthy();

    act(() => {
      useTimber.getState().setLang("en");
    });
    rerender(<BuildControls />);
    expect(screen.getByText("Laying tiles · 700 / 1,000 pieces")).toBeTruthy();
  });

  it("has a bilingual string for every control and stage", () => {
    for (const [key, value] of Object.entries(BUILD_STRINGS)) {
      expect(value.vi.length, `${key} vi`).toBeGreaterThan(0);
      expect(value.en.length, `${key} en`).toBeGreaterThan(0);
    }
  });

  it("scrubs and pauses, keeping the slider where it was dropped", () => {
    useTimber.getState().setBuildTotal(1000);
    useTimber.getState().setBuildProgress(0.4);
    render(<BuildControls />);

    const slider = screen.getByRole("slider", {
      name: "Tiến trình dựng",
    }) as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "0.412" } });
    const state = useTimber.getState();
    expect(state.buildProgress).toBeCloseTo(0.412, 10);
    expect(state.buildStep).toBe(412);
    expect(state.buildPlaying).toBe(false);
    expect(slider.value).toBe("0.412");
  });

  it("offers the four speeds 0.5x, 1x, 2x and 4x", () => {
    render(<BuildControls />);
    for (const speed of [0.5, 1, 2, 4]) {
      const label = formatSpeed(speed, "vi");
      expect(screen.getByRole("button", { name: `Tốc độ ${label}` })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("button", { name: "Tốc độ 4×" }));
    expect(useTimber.getState().buildSpeed).toBe(4);
    expect(
      screen.getByRole("button", { name: "Tốc độ 4×" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });
});
