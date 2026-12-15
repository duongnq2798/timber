import { describe, expect, it } from "vitest";
import { DEFAULT_BUILD, useView } from "@/lib/store";

/**
 * The server and the first client render must agree, so the store starts from
 * the completed build and only applies the client-only state (sessionStorage /
 * reduced motion) once, right after mount.
 */
describe("build hydration", () => {
  it("starts complete, then hydrates to the client autoplay state exactly once", () => {
    // Server-safe default before hydration.
    expect(useView.getState().build).toEqual(DEFAULT_BUILD);

    window.sessionStorage.clear();
    useView.getState().hydrateBuild();
    expect(useView.getState().build).toMatchObject({
      progress: 0,
      playing: true,
    });

    // A second hydrate must not clobber progress the user has already changed.
    useView.getState().setBuildProgress(0.5);
    useView.getState().hydrateBuild();
    expect(useView.getState().build.progress).toBe(0.5);
  });
});
