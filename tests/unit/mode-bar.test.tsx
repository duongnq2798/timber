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
  it("reads Xem | Dựng chùa | Tách kết cấu and switches modes", () => {
    render(<ModeBar />);
    expect(
      screen.getByRole("button", { name: "Xem" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.queryByRole("slider")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Dựng chùa" }));
    expect(useTimber.getState().mode).toBe("build");
    expect(
      screen.getByRole("slider", { name: "Tiến trình dựng chùa" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Tách kết cấu" }));
    expect(useTimber.getState().mode).toBe("explode");
    expect(
      screen.getByRole("slider", { name: "Mức tách kết cấu" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Xem" }));
    expect(useTimber.getState().mode).toBe("overview");
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("binds the explode slider 0% -> 100% to explodeT", () => {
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
