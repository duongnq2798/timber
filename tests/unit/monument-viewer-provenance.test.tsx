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

describe("MonumentViewer provenance toggle removal", () => {
  it("does not render the Material / Provenance toggle or legend in the viewer header", () => {
    render(<MonumentViewer monumentId="khue-van-cac" />);

    expect(screen.queryByRole("button", { name: "Material" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Provenance" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Provenance legend" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Epistemic provenance" })).toBeNull();
    expect(useTimber.getState().shading).toBe("material");
  });

  it("does not render the toggle or legend in Vietnamese either", () => {
    render(<MonumentViewer monumentId="khue-van-cac" />);
    fireEvent.click(screen.getByRole("button", { name: /Việt\s*\/\s*English/ }));

    expect(screen.queryByRole("button", { name: "Chất liệu" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Nguồn dữ liệu" })).toBeNull();
    expect(
      screen.queryByRole("list", { name: "Chú giải mức độ nhận thức" }),
    ).toBeNull();
  });
});

describe("MonumentViewer parts menu removal", () => {
  it("does not render the Parts trigger button or drawer in English", () => {
    render(<MonumentViewer monumentId="khue-van-cac" showBackToAtlas />);

    expect(screen.queryByRole("button", { name: "Parts" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Parts" })).toBeNull();
    expect(screen.getByRole("button", { name: "About" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Heritage Atlas/ })).toBeTruthy();
  });

  it("does not render the Bộ phận trigger button or drawer in Vietnamese", () => {
    render(<MonumentViewer monumentId="khue-van-cac" showBackToAtlas />);
    fireEvent.click(screen.getByRole("button", { name: /Việt\s*\/\s*English/ }));

    expect(screen.queryByRole("button", { name: "Bộ phận" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Bộ phận" })).toBeNull();
    expect(screen.getByRole("button", { name: "Thông tin" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Atlat Di sản/ })).toBeTruthy();
  });
});
