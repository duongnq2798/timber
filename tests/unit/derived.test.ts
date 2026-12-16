import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { getBuilding, getSource, p } from "@/lib/data/load";
import { PARAM_KEYS, type Building, type ParamKey } from "@/lib/data/schema";
import { derived } from "@/geometry/derived";
import { floorFrameLayout, floorSpec } from "@/geometry/floor";
import { pillarSpec } from "@/geometry/pillar";
import { strutsSpec } from "@/geometry/struts";
import { pavilionSpec, railingHalf } from "@/geometry/pavilion";
import {
  DAU_DAO_TIP_RADIUS,
  dauDaoSpec,
  gableLayouts,
  ridgeOrnamentSpec,
  roofFaces,
  roofSpec,
} from "@/geometry/roofCurve";
import { stepsLayout } from "@/geometry/steps";
import { pondLayout, pondSpec } from "@/geometry/pond";
import {
  POND_BANK_THICKNESS,
  POND_RAILING_HEIGHT,
  STEP_WALL_THICKNESS,
} from "@/geometry/dimensions";
import { frameFor, heroPoints, shotFraming } from "@/scene/camera";

const building = getBuilding();
const d = derived(building);

function withParam(b: Building, key: ParamKey, value: number): Building {
  return {
    ...b,
    params: {
      ...b.params,
      [key]: { ...b.params[key], value },
    },
  };
}

function cameraFor(
  framing: ReturnType<typeof frameFor>,
  aspect: number,
): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(framing.fov, aspect, 0.1, 5000);
  camera.position.set(...framing.position);
  camera.lookAt(new THREE.Vector3(...framing.target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

describe("datum chain (vertical)", () => {
  it("1. pillarBaseY === waterY === 0", () => {
    expect(d.waterY).toBe(0);
    expect(d.pillarBaseY).toBe(d.waterY);
    expect(d.pillarBaseY).toBe(0);
  });

  it("2. pillarBaseY + pillar.height === pillarTopY", () => {
    expect(d.pillarBaseY + p(building, "pillar.height")).toBeCloseTo(d.pillarTopY, 9);
    expect(d.pillarTopY).toBeCloseTo(4.0, 9);
  });

  it("3. floorUndersideY === pillarTopY", () => {
    expect(d.floorUndersideY).toBeCloseTo(d.pillarTopY, 9);
    expect(d.floorUndersideY).toBeCloseTo(4.0, 9);
    expect(pillarSpec(building).topY).toBeCloseTo(d.floorUndersideY, 9);
  });

  it("4. frame beams straddle the pillar head", () => {
    expect(d.floorFrameBeamBottomY).toBeLessThan(d.pillarTopY);
    expect(d.pillarTopY).toBeLessThanOrEqual(d.floorFrameBeamTopY);
    expect(d.floorFrameBeamBottomY).toBeCloseTo(3.76, 6);
    expect(d.floorFrameBeamTopY).toBeCloseTo(4.0, 6);
    const floor = floorSpec(building);
    expect(floor.beamBottomY).toBeCloseTo(d.floorFrameBeamBottomY, 9);
    expect(floor.beamTopY).toBeCloseTo(d.floorFrameBeamTopY, 9);
    expect(floor.side).toBeCloseTo(d.floorSide, 9);
  });

  it("5. floorTopY and deck thickness close the datum", () => {
    expect(d.floorTopY).toBeCloseTo(
      d.pillarTopY + p(building, "floor.zoneHeight"),
      9,
    );
    expect(d.floorTopY - d.floorUndersideY).toBeCloseTo(
      p(building, "floor.deckThickness"),
      9,
    );
    expect(d.floorTopY).toBeCloseTo(4.2, 9);
  });

  it("6. pavilion columns stand on the floor top", () => {
    expect(pavilionSpec(building).baseY).toBeCloseTo(d.floorTopY, 6);
    expect(pavilionSpec(building).baseY).toBeCloseTo(4.2, 6);
  });

  it("7. pavilion eave sits floorToEave above the floor top", () => {
    expect(pavilionSpec(building).eaveY).toBeCloseTo(
      d.floorTopY + p(building, "pavilion.floorToEave"),
      6,
    );
    expect(pavilionSpec(building).eaveY).toBeCloseTo(6.4, 6);
  });

  it("8. roof eave and ridge follow the pavilion and roof height", () => {
    const roof = roofSpec(building);
    expect(roof.eaveY).toBeCloseTo(pavilionSpec(building).eaveY, 9);
    expect(roof.ridgeY).toBeCloseTo(roof.eaveY + p(building, "roof.height"), 9);
    expect(roof.eaveY).toBeCloseTo(6.4, 9);
    expect(roof.ridgeY).toBeCloseTo(7.9, 9);
    expect(roof.gableBaseY).toBeCloseTo(
      roof.eaveY + p(building, "roof.height") * (1 - roof.ridgeHalf / roof.eaveHalf),
      9,
    );
    expect(roof.gableBaseWidth).toBeCloseTo(p(building, "roof.ridgeLength"), 9);
  });

  it("9. ornament top equals ridge + ornamentHeight and the mesh tops out there", () => {
    const roof = roofSpec(building);
    const ornament = ridgeOrnamentSpec(roof);
    expect(d.ornamentTopY).toBeCloseTo(
      roof.ridgeY + p(building, "ridge.ornamentHeight"),
      9,
    );
    expect(ornament.moonTopY).toBeCloseTo(d.ornamentTopY, 6);
    expect(d.ornamentTopY).toBeCloseTo(8.5, 9);
  });

  it("10. struts run from the shaft up to the floor-frame underside", () => {
    const struts = strutsSpec(building);
    expect(struts.rootY).toBeLessThan(d.pillarTopY);
    expect(struts.rootY).toBeGreaterThan(d.pillarBaseY);
    expect(struts.rootY).toBeCloseTo(3.2, 9);
    expect(struts.tipY).toBeCloseTo(d.floorUndersideY, 9);
    for (const tip of struts.tips) {
      expect(tip[1]).toBeCloseTo(d.floorUndersideY, 9);
    }
  });

  it("11. strut roots lie on the pillar surface at diameter / 2", () => {
    const struts = strutsSpec(building);
    const radius = p(building, "pillar.diameter") / 2;
    expect(struts.rootRadius).toBeCloseTo(radius, 12);
    expect(pillarSpec(building).radius).toBeCloseTo(radius, 12);
    for (const root of struts.roots) {
      expect(Math.hypot(root[0], root[2])).toBeCloseTo(radius, 9);
    }
  });
});

describe("footprints and widths", () => {
  it("12. column grid is the pavilion plan inset by twice columnInset", () => {
    expect(d.columnGrid).toBeCloseTo(
      p(building, "pavilion.side") - 2 * p(building, "pavilion.columnInset"),
      9,
    );
    expect(d.columnGrid).toBeCloseTo(2.4, 9);
    expect(d.columnGrid).toBeGreaterThan(p(building, "pillar.diameter"));
    const columns = pavilionSpec(building).columns;
    const corners = columns.filter((c) => c.kind === "large");
    expect(corners.every((c) => Math.abs(c.pos[0]) === d.columnHalf)).toBe(true);
    expect(d.columnHalf).toBeCloseTo(1.2, 9);
  });

  it("13. pillar <= floor, and column grid < floor < eave", () => {
    const eaveSide = p(building, "roof.eaveSide");
    expect(p(building, "pillar.diameter")).toBeLessThanOrEqual(d.floorSide);
    expect(d.floorSide).toBeGreaterThan(d.columnGrid);
    expect(d.columnGrid).toBeLessThan(d.floorSide);
    expect(d.floorSide).toBeLessThan(eaveSide);
    expect(d.floorSide).toBeCloseTo(3.0, 9);
  });

  it("14. the eave overhangs the floor on every side", () => {
    expect(p(building, "roof.eaveSide")).toBeGreaterThan(d.floorSide);
  });

  it("15. the eave overhangs the pavilion body", () => {
    expect(p(building, "roof.eaveSide")).toBeGreaterThan(p(building, "pavilion.side"));
  });

  it("16. floorSide / columnGrid is in the photo-supported range", () => {
    const ratio = d.floorSide / d.columnGrid;
    expect(ratio).toBeGreaterThanOrEqual(1.05);
    expect(ratio).toBeLessThanOrEqual(1.3);
    expect(ratio).toBeCloseTo(1.25, 6);
  });

  it("17. eave tip span / floorSide is in the photo-supported range", () => {
    const tips = dauDaoSpec(roofSpec(building)).map((piece) => piece.tip[0]);
    const eaveTipSpan =
      Math.max(...tips) - Math.min(...tips) + 2 * DAU_DAO_TIP_RADIUS;
    const ratio = eaveTipSpan / d.floorSide;
    expect(ratio).toBeGreaterThanOrEqual(1.45);
    expect(ratio).toBeLessThanOrEqual(1.8);
  });

  it("18. pillar diameter / floor side is in the photo-supported range", () => {
    const ratio = p(building, "pillar.diameter") / d.floorSide;
    expect(ratio).toBeGreaterThanOrEqual(0.33);
    expect(ratio).toBeLessThanOrEqual(0.45);
    expect(ratio).toBeCloseTo(0.4, 6);
  });

  it("19. pond is wider than the eave tips and leaves a positive stair run", () => {
    const tips = dauDaoSpec(roofSpec(building)).map((piece) => piece.tip[0]);
    const eaveTipSpan =
      Math.max(...tips) - Math.min(...tips) + 2 * DAU_DAO_TIP_RADIUS;
    expect(p(building, "pond.side")).toBeGreaterThan(eaveTipSpan);
    expect(d.pondInnerHalf).toBeCloseTo(
      p(building, "pond.side") / 2 - POND_BANK_THICKNESS,
      9,
    );
    expect(d.pondInnerHalf).toBeGreaterThan(d.floorSide / 2);
  });
});

describe("stairs, floor and pond coupling", () => {
  const layout = stepsLayout(building);

  it("20. stair endZ meets the floor edge", () => {
    expect(layout.endZ).toBeCloseTo(-d.floorSide / 2, 9);
    expect(layout.endZ).toBeCloseTo(-1.5, 9);
  });

  it("21. stair startZ meets the pond bank inner face", () => {
    const bankInnerHalf = p(building, "pond.side") / 2 - POND_BANK_THICKNESS;
    expect(layout.startZ).toBeCloseTo(-bankInnerHalf, 9);
    expect(layout.startZ).toBeCloseTo(-7.5, 9);
  });

  it("22. the top step lands at the floor top", () => {
    const last = layout.steps[layout.steps.length - 1];
    expect(last.treadY).toBeCloseTo(d.floorTopY, 9);
    expect(last.treadY).toBeCloseTo(4.2, 9);
  });

  it("23. the first step sits on the bank with riser = (floorTop - bank) / count", () => {
    const first = layout.steps[0];
    expect(first.treadY).toBeCloseTo(p(building, "pond.bankHeight") + d.riser, 9);
    expect(d.riser).toBeCloseTo(
      (d.floorTopY - p(building, "pond.bankHeight")) / p(building, "steps.count"),
      9,
    );
  });

  it("24. stair dimensions are cited and in the typical range", () => {
    expect(p(building, "steps.count")).toBe(13);
    expect(p(building, "steps.width")).toBe(1.4);
    expect(d.tread).toBeCloseTo(
      (d.pondInnerHalf - d.floorSide / 2) / p(building, "steps.count"),
      9,
    );
    expect(d.riser).toBeGreaterThanOrEqual(0.18);
    expect(d.riser).toBeLessThanOrEqual(0.26);
    expect(d.riser).toBeCloseTo(0.24615, 5);
    expect(d.tread).toBeGreaterThanOrEqual(0.25);
    expect(d.tread).toBeLessThanOrEqual(0.5);
    expect(d.tread).toBeCloseTo(0.46154, 5);
  });

  it("25. stair side walls rise above the landing and match the pond railing gap", () => {
    expect(layout.sideWallTopY(layout.endZ)).toBeGreaterThan(d.floorTopY);
    const gap = p(building, "steps.width") + 2 * STEP_WALL_THICKNESS;
    const pond = pondLayout(building);
    const backRails = pond.rails.filter((rail) => rail.position[2] < 0);
    expect(backRails).toHaveLength(2);
    for (const rail of backRails) {
      const inner = Math.abs(rail.position[0]) - rail.size[0] / 2;
      expect(inner).toBeCloseTo(gap / 2, 6);
    }
  });

  it("26. pond bank sits above the water and railing tops out above the bank", () => {
    expect(p(building, "pond.bankHeight")).toBeGreaterThan(d.waterY);
    expect(d.railingTop).toBeCloseTo(
      pondSpec(building).bankHeight + POND_RAILING_HEIGHT,
      9,
    );
  });
});

describe("provenance and data contracts", () => {
  it("27. every sourced parameter resolves and keeps its high-confidence value", () => {
    const expected: Partial<Record<ParamKey, number>> = {
      "pillar.diameter": 1.2,
      "pillar.height": 4.0,
      "pillar.blocks": 2,
      "pavilion.side": 3.0,
      "pavilion.floorToEave": 2.2,
      "pavilion.columns": 8,
      "struts.count": 8,
      "roof.slopes": 4,
      "roof.cornerCount": 4,
      "steps.count": 13,
      "steps.width": 1.4,
      "pond.side": 16,
    };
    for (const key of PARAM_KEYS) {
      const param = building.params[key];
      if (param.status !== "sourced") {
        continue;
      }
      expect(param.value, key).toBe(expected[key]);
      expect(param.sourceIds.length, key).toBeGreaterThan(0);
      for (const id of param.sourceIds) {
        expect(() => getSource(id), id).not.toThrow();
      }
    }
    // Single-source notes are recorded in the data.
    expect(building.params["pond.side"].note?.en).toMatch(/single source/i);
    expect(building.params["pavilion.floorToEave"].note?.en).toMatch(/single source/i);
  });

  it("28. every estimated parameter carries a bilingual note with method and uncertainty", () => {
    for (const key of PARAM_KEYS) {
      const param = building.params[key];
      if (param.status === "estimated") {
        expect(param.note?.vi.trim().length, key).toBeGreaterThan(0);
        expect(param.note?.en.trim().length, key).toBeGreaterThan(0);
        expect(param.note?.en, key).toMatch(/uncertainty/i);
        expect(param.note?.en, key).toMatch(
          /(estimate|derived|structural reading|measured|measurement|proportion|read from)/i,
        );
      } else if (param.note !== undefined) {
        expect(param.note.vi.trim().length, key).toBeGreaterThan(0);
        expect(param.note.en.trim().length, key).toBeGreaterThan(0);
      }
    }
  });

  it("28b. every ParamKey drives geometry or is a display-only cross-check that matches it", () => {
    // Structural counts shown in the inspector but not used to size anything:
    // each must still equal the geometry actually built.
    const displayOnly: Partial<Record<ParamKey, number>> = {
      "roof.slopes": roofFaces(roofSpec(building)).length,
      "roof.cornerCount": dauDaoSpec(roofSpec(building)).length,
    };
    expect(displayOnly["roof.slopes"]).toBe(4);
    expect(displayOnly["roof.cornerCount"]).toBe(4);

    // Read every geometry source and collect the parameter keys read via p().
    const geometryDir = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      "src",
      "geometry",
    );
    const consumed = new Set<string>();
    for (const file of readdirSync(geometryDir)) {
      if (!file.endsWith(".ts") && !file.endsWith(".tsx")) {
        continue;
      }
      const text = readFileSync(path.join(geometryDir, file), "utf8");
      for (const match of text.matchAll(/\bp\(\s*[A-Za-z_$][\w$]*\s*,\s*"([^"]+)"\s*\)/g)) {
        consumed.add(match[1]);
      }
    }

    const unread: ParamKey[] = [];
    for (const key of PARAM_KEYS) {
      if (consumed.has(key)) {
        continue;
      }
      if (key in displayOnly) {
        expect(p(building, key), key).toBe(displayOnly[key]);
        continue;
      }
      unread.push(key);
    }
    expect(unread).toEqual([]);

    // The gable parameters drive the built gables and agree with each other.
    const spec = roofSpec(building);
    const gables = gableLayouts(spec);
    expect(gables).toHaveLength(Math.round(p(building, "roof.gableCount")));
    for (const gable of gables) {
      expect(gable.baseWidth).toBeCloseTo(p(building, "roof.gableBaseWidth"), 12);
      expect(gable.baseHalfWidth * 2).toBeCloseTo(
        p(building, "roof.gableBaseWidth"),
        12,
      );
      expect(gable.baseWidth).toBeCloseTo(p(building, "roof.ridgeLength"), 12);
    }
    const oneGable = gableLayouts(
      roofSpec(withParam(building, "roof.gableCount", 1)),
    );
    expect(oneGable).toHaveLength(1);
  });

  it("29. floor side is derived from pavilion.side and propagates to floor, stairs, railing and camera bounds", () => {
    expect(d.floorSide).toBeCloseTo(p(building, "pavilion.side"), 9);
    const wider = withParam(building, "pavilion.side", 3.3);
    const dw = derived(wider);
    expect(dw.floorSide).toBeCloseTo(3.3, 9);
    expect(floorSpec(wider).side).toBeCloseTo(3.3, 9);
    expect(floorFrameLayout(wider).spec.side).toBeCloseTo(3.3, 9);
    expect(stepsLayout(wider).endZ).toBeCloseTo(-3.3 / 2, 9);
    expect(railingHalf(wider)).toBeCloseTo(3.3 / 2 - 0.08, 9);
    expect(Math.abs(pavilionSpec(wider).columns[0].pos[0])).toBeCloseTo(
      (3.3 - 2 * p(building, "pavilion.columnInset")) / 2,
      6,
    );
    // Strut tips follow the outer frame, which follows floor.side.
    const tips = strutsSpec(wider).tips;
    const edge = 3.3 / 2 - floorSpec(wider).postSize / 2;
    expect(Math.max(...tips.map(([x]) => Math.abs(x)))).toBeCloseTo(edge, 6);
    // Camera bounds follow the floor footprint through heroPoints().
    const points = heroPoints(wider);
    const stairsTop = points.find(
      (point) => Math.abs(point.z + dw.floorSide / 2) < 1e-9,
    );
    expect(stairsTop).toBeDefined();
  });
});

describe("camera and capture contract", () => {
  it("30. the 1280x800 hero shows the pagoda >= 50% tall and the pillar >= 50 px wide without cropping", () => {
    const width = 1280;
    const height = 800;
    const insets = { topInsetPx: 130, bottomInsetPx: 54, viewportHeightPx: height };
    const framing = shotFraming("hero", width / height, insets);
    const camera = cameraFor(framing, width / height);

    const base = new THREE.Vector3(0, d.pillarBaseY, 0).project(camera);
    const top = new THREE.Vector3(0, d.ornamentTopY, 0).project(camera);
    const pagodaPx = (Math.abs(top.y - base.y) / 2) * height;
    expect(pagodaPx).toBeGreaterThanOrEqual(0.5 * height);

    // Pillar silhouette width perpendicular to the three-quarter view direction
    // (the camera sits in the -x, -z quadrant, looking along (+1, +1)).
    const perpendicular = new THREE.Vector2(1, -1).normalize();
    const y = 2.0;
    const left = new THREE.Vector3(
      d.pillarRadius * perpendicular.x,
      y,
      d.pillarRadius * perpendicular.y,
    ).project(camera);
    const right = new THREE.Vector3(
      -d.pillarRadius * perpendicular.x,
      y,
      -d.pillarRadius * perpendicular.y,
    ).project(camera);
    const pillarPx = Math.hypot(
      ((left.x - right.x) / 2) * width,
      ((left.y - right.y) / 2) * height,
    );
    expect(pillarPx).toBeGreaterThanOrEqual(50);

    // The ornament top and the stair foot stay inside the clear band.
    const bandTop = 1 - (2 * insets.topInsetPx) / height;
    const bandBottom = -1 + (2 * insets.bottomInsetPx) / height;
    const ornamentNdc = new THREE.Vector3(0, d.ornamentTopY, 0).project(camera);
    expect(ornamentNdc.y).toBeLessThanOrEqual(bandTop + 1e-3);
    expect(ornamentNdc.y).toBeGreaterThanOrEqual(bandBottom);
    for (const point of heroPoints()) {
      const ndc = point.clone().project(camera);
      expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1);
      expect(ndc.y).toBeLessThanOrEqual(1);
      expect(ndc.y).toBeGreaterThanOrEqual(-1);
    }
  });
});
