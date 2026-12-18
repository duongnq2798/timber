import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import { STRINGS } from "@/lib/i18n/strings";

vi.mock("@/ui/WebGLNotice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ui/WebGLNotice")>();
  return { ...actual, hasWebGL: () => false };
});

import { MonumentViewer } from "@/ui/MonumentViewer";

beforeEach(() => {
  cleanup();
  useTimber.setState({ ...INITIAL_TIMBER_STATE });
});

describe("viewer without WebGL", () => {
  it("shows the Option C frame, the notice and no canvas", async () => {
    const { container } = render(<MonumentViewer />);

    expect(screen.getByRole("heading", { name: "CHÙA MỘT CỘT" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Bộ phận" })).toBeTruthy();
    expect(
      await screen.findByText(STRINGS["webgl.unavailable"].vi),
    ).toBeTruthy();
    expect(container.querySelector("canvas")).toBeNull();
  });

  it("opens no panel by default", () => {
    render(<MonumentViewer />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Bộ phận" }).getAttribute("aria-expanded"),
    ).toBe("false");
  });
});
