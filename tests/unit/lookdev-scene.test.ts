import { describe, expect, it, vi } from "vitest";

vi.mock("@react-three/fiber", () => {
  const state = { gl: { shadowMap: { needsUpdate: false } } };
  return {
    useThree: (selector?: (value: typeof state) => unknown) =>
      selector === undefined ? state : selector(state),
  };
});

const {
  LOOKDEV_CENTER,
  LOOKDEV_CHROME,
  LOOKDEV_COLUMN_SPACING,
  LOOKDEV_FLOOR_Y,
  LOOKDEV_NEUTRAL_GREY,
  LOOKDEV_ROW_GAP,
  LOOKDEV_SPHERE_RADIUS,
  LOOKDEV_SPHERE_SEGMENTS,
  LOOKDEV_SPHERES,
  LookdevScene,
} = await import("@/scene/LookdevScene");
const { SEMANTIC_MATERIAL_IDS } = await import("@/geometry/heritageMaterials");

describe("LookdevScene layout", () => {
  it("lays out nine calibration spheres in two rows", () => {
    expect(LOOKDEV_SPHERES).toHaveLength(9);
    const top = LOOKDEV_SPHERES.filter((sphere) => sphere.row === "top");
    const bottom = LOOKDEV_SPHERES.filter((sphere) => sphere.row === "bottom");
    expect(top).toHaveLength(5);
    expect(bottom).toHaveLength(4);
    expect(top.map((sphere) => sphere.id)).toEqual([
      "lim_wood",
      "lime_plaster",
      "terracotta_tile",
      "limestone",
      "brick_tread",
    ]);
    expect(bottom.map((sphere) => sphere.id)).toEqual([
      "glazed_green",
      "pond_water",
      "neutral_grey",
      "chrome",
    ]);
  });

  it("shows each of the seven calibration heritage slots exactly once", () => {
    const heritage = LOOKDEV_SPHERES.filter((sphere) => sphere.kind === "heritage");
    const labSlots = SEMANTIC_MATERIAL_IDS.filter((id) => id !== "lacquer_red");
    expect(heritage.map((sphere) => sphere.id).sort()).toEqual(
      [...labSlots].sort(),
    );
  });

  it("uses the shared sphere geometry dimensions", () => {
    expect(LOOKDEV_SPHERE_RADIUS).toBe(0.65);
    expect(LOOKDEV_SPHERE_SEGMENTS).toEqual([48, 32]);
  });

  it("rests both rows on the floor without overlap and centred on x = 0", () => {
    const bottomY = LOOKDEV_FLOOR_Y + LOOKDEV_SPHERE_RADIUS;
    for (const sphere of LOOKDEV_SPHERES) {
      const expectedY =
        sphere.row === "bottom" ? bottomY : bottomY + LOOKDEV_ROW_GAP;
      expect(sphere.position[1]).toBeCloseTo(expectedY, 6);
      expect(sphere.position[2]).toBe(0);
    }
    // Rows are centred: their x positions sum to zero.
    for (const row of ["top", "bottom"] as const) {
      const xs = LOOKDEV_SPHERES.filter((sphere) => sphere.row === row).map(
        (sphere) => sphere.position[0],
      );
      expect(xs.reduce((sum, x) => sum + x, 0)).toBeCloseTo(0, 6);
      for (let i = 1; i < xs.length; i += 1) {
        expect(xs[i] - xs[i - 1]).toBeCloseTo(LOOKDEV_COLUMN_SPACING, 6);
      }
    }
    for (let i = 0; i < LOOKDEV_SPHERES.length; i += 1) {
      for (let j = i + 1; j < LOOKDEV_SPHERES.length; j += 1) {
        const a = LOOKDEV_SPHERES[i].position;
        const b = LOOKDEV_SPHERES[j].position;
        const distance = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        expect(distance).toBeGreaterThanOrEqual(LOOKDEV_SPHERE_RADIUS * 2);
      }
    }
  });

  it("centres the lab between the two rows for camera framing", () => {
    const ys = LOOKDEV_SPHERES.map((sphere) => sphere.position[1]);
    const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
    expect(LOOKDEV_CENTER[0]).toBe(0);
    expect(LOOKDEV_CENTER[1]).toBeCloseTo(midY, 6);
    expect(LOOKDEV_CENTER[2]).toBe(0);
  });

  it("includes the 18% grey and chrome reference spheres", () => {
    const grey = LOOKDEV_SPHERES.find((sphere) => sphere.id === "neutral_grey");
    const chrome = LOOKDEV_SPHERES.find((sphere) => sphere.id === "chrome");
    expect(grey).toMatchObject({
      kind: "reference",
      color: "#777777",
      roughness: 0.9,
      metalness: 0,
    });
    expect(chrome).toMatchObject({
      kind: "reference",
      color: "#FFFFFF",
      roughness: 0.02,
      metalness: 1.0,
    });
    expect(LOOKDEV_NEUTRAL_GREY.color).toBe("#777777");
    expect(LOOKDEV_CHROME.metalness).toBe(1.0);
  });

  it("is an exported scene component", () => {
    expect(typeof LookdevScene).toBe("function");
  });
});
