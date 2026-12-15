import { describe, expect, it } from "vitest";
import { DEFAULT_BUILD, useView } from "@/lib/store";

/**
 * The server and the first client render must agree, so the store starts from
 * the completed build and only applies the client-only state (sessionStorage /
 * reduced motion) once, right after mount.
 */
describe("build hydration", () => {
  it("hydrates once, keeps the census total, and never clobbers later progress", () => {
    // Server-safe default before hydration.
    expect(useView.getState().build).toEqual(DEFAULT_BUILD);

    // Latent edge: the census may already have measured the total.
    useView.getState().setBuildTotal(1640);
    window.sessionStorage.clear();
    useView.getState().hydrateBuild();

    expect(useView.getState().build).toMatchObject({
      progress: 0,
      playing: true,
      total: 1640,
    });
    expect(useView.getState().build.step).toBe(0);

    // A second hydrate must not clobber progress the user has already changed.
    useView.getState().setBuildProgress(0.5);
    useView.getState().hydrateBuild();
    expect(useView.getState().build.progress).toBe(0.5);
  });
});
