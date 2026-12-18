import { describe, expect, it } from "vitest";
import { generateScripts, PART_NAMES } from "../src/generate";
import {
  WOOD_DARK,
  WOOD_LIGHT,
  WOOD_MID,
  assemblyDimensions,
  fmt,
  loadBuildingData,
  modelDimensions,
  param,
  type BuildingData,
} from "../src/load-data";
import { columnPlacements, innerColumnHalf } from "../src/parts/columns";
import { strutDirections } from "../src/parts/struts";
import { wallLayout } from "../src/parts/walls";

function withParams(
  data: BuildingData,
  overrides: Record<string, number>,
): BuildingData {
  const clone = structuredClone(data);
  for (const [key, value] of Object.entries(overrides)) {
    clone.params[key].value = value;
  }
  return clone;
}

const data = loadBuildingData();

describe("loadBuildingData", () => {
  it("loads the shared building data with the twelve sourced parameters", () => {
    expect(data.id).toBe("chua-mot-cot");
    expect(param(data, "pond.side")).toBe(16);
    expect(param(data, "pillar.diameter")).toBe(1.2);
    expect(param(data, "pillar.height")).toBe(4);
    expect(param(data, "pillar.blocks")).toBe(2);
    expect(param(data, "steps.count")).toBe(13);
    expect(param(data, "steps.width")).toBe(1.4);
    expect(data.params["pond.side"].status).toBe("sourced");
  });

  it("throws a clear error for a missing parameter", () => {
    expect(() => param(data, "does.not.exist")).toThrow(/Missing parameter/);
  });

  it("derives the stair run from the pond bank inner face to the floor edge", () => {
    const dims = modelDimensions(data);
    expect(dims.stairStartY).toBeCloseTo(-7.5, 6);
    expect(dims.stairEndY).toBeCloseTo(-1.5, 6);
    expect(dims.stepsGapWidth).toBeCloseTo(1.4 + 2 * 0.16, 6);
    expect(dims.floorTopY).toBeCloseTo(4.2, 6);
    expect(dims.stairRiser * dims.stepsCount).toBeCloseTo(4.2 - 1.0, 6);
    expect(dims.stairTread * dims.stepsCount).toBeCloseTo(6.0, 6);
  });
});

describe("generateScripts", () => {
  const scripts = generateScripts(data);

  it("generates all thirteen parts and a combined assembly scene", () => {
    expect(PART_NAMES).toHaveLength(13);
    for (const name of PART_NAMES) {
      expect(scripts[name].length, name).toBeGreaterThan(0);
      expect(scripts[name], name).toContain('units("m")');
      expect(scripts[name], name).toContain("| unwrap()");
      expect(scripts.assembly, name).toContain(scripts[name]);
      expect(scripts.assembly, name).toMatch(new RegExp(`^${name} = `, "m"));
    }
  });

  it("writes the sourced dimensions from the data into the scripts", () => {
    expect(scripts.pond).toContain("pond_side = 16");
    expect(scripts.pond).toContain("pond_bank = 1");
    expect(scripts.pond).toContain("pond_gap = 1.72");
    expect(scripts.pillar).toContain("pillar_dia = 1.2");
    expect(scripts.pillar).toContain("pillar_h = 4");
    expect(scripts.pillar).toContain("pillar_blocks = 2");
    expect(scripts.steps).toContain("steps_count = 13");
    expect(scripts.steps).toContain("steps_width = 1.4");
    expect(scripts.steps).toContain("steps_start_y = -7.5");
    expect(scripts.steps).toContain("steps_end_y = -1.5");
    expect(scripts.steps).toContain("steps_floor_top = 4.2");
  });

  it("follows the data when a sourced parameter changes", () => {
    const changed = withParams(data, {
      "pond.side": 20,
      "pillar.diameter": 1.6,
      "pillar.height": 4.6,
      "pillar.blocks": 3,
      "steps.count": 11,
      "steps.width": 1.9,
      "pavilion.side": 4,
    });
    const next = generateScripts(changed);
    expect(next.pond).toContain("pond_side = 20");
    expect(next.pond).toContain("pond_gap = 2.22");
    expect(next.pond).not.toContain("pond_side = 16");
    expect(next.pillar).toContain("pillar_dia = 1.6");
    expect(next.pillar).toContain("pillar_r = 0.8");
    expect(next.pillar).toContain("pillar_h = 4.6");
    expect(next.pillar.match(/cut\(pipe\(/g)).toHaveLength(2);
    expect(next.steps).toContain("steps_count = 11");
    expect(next.steps).toContain("steps_width = 1.9");
    expect(next.steps).toContain("steps_start_y = -9.5");
    expect(next.steps).toContain("steps_end_y = -2");
    expect(next.steps).toContain("steps_floor_top = 4.8");
    expect(next.steps).not.toContain("steps_count = 13");
  });

  it("places the pillar at the centre of the pond and keeps its plinth/capital from the data", () => {
    expect(scripts.pillar).toContain("pillar_plinth_h = 0.24");
    expect(scripts.pillar).toContain("pillar_plinth_proj = 0.05");
    expect(scripts.pillar).toContain("pillar_capital_h = 0.2");
    expect(scripts.pillar).toContain("pillar_capital_proj = 0.05");
    expect(scripts.pillar).toContain("z0=0");
    expect(scripts.pillar).toContain("z0=pillar_h - pillar_capital_h");
  });

  it("builds the stair as a solid mass from the pond floor with 13 risers", () => {
    expect(scripts.steps).toContain(
      "box(steps_width, steps_tread, steps_bank + (i + 1) * steps_riser, z0=0",
    );
    expect(scripts.steps).toContain("for i in range(steps_count)");
    expect(scripts.steps).toContain("_steps_wall_l");
    expect(scripts.steps).toContain("_steps_wall_r");
    expect(scripts.steps).toContain("_steps_posts");
    expect(scripts.steps).toContain("_steps_bud_foot_l");
    expect(scripts.steps).toContain("_steps_bud_head_r");
  });

  it("gives every part exactly one material from the three-tone wood palette", () => {
    const light = ["pond", "pillar", "steps"];
    const mid = ["gate", "struts", "floorFrame", "columns", "beams", "walls", "roofFrame"];
    const dark = ["roofTiles", "dauDao", "ridgeOrnament"];
    const expected: Record<string, typeof WOOD_LIGHT> = {};
    for (const name of light) expected[name] = WOOD_LIGHT;
    for (const name of mid) expected[name] = WOOD_MID;
    for (const name of dark) expected[name] = WOOD_DARK;
    for (const name of PART_NAMES) {
      expect(scripts[name].match(/\| mat\(/g), name).toHaveLength(1);
      const tone = expected[name];
      expect(scripts[name], name).toContain(`mat("${tone.material}", color=(${tone.color.join(", ")}), roughness=${tone.roughness})`);
    }
  });

  it("closes both gable ends with a recessed infill board and solid lá đề panel", () => {
    for (const tag of ["p", "n"]) {
      expect(scripts.roofFrame).toContain(`_frame_gable_board_${tag} = extrude2d(`);
      expect(scripts.roofFrame).toContain(`_frame_medallion_${tag} = extrude2d(`);
      expect(scripts.roofFrame).not.toContain(`_frame_king_${tag}`);
    }
    // The tie beams stop short of the gable base width inside the plaster rakes.
    const tieLengths = [...scripts.roofFrame.matchAll(
      /_frame_gable_tie_[pn] = box\([^,]+, ([0-9.]+),/g,
    )].map((match) => Number(match[1]));
    expect(tieLengths).toHaveLength(2);
    const gableBaseWidth = assemblyDimensions(data).roofGableBaseWidth;
    for (const length of tieLengths) {
      expect(length).toBeLessThan(gableBaseWidth - 0.06);
    }
  });

  it("derives the pavilion structure from the sourced parameters", () => {
    expect(scripts.gate).toContain("gate_leaf_w = 0.6804");
    expect(scripts.gate).toContain("revolve(");
    expect(scripts.struts.match(/_strut_\d+ = /g)).toHaveLength(8);
    expect(scripts.struts.match(/_tie_\d+ = /g)).toHaveLength(8);
    expect(scripts.struts).toContain("pipe(strut_collar_ro");
    expect(scripts.floorFrame).toContain("floor_side = 3");
    expect(scripts.floorFrame).toContain("floor_beam_h = 0.24");
    expect(scripts.floorFrame).toContain("floor_grid_off = 0.45");
    expect(scripts.columns).toContain("column_h = 2.2");
    expect(scripts.columns.match(/cyl\([^)]*segs=24, z0=0\)/g)).toHaveLength(8);
    expect(scripts.beams).toContain("beam_span = 2.4");
    expect(scripts.walls).toContain("walls_rail_h = 0.75");
    expect(scripts.roofFrame.match(/sheet\(/g)).toHaveLength(20);
    expect(scripts.roofFrame.match(/medallion/g)?.length).toBeGreaterThan(0);
    expect(scripts.roofTiles).toContain("_tiles_main_p");
    expect(scripts.roofTiles).toContain("_tiles_main_n");
    expect(scripts.roofTiles).toContain("_tiles_skirt_p");
    expect(scripts.roofTiles).toContain("_tiles_skirt_n");
    expect(scripts.roofTiles.match(/_tiles_hip_\d = sheet/g)).toHaveLength(4);
    expect(scripts.dauDao.match(/_daudao_block_\d = box/g)).toHaveLength(4);
    expect(scripts.dauDao.match(/_daudao_horn_\d = sweep/g)).toHaveLength(4);
    expect(scripts.ridgeOrnament).toContain("_orn_moon");
    expect(scripts.ridgeOrnament).toContain("_orn_dragon_p");
    expect(scripts.ridgeOrnament).toContain("_orn_dragon_n");
  });

  it("follows the data when the pavilion parameters change", () => {
    const changed = withParams(data, {
      "pavilion.side": 4,
      "pavilion.floorToEave": 2.6,
      "pavilion.columns": 8,
      "struts.count": 8,
      "roof.eaveSide": 5.2,
      "roof.height": 1.8,
      "gate.width": 1.6,
      "gate.height": 1.8,
    });
    const next = generateScripts(changed);
    expect(next.floorFrame).toContain("floor_side = 4");
    expect(next.columns).toContain("column_h = 2.6");
    expect(next.beams).toContain("beam_span = 3.4");
    expect(next.roofTiles).toContain("at=(2.56, 2.56,");
    expect(next.roofTiles).not.toBe(scripts.roofTiles);
    expect(next.gate).toContain("gate_leaf_h = 1.8");
    expect(next.gate).toContain("gate_leaf_w = 0.7776");
  });

  it("counts the strut directions and column placements from the data", () => {
    const dims = assemblyDimensions(data);
    const dirs = strutDirections(dims);
    expect(dirs).toHaveLength(8);
    expect(dirs.filter((dir) => dir.diagonal)).toHaveLength(4);
    const cols = columnPlacements(dims);
    expect(cols).toHaveLength(8);
    const main = cols.filter((col) => col.large);
    const corner = cols.filter((col) => !col.large);
    expect(main).toHaveLength(4);
    expect(main.every((col) => col.radius === 0.11)).toBe(true);
    expect(main.every((col) => Math.abs(col.x) === Math.abs(col.y))).toBe(true);
    expect(main.every((col) => Math.abs(col.x) < 1.2)).toBe(true);
    expect(corner).toHaveLength(4);
    expect(corner.every((col) => Math.abs(col.x) === 1.2 && Math.abs(col.y) === 1.2)).toBe(true);
  });

  it("keeps every column off the stair-wide entry axis", () => {
    const dims = assemblyDimensions(data);
    for (const col of columnPlacements(dims)) {
      expect(Math.abs(col.x) - col.radius, `${col.x},${col.y}`).toBeGreaterThan(dims.stepsWidth / 2);
    }
  });

  it("fails fast when the stair is too wide for the inner columns", () => {
    const dims = assemblyDimensions(data);
    expect(() => innerColumnHalf({ ...dims, stepsWidth: 2.4 })).toThrow(/no room for the inner columns/);
  });

  it("keeps the stair opening of the railing clear of the stair width", () => {
    const layout = wallLayout(data);
    const dims = assemblyDimensions(data);
    expect(layout.railingHalf).toBeCloseTo(1.42, 6);
    expect(layout.gapHalf * 2).toBeGreaterThanOrEqual(dims.stepsWidth);
    for (const [x, y] of layout.balusters) {
      if (y < 0 && Math.abs(y + layout.railingHalf) < 1e-6) {
        expect(Math.abs(x)).toBeGreaterThanOrEqual(layout.gapHalf);
      }
    }
  });
});

describe("fmt", () => {
  it("prints plain decimals without exponent notation", () => {
    expect(fmt(0.1 + 0.2)).toBe("0.3");
    expect(fmt(-0)).toBe("0");
    expect(fmt(0.46153846153846156)).toBe("0.461538");
  });
});
