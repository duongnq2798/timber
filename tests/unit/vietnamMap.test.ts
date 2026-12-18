import { describe, expect, it } from "vitest";
import {
  ATLAS_ENTRIES,
  VIETNAM_MAP_HEIGHT,
  VIETNAM_MAP_WIDTH,
} from "@/lib/atlas";
import {
  COASTAL_ISLANDS,
  COASTAL_ISLETS,
  GRATICULE_LINES,
  HOANG_SA,
  MAINLAND_PATH,
  MAINLAND_VERTEX_COUNT,
  TRUONG_SA,
  projectVietnamLonLat,
} from "@/lib/vietnamGeo";

function parsePathVertices(d: string): [number, number][] {
  const matches = d.match(/[ML]\s*(-?[\d.]+)\s+(-?[\d.]+)/g) ?? [];
  return matches.map((command) => {
    const [x, y] = command.replace(/[ML]\s*/, "").split(/\s+/).map(Number);
    return [x, y] as [number, number];
  });
}

function bounds(points: readonly { x: number; y: number }[]) {
  return {
    minX: Math.min(...points.map((p) => p.x)),
    maxX: Math.max(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxY: Math.max(...points.map((p) => p.y)),
  };
}

describe("Vietnam map geometry (authoritative LCC projection)", () => {
  const mainland = parsePathVertices(MAINLAND_PATH);
  const mainlandPoints = mainland.map(([x, y]) => ({ x, y }));
  const mainlandBox = bounds(mainlandPoints);

  it("mainland contour is a detailed real coastline, not a freehand blob", () => {
    expect(MAINLAND_PATH.startsWith("M ")).toBe(true);
    expect(MAINLAND_PATH.endsWith("Z")).toBe(true);
    expect(mainland.length).toBe(MAINLAND_VERTEX_COUNT);
    expect(mainland.length).toBeGreaterThanOrEqual(180);
    expect(mainland.length).toBeGreaterThanOrEqual(240);
    expect(mainland.length).toBeLessThanOrEqual(320);
    // No cubic Bezier curves from the old freehand path.
    expect(MAINLAND_PATH).not.toMatch(/[CQST]/);
  });

  it("mainland fits the 520 x 680 viewBox with the true tall S-shape", () => {
    expect(mainlandBox.minX).toBeGreaterThanOrEqual(8);
    expect(mainlandBox.maxX).toBeLessThanOrEqual(VIETNAM_MAP_WIDTH - 8);
    expect(mainlandBox.minY).toBeGreaterThanOrEqual(8);
    expect(mainlandBox.maxY).toBeLessThanOrEqual(VIETNAM_MAP_HEIGHT - 8);
    const width = mainlandBox.maxX - mainlandBox.minX;
    const height = mainlandBox.maxY - mainlandBox.minY;
    expect(height / width).toBeGreaterThan(1.8);
    expect(height / width).toBeLessThan(2.6);
    // Uniform projection: mainland spans most of the map height.
    expect(height).toBeGreaterThan(VIETNAM_MAP_HEIGHT * 0.65);
  });

  it("projects real WGS-84 coordinates into the expected geographic quadrants", () => {
    const hanoi = projectVietnamLonLat(105.8336, 21.0359);
    const hue = projectVietnamLonLat(107.579, 16.4674);
    const hoiAn = projectVietnamLonLat(108.326, 15.8772);
    const hcm = projectVietnamLonLat(106.6462, 10.781);
    const phuQuoc = projectVietnamLonLat(103.97, 10.23);
    const conDao = projectVietnamLonLat(106.61, 8.7);
    const hoangSa = projectVietnamLonLat(111.8, 16.5);
    const truongSa = projectVietnamLonLat(114, 10);

    // North to south ordering.
    expect(hanoi.y).toBeLessThan(hue.y);
    expect(hue.y).toBeLessThan(hoiAn.y);
    expect(hoiAn.y).toBeLessThan(hcm.y);
    expect(hcm.y).toBeLessThan(conDao.y);
    // Hà Nội is inland north, Huế / Hội An on the central coast east of it.
    expect(hue.x).toBeGreaterThan(hanoi.x);
    expect(hoiAn.x).toBeGreaterThan(hue.x);
    // Phú Quốc sits in the Gulf of Thailand, west of the mainland.
    expect(phuQuoc.x).toBeLessThan(hcm.x);
    expect(phuQuoc.x).toBeLessThan(mainlandBox.maxX);
    // Côn Đảo lies south-east of the Mekong delta.
    expect(conDao.x).toBeGreaterThan(phuQuoc.x);
    // Hoàng Sa is east of the mainland and north of Trường Sa.
    expect(hoangSa.x).toBeGreaterThan(mainlandBox.maxX);
    expect(hoangSa.y).toBeLessThan(truongSa.y);
    expect(truongSa.x).toBeGreaterThan(hoangSa.x);
    // Everything stays inside the viewBox.
    for (const point of [hanoi, hue, hoiAn, hcm, phuQuoc, conDao, hoangSa, truongSa]) {
      expect(point.x).toBeGreaterThan(0);
      expect(point.x).toBeLessThan(VIETNAM_MAP_WIDTH);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(VIETNAM_MAP_HEIGHT);
    }
  });

  it("includes the major coastal islands as simplified real shapes", () => {
    const byName = new Map(COASTAL_ISLANDS.map((island) => [island.name, island]));
    for (const name of ["phu-quoc", "con-dao", "cat-ba", "van-don", "co-to", "phu-quy"]) {
      const island = byName.get(name);
      expect(island, `missing island ${name}`).toBeDefined();
      const vertices = parsePathVertices(island!.d);
      expect(vertices.length).toBeGreaterThanOrEqual(8);
      expect(vertices.length).toBeLessThanOrEqual(24);
      expect(island!.d).not.toMatch(/[CQST]/);
      for (const [x, y] of vertices) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(VIETNAM_MAP_WIDTH);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(VIETNAM_MAP_HEIGHT);
      }
    }
    const phuQuocBox = bounds(
      parsePathVertices(byName.get("phu-quoc")!.d).map(([x, y]) => ({ x, y })),
    );
    const phuQuocAnchor = projectVietnamLonLat(103.97, 10.23);
    expect(phuQuocAnchor.x).toBeGreaterThan(phuQuocBox.minX - 6);
    expect(phuQuocAnchor.x).toBeLessThan(phuQuocBox.maxX + 6);
    expect(phuQuocAnchor.y).toBeGreaterThan(phuQuocBox.minY - 6);
    expect(phuQuocAnchor.y).toBeLessThan(phuQuocBox.maxY + 6);

    const conDaoBox = bounds(
      parsePathVertices(byName.get("con-dao")!.d).map(([x, y]) => ({ x, y })),
    );
    const conDaoAnchor = projectVietnamLonLat(106.61, 8.7);
    expect(conDaoAnchor.x).toBeGreaterThan(conDaoBox.minX - 6);
    expect(conDaoAnchor.x).toBeLessThan(conDaoBox.maxX + 6);
    expect(conDaoAnchor.y).toBeGreaterThan(conDaoBox.minY - 6);
    expect(conDaoAnchor.y).toBeLessThan(conDaoBox.maxY + 6);

    // Bạch Long Vĩ and Lý Sơn islets.
    expect(COASTAL_ISLETS).toHaveLength(2);
    const bachLongVi = projectVietnamLonLat(107.73, 20.13);
    const lySon = projectVietnamLonLat(109.12, 15.38);
    expect(
      COASTAL_ISLETS.some(
        (islet) => Math.hypot(islet.x - bachLongVi.x, islet.y - bachLongVi.y) < 0.2,
      ),
    ).toBe(true);
    expect(
      COASTAL_ISLETS.some(
        (islet) => Math.hypot(islet.x - lySon.x, islet.y - lySon.y) < 0.2,
      ),
    ).toBe(true);
  });

  it("places Hoàng Sa and Trường Sa at their true projected coordinates", () => {
    expect(HOANG_SA.length).toBeGreaterThanOrEqual(8);
    expect(TRUONG_SA.length).toBeGreaterThanOrEqual(12);

    const hoangSaBox = bounds([
      projectVietnamLonLat(111.19, 15.77),
      projectVietnamLonLat(112.74, 17.12),
      projectVietnamLonLat(111.19, 17.12),
      projectVietnamLonLat(112.74, 15.77),
    ]);
    for (const dot of HOANG_SA) {
      expect(dot.x).toBeGreaterThanOrEqual(hoangSaBox.minX - 1);
      expect(dot.x).toBeLessThanOrEqual(hoangSaBox.maxX + 1);
      expect(dot.y).toBeGreaterThanOrEqual(hoangSaBox.minY - 1);
      expect(dot.y).toBeLessThanOrEqual(hoangSaBox.maxY + 1);
      expect(dot.r).toBeGreaterThanOrEqual(1.2);
      expect(dot.r).toBeLessThanOrEqual(2.2);
      expect(dot.x).toBeGreaterThan(mainlandBox.maxX);
    }

    const truongSaBox = bounds([
      projectVietnamLonLat(109.11, 6.95),
      projectVietnamLonLat(116.95, 12.05),
      projectVietnamLonLat(109.11, 12.05),
      projectVietnamLonLat(116.95, 6.95),
    ]);
    for (const dot of TRUONG_SA) {
      expect(dot.x).toBeGreaterThanOrEqual(truongSaBox.minX - 1);
      expect(dot.x).toBeLessThanOrEqual(truongSaBox.maxX + 1);
      expect(dot.y).toBeGreaterThanOrEqual(truongSaBox.minY - 1);
      expect(dot.y).toBeLessThanOrEqual(truongSaBox.maxY + 1);
      expect(dot.r).toBeGreaterThanOrEqual(1.2);
      expect(dot.r).toBeLessThanOrEqual(2.2);
      expect(dot.x).toBeLessThan(VIETNAM_MAP_WIDTH);
      expect(dot.y).toBeLessThan(VIETNAM_MAP_HEIGHT);
    }
    // Trường Sa spans its full real geographic extent, not a tiny cluster.
    const truongSaDots = bounds(TRUONG_SA);
    expect(truongSaDots.maxX - truongSaDots.minX).toBeGreaterThan(
      (truongSaBox.maxX - truongSaBox.minX) * 0.85,
    );
    expect(truongSaDots.maxY - truongSaDots.minY).toBeGreaterThan(
      (truongSaBox.maxY - truongSaBox.minY) * 0.85,
    );
    // No two Trường Sa dots collide.
    for (let i = 0; i < TRUONG_SA.length; i += 1) {
      for (let j = i + 1; j < TRUONG_SA.length; j += 1) {
        const distance = Math.hypot(
          TRUONG_SA[i].x - TRUONG_SA[j].x,
          TRUONG_SA[i].y - TRUONG_SA[j].y,
        );
        expect(distance).toBeGreaterThanOrEqual(6);
      }
    }
  });

  it("draws the graticule for 10/15/20°N and 105/110/115°E", () => {
    expect(GRATICULE_LINES).toHaveLength(6);
    for (const line of GRATICULE_LINES) {
      expect(line.startsWith("M ")).toBe(true);
      expect(line).toContain(" L ");
    }
  });
});

describe("atlas monument pins", () => {
  it("uses the verified WGS-84 coordinates for all six monuments", () => {
    expect(
      Object.fromEntries(ATLAS_ENTRIES.map((entry) => [entry.id, entry.geo])),
    ).toEqual({
      "chua-mot-cot": { lat: 21.0359, lon: 105.8336 },
      "khue-van-cac": { lat: 21.0285, lon: 105.8355 },
      "thap-rua": { lat: 21.0288, lon: 105.8523 },
      "ngo-mon": { lat: 16.4674, lon: 107.579 },
      "chua-cau": { lat: 15.8772, lon: 108.326 },
      "chua-giac-lam": { lat: 10.781, lon: 106.6462 },
    });
  });

  it("keeps every pin within 14 px of its true projected coordinate", () => {
    for (const entry of ATLAS_ENTRIES) {
      const projected = projectVietnamLonLat(entry.geo.lon, entry.geo.lat);
      const offset = Math.hypot(entry.mapX - projected.x, entry.mapY - projected.y);
      expect(offset, entry.id).toBeLessThanOrEqual(14);
      expect(entry.mapX).toBeGreaterThan(0);
      expect(entry.mapX).toBeLessThan(VIETNAM_MAP_WIDTH);
      expect(entry.mapY).toBeGreaterThan(0);
      expect(entry.mapY).toBeLessThan(VIETNAM_MAP_HEIGHT);
    }
  });

  it("separates every pair of pins by at least 10 px", () => {
    for (let i = 0; i < ATLAS_ENTRIES.length; i += 1) {
      for (let j = i + 1; j < ATLAS_ENTRIES.length; j += 1) {
        const a = ATLAS_ENTRIES[i];
        const b = ATLAS_ENTRIES[j];
        const distance = Math.hypot(a.mapX - b.mapX, a.mapY - b.mapY);
        expect(distance, `${a.id} vs ${b.id}`).toBeGreaterThanOrEqual(10);
      }
    }
  });

  it("keeps the three Hà Nội pins tightly clustered around Hà Nội", () => {
    const hanoi = projectVietnamLonLat(105.835, 21.031);
    const hanoiPins = ATLAS_ENTRIES.filter((entry) => entry.region === "bac");
    expect(hanoiPins).toHaveLength(3);
    for (const entry of hanoiPins) {
      const offset = Math.hypot(entry.mapX - hanoi.x, entry.mapY - hanoi.y);
      expect(offset, entry.id).toBeLessThanOrEqual(11);
    }
  });
});
