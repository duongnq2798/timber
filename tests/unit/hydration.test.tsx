import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { DEFAULT_BUILD, resetBuildHydrationForTests, useView } from "@/lib/store";
import { ExplodeToggle } from "@/ui/ExplodeToggle";

// Treat WebGL as available so Home mounts BuildControls, and stub the scene so
// the Canvas (which needs a real GPU) is not rendered.
vi.mock("@/ui/WebGLNotice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ui/WebGLNotice")>();
  return { ...actual, hasWebGL: () => true };
});
vi.mock("@/scene/Scene", () => ({ Scene: () => null }));

import Home from "@/app/page";

beforeEach(() => {
  cleanup();
  window.sessionStorage.clear();
  window.localStorage.clear();
  resetBuildHydrationForTests();
  useView.setState({
    lang: "vi",
    eraId: "today",
    exploded: false,
    selectedPart: null,
    build: { ...DEFAULT_BUILD },
  });
});

describe("first-visit hydration", () => {
  it("autoplays the build on a fresh session with Home + BuildControls", async () => {
    render(<Home />);

    await waitFor(() => {
      const build = useView.getState().build;
      expect(build.playing).toBe(true);
      expect(build.progress).toBeLessThan(1);
    });
  });

  it("renders the same ExplodeToggle on the server and the first client render", () => {
    // The server-safe default: not building, so the toggle is enabled.
    expect(useView.getState().build).toEqual(DEFAULT_BUILD);

    const server = renderToString(<ExplodeToggle />);
    const { container } = render(<ExplodeToggle />);

    expect(container.innerHTML).toBe(server);
    // Enabled and without the "building" tooltip on both renders.
    expect(container.innerHTML).toContain('aria-disabled="false"');
    expect(container.innerHTML).not.toContain("Đang dựng chùa");
    expect(container.innerHTML).not.toMatch(/\sdisabled(=|>|\s)/);
  });
});
