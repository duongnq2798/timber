import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { useView } from "@/lib/store";
import { STRINGS } from "@/lib/i18n/strings";

vi.mock("@/ui/WebGLNotice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ui/WebGLNotice")>();
  return { ...actual, hasWebGL: () => false };
});

import Home from "@/app/page";

beforeEach(() => {
  useView.setState({ lang: "vi" });
});

describe("page without WebGL", () => {
  it("shows the wordmark, the Vietnamese notice and no canvas", async () => {
    const { container } = render(<Home />);

    expect(screen.getByText("Timber")).toBeTruthy();
    expect(screen.getByText("Mộc Bản")).toBeTruthy();
    expect(
      await screen.findByText(STRINGS["webgl.unavailable"].vi),
    ).toBeTruthy();
    expect(container.querySelector("canvas")).toBeNull();
  });
});
