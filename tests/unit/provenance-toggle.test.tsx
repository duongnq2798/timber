import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import { ProvenanceToggle } from "@/ui/ProvenanceToggle";

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE });
});

afterEach(() => {
  cleanup();
});

describe("ProvenanceToggle", () => {
  it("defaults to Material with no legend", () => {
    render(<ProvenanceToggle />);
    expect(
      screen.getByRole("button", { name: "Material" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen.getByRole("button", { name: "Provenance" }).getAttribute("aria-pressed"),
    ).toBe("false");
    expect(
      screen.queryByRole("list", { name: "Provenance legend" }),
    ).toBeNull();
  });

  it("shows the compact legend with 5/5/3 counts when provenance is on", () => {
    render(<ProvenanceToggle />);
    fireEvent.click(screen.getByRole("button", { name: "Provenance" }));
    expect(useTimber.getState().shading).toBe("provenance");
    const legend = screen.getByRole("list", {
      name: "Provenance legend",
    });
    expect(legend.textContent).toContain("Sourced · 5");
    expect(legend.textContent).toContain("Partial · 5");
    expect(legend.textContent).toContain("Estimated · 3");

    fireEvent.click(screen.getByRole("button", { name: "Material" }));
    expect(useTimber.getState().shading).toBe("material");
    expect(
      screen.queryByRole("list", { name: "Provenance legend" }),
    ).toBeNull();
  });

  it("translates the control and legend to Vietnamese", () => {
    useTimber.setState({ lang: "vi", shading: "provenance" });
    render(<ProvenanceToggle />);
    expect(screen.getByRole("button", { name: "Chất liệu" })).toBeTruthy();
    const legend = screen.getByRole("list", { name: "Chú giải nguồn dữ liệu" });
    expect(legend.textContent).toContain("Có nguồn · 5");
    expect(legend.textContent).toContain("Một phần · 5");
    expect(legend.textContent).toContain("Ước lượng · 3");
  });
});
