import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import { ModeBar } from "@/ui/ModeBar";

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE });
});

afterEach(() => {
  cleanup();
});

describe("ModeBar", () => {
  it("shows only View | Build and switches between them", () => {
    render(<ModeBar />);
    expect(
      screen.getByRole("button", { name: "View" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.queryByRole("button", { name: "Explode" })).toBeNull();
    expect(screen.queryByRole("slider")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Build" }));
    expect(useTimber.getState().mode).toBe("build");
    expect(useTimber.getState().buildPlaying).toBe(true);
    expect(useTimber.getState().buildProgress).toBe(0);
    expect(
      screen.getByRole("slider", { name: "Build progress" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(useTimber.getState().mode).toBe("overview");
    expect(useTimber.getState().buildPlaying).toBe(false);
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("switches to the Vietnamese labels", () => {
    useTimber.setState({ lang: "vi" });
    render(<ModeBar />);
    expect(screen.getByRole("button", { name: "Xem" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dựng" })).toBeTruthy();
  });

  it("keeps the explode controls reachable when explode state is set directly", () => {
    useTimber.setState({ mode: "explode" });
    render(<ModeBar />);
    const slider = screen.getByRole("slider", {
      name: "Explode amount",
    }) as HTMLInputElement;
    expect(slider.value).toBe("0");
    fireEvent.change(slider, { target: { value: "75" } });
    expect(useTimber.getState().explodeT).toBeCloseTo(0.75, 10);
    expect(screen.getByText("75%")).toBeTruthy();
  });
});
