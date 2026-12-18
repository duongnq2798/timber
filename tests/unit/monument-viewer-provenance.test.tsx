import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";

vi.mock("@/ui/WebGLNotice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ui/WebGLNotice")>();
  return { ...actual, hasWebGL: () => false };
});

import { MonumentViewer } from "@/ui/MonumentViewer";

beforeEach(() => {
  cleanup();
  useTimber.setState({ ...INITIAL_TIMBER_STATE });
});

afterEach(() => {
  cleanup();
});

describe("MonumentViewer provenance toggle", () => {
  it("mounts the Material / Provenance toggle in English with no legend until provenance is on", () => {
    render(<MonumentViewer monumentId="khue-van-cac" />);

    const material = screen.getByRole("button", { name: "Material" });
    const provenance = screen.getByRole("button", { name: "Provenance" });
    expect(material.getAttribute("aria-pressed")).toBe("true");
    expect(provenance.getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByRole("list", { name: "Provenance legend" })).toBeNull();

    fireEvent.click(provenance);
    expect(useTimber.getState().shading).toBe("provenance");
    const legend = screen.getByRole("list", { name: "Provenance legend" });
    expect(legend.textContent).toContain("Sourced · 2");
    const epistemic = screen.getByRole("list", { name: "Epistemic provenance" });
    expect(epistemic.textContent).toContain("Observed Geometry · 2");
    expect(epistemic.textContent).toContain("Architectural Inference · 1");
    expect(epistemic.textContent).toContain("AI-Synthesized Detail · 4");
  });

  it("switches the toggle and 3-tier legend to Vietnamese", () => {
    render(<MonumentViewer monumentId="khue-van-cac" />);
    fireEvent.click(screen.getByRole("button", { name: /Việt\s*\/\s*English/ }));
    expect(screen.getByRole("button", { name: "Chất liệu" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Nguồn dữ liệu" }));
    const legend = screen.getByRole("list", { name: "Chú giải mức độ nhận thức" });
    expect(legend.textContent).toContain("Hình học quan trắc · 2");
    expect(legend.textContent).toContain("Suy luận kiến trúc · 1");
    expect(legend.textContent).toContain("Chi tiết AI tổng hợp · 4");
  });
});
