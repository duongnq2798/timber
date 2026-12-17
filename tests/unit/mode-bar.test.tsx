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
  it("shows only Xem | Dựng and switches between them", () => {
    render(<ModeBar />);
    expect(
      screen.getByRole("button", { name: "Xem" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.queryByRole("button", { name: "Tách kết cấu" })).toBeNull();
    expect(screen.queryByRole("slider")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Dựng" }));
    expect(useTimber.getState().mode).toBe("build");
    expect(useTimber.getState().buildPlaying).toBe(true);
    expect(useTimber.getState().buildProgress).toBe(0);
    expect(
      screen.getByRole("slider", { name: "Tiến trình dựng" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Xem" }));
    expect(useTimber.getState().mode).toBe("overview");
    expect(useTimber.getState().buildPlaying).toBe(false);
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("keeps the explode controls reachable when explode state is set directly", () => {
    useTimber.setState({ mode: "explode" });
    render(<ModeBar />);
    const slider = screen.getByRole("slider", {
      name: "Mức tách kết cấu",
    }) as HTMLInputElement;
    expect(slider.value).toBe("0");
    fireEvent.change(slider, { target: { value: "75" } });
    expect(useTimber.getState().explodeT).toBeCloseTo(0.75, 10);
    expect(screen.getByText("75%")).toBeTruthy();
  });
});
