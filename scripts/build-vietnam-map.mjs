#!/usr/bin/env node
/**
 * Build script for the authoritative Vietnam map geometry (`src/lib/vietnamGeo.ts`).
 *
 * Sources (real GIS data, fetched at build time only — zero runtime network calls):
 *   1. Natural Earth 1:10m admin-0 countries (VNM): mainland ring + major coastal islands.
 *   2. Free-GIS-Data Vietnam pre-2025 provinces: Hoàng Sa (12) and Trường Sa (67) polygons.
 *
 * Pipeline: WGS-84 lon/lat → VN-2000 whole-country Lambert Conformal Conic
 * (phi1 = 11°N, phi2 = 21°N, lon0 = 108.5°E, phi0 = 15.5°N) → uniform fit into the
 * 520 × 680 viewBox → Visvalingam–Whyatt simplification → static TypeScript module.
 */

import { writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const NATURAL_EARTH_URL =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson";
const VIETNAM_GIS_URL =
  "https://raw.githubusercontent.com/nguyenduy1133/Free-GIS-Data/master/Vietnam%20Administrative%20Divisions%20(Pre-2025)%20-%20%C4%90%C6%A1n%20v%E1%BB%8B%20h%C3%A0nh%20ch%C3%ADnh%20Vi%E1%BB%87t%20Nam%20(Tr%C6%B0%E1%BB%9Bc%202025)/Provinces_included_Paracel_SpratlyIslands_combine.geojson";

export const MAP_WIDTH = 520;
export const MAP_HEIGHT = 680;
const MARGIN = 20;

const DEG = Math.PI / 180;
const PHI1 = 11 * DEG;
const PHI2 = 21 * DEG;
const LON0 = 108.5 * DEG;
const PHI0 = 15.5 * DEG;

const LCC_N =
  Math.log(Math.cos(PHI1) / Math.cos(PHI2)) /
  Math.log(
    Math.tan(Math.PI / 4 + PHI2 / 2) / Math.tan(Math.PI / 4 + PHI1 / 2),
  );
const LCC_F =
  (Math.cos(PHI1) * Math.tan(Math.PI / 4 + PHI1 / 2) ** LCC_N) / LCC_N;
const LCC_RHO0 = LCC_F / Math.tan(Math.PI / 4 + PHI0 / 2) ** LCC_N;

/** Raw LCC projection in unit-sphere coordinates (x east, y north). */
function lccRaw(lon, lat) {
  const rho = LCC_F / Math.tan(Math.PI / 4 + (lat * DEG) / 2) ** LCC_N;
  const theta = LCC_N * (lon * DEG - LON0);
  return { x: rho * Math.sin(theta), y: LCC_RHO0 - rho * Math.cos(theta) };
}

const MAINLAND_TARGET_VERTICES = 280;
const TRUONG_SA_SELECTED = 24;

/** Island targets located by approximate WGS-84 centroid, matched against NE polygons. */
const ISLAND_TARGETS = [
  { name: "phu-quoc", lon: 103.97, lat: 10.23, maxVertices: 20 },
  { name: "con-dao", lon: 106.61, lat: 8.7, maxVertices: 16 },
  { name: "cat-ba", lon: 107.05, lat: 20.78, maxVertices: 20 },
  { name: "van-don", lon: 107.48, lat: 21.1, maxVertices: 16 },
  { name: "co-to", lon: 107.84, lat: 21.01, maxVertices: 12 },
  { name: "phu-quy", lon: 108.95, lat: 10.53, maxVertices: 12 },
];

/** Verified WGS-84 coordinates of small islands missing from Natural Earth 1:10m. */
const ISLETS = [
  { name: "bach-long-vi", lon: 107.73, lat: 20.13 },
  { name: "ly-son", lon: 109.12, lat: 15.38 },
];

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Fetch failed (${response.status}) for ${url}`);
  }
  return response.json();
}

function ringSignedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

function ringCentroid(ring) {
  let cx = 0;
  let cy = 0;
  for (const [x, y] of ring) {
    cx += x;
    cy += y;
  }
  return [cx / ring.length, cy / ring.length];
}

function openRing(ring) {
  const first = ring[0];
  const last = ring[ring.length - 1];
  const closed = first[0] === last[0] && first[1] === last[1];
  return closed ? ring.slice(0, -1) : [...ring];
}

class MinHeap {
  constructor() {
    this.items = [];
  }

  push(area, index) {
    this.items.push({ area, index });
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent].area <= this.items[i].area) break;
      [this.items[parent], this.items[i]] = [this.items[i], this.items[parent]];
      i = parent;
    }
  }

  pop() {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = left + 1;
        let smallest = i;
        if (left < this.items.length && this.items[left].area < this.items[smallest].area) {
          smallest = left;
        }
        if (right < this.items.length && this.items[right].area < this.items[smallest].area) {
          smallest = right;
        }
        if (smallest === i) break;
        [this.items[smallest], this.items[i]] = [this.items[i], this.items[smallest]];
        i = smallest;
      }
    }
    return top;
  }

  get size() {
    return this.items.length;
  }
}

function triangleArea(a, b, c) {
  return Math.abs((a[0] - c[0]) * (b[1] - a[1]) - (a[0] - b[0]) * (c[1] - a[1])) / 2;
}

/** Visvalingam–Whyatt simplification of an open ring of [x, y] points. */
export function simplifyRing(points, targetCount) {
  const n = points.length;
  if (n <= targetCount) return points.map((p) => [p[0], p[1]]);
  const prev = new Int32Array(n);
  const next = new Int32Array(n);
  const area = new Float64Array(n);
  const removed = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    prev[i] = (i - 1 + n) % n;
    next[i] = (i + 1) % n;
  }
  const heap = new MinHeap();
  for (let i = 0; i < n; i += 1) {
    area[i] = triangleArea(points[prev[i]], points[i], points[next[i]]);
    heap.push(area[i], i);
  }
  let remaining = n;
  while (remaining > targetCount && heap.size > 0) {
    const { area: poppedArea, index } = heap.pop();
    if (removed[index] || poppedArea !== area[index]) continue;
    removed[index] = 1;
    remaining -= 1;
    const p = prev[index];
    const q = next[index];
    next[p] = q;
    prev[q] = p;
    if (remaining <= targetCount) break;
    const neighbors = [p, q];
    for (const neighbor of neighbors) {
      if (removed[neighbor]) continue;
      const nextArea = Math.max(
        triangleArea(points[prev[neighbor]], points[neighbor], points[next[neighbor]]),
        area[index],
      );
      area[neighbor] = nextArea;
      heap.push(nextArea, neighbor);
    }
  }
  const kept = [];
  for (let i = 0; i < n; i += 1) {
    if (!removed[i]) kept.push([points[i][0], points[i][1]]);
  }
  return kept;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function toPathD(ring) {
  return (
    ring
      .map(([x, y], i) => `${i === 0 ? "M" : "L"} ${round1(x)} ${round1(y)}`)
      .join(" ") + " Z"
  );
}

function polygonSizePx(ring) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return Math.sqrt((maxX - minX) * (maxY - minY));
}

/** Greedy farthest-point sampling seeded with the four geographic extremes. */
function selectWellSpaced(points, count) {
  if (points.length <= count) return points;
  const chosen = new Set();
  let west = 0;
  let east = 0;
  let north = 0;
  let south = 0;
  points.forEach((p, i) => {
    if (p.lon < points[west].lon) west = i;
    if (p.lon > points[east].lon) east = i;
    if (p.lat > points[north].lat) north = i;
    if (p.lat < points[south].lat) south = i;
  });
  for (const seed of [west, east, north, south]) chosen.add(seed);
  while (chosen.size < count) {
    let bestIndex = -1;
    let bestDistance = -1;
    for (let i = 0; i < points.length; i += 1) {
      if (chosen.has(i)) continue;
      let nearest = Infinity;
      for (const j of chosen) {
        const d = (points[i].x - points[j].x) ** 2 + (points[i].y - points[j].y) ** 2;
        nearest = Math.min(nearest, d);
      }
      if (nearest > bestDistance) {
        bestDistance = nearest;
        bestIndex = i;
      }
    }
    if (bestIndex < 0) break;
    chosen.add(bestIndex);
  }
  return [...chosen].sort((a, b) => a - b).map((i) => points[i]);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

async function main() {
  const [naturalEarth, vietnamGis] = await Promise.all([
    fetchJson(NATURAL_EARTH_URL),
    fetchJson(VIETNAM_GIS_URL),
  ]);

  const vietnam = naturalEarth.features.find(
    (feature) => feature.properties.ISO_A3 === "VNM",
  );
  if (!vietnam) throw new Error("Natural Earth VNM feature not found");
  const mainlandRing = openRing(vietnam.geometry.coordinates[0][0]);

  const hoangSaFeature = vietnamGis.features.find(
    (feature) => feature.properties.Note === "Hoang Sa (Da Nang city)",
  );
  const truongSaFeature = vietnamGis.features.find(
    (feature) => feature.properties.Note === "Truong Sa (Khanh Hoa)",
  );
  if (!hoangSaFeature || !truongSaFeature) {
    throw new Error("Hoàng Sa / Trường Sa features not found in Vietnam GIS data");
  }

  const nePolygons = vietnam.geometry.coordinates.map((polygon) => ({
    ring: openRing(polygon[0]),
    centroid: ringCentroid(polygon[0]),
    area: Math.abs(ringSignedArea(polygon[0])),
  }));
  const islandRings = ISLAND_TARGETS.map((target) => {
    let best = null;
    let bestDist = Infinity;
    for (const polygon of nePolygons) {
      const dist = (polygon.centroid[0] - target.lon) ** 2 + (polygon.centroid[1] - target.lat) ** 2;
      if (dist < bestDist) {
        bestDist = dist;
        best = polygon;
      }
    }
    if (!best || bestDist > 0.5) {
      throw new Error(`Island ${target.name} not matched in Natural Earth data`);
    }
    return { name: target.name, ring: best.ring, maxVertices: target.maxVertices };
  });

  const hoangSaRings = hoangSaFeature.geometry.coordinates.map((p) => openRing(p[0]));
  const truongSaRings = truongSaFeature.geometry.coordinates.map((p) => openRing(p[0]));

  // Uniform LCC fit: collect every projected vertex, then scale X and Y equally.
  const rawPoints = [
    ...mainlandRing,
    ...islandRings.flatMap((island) => island.ring),
    ...ISLETS.map((islet) => [islet.lon, islet.lat]),
    ...hoangSaRings.flat(),
    ...truongSaRings.flat(),
  ].map(([lon, lat]) => lccRaw(lon, lat));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of rawPoints) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const scale = Math.min(
    (MAP_WIDTH - 2 * MARGIN) / spanX,
    (MAP_HEIGHT - 2 * MARGIN) / spanY,
  );
  const offsetX = (MAP_WIDTH - spanX * scale) / 2 - minX * scale;
  const offsetY = (MAP_HEIGHT - spanY * scale) / 2 + maxY * scale;

  const project = (lon, lat) => {
    const raw = lccRaw(lon, lat);
    return { x: offsetX + raw.x * scale, y: offsetY - raw.y * scale };
  };

  const mainlandProjected = mainlandRing.map(([lon, lat]) => {
    const p = project(lon, lat);
    return [p.x, p.y];
  });
  const mainlandSimplified = simplifyRing(mainlandProjected, MAINLAND_TARGET_VERTICES);

  const islands = islandRings.map((island) => {
    const projected = island.ring.map(([lon, lat]) => {
      const p = project(lon, lat);
      return [p.x, p.y];
    });
    const simplified = simplifyRing(
      projected,
      Math.min(projected.length, island.maxVertices),
    );
    return { name: island.name, ring: simplified };
  });

  const hoangSa = hoangSaRings.map((ring) => {
    const projected = ring.map(([lon, lat]) => {
      const p = project(lon, lat);
      return [p.x, p.y];
    });
    const [cx, cy] = ringCentroid(projected);
    return {
      x: round1(cx),
      y: round1(cy),
      r: round1(clamp(polygonSizePx(projected) * 0.45, 1.3, 2.0)),
    };
  });

  const truongSaCandidates = truongSaRings.map((ring) => {
    const projected = ring.map(([lon, lat]) => {
      const p = project(lon, lat);
      return [p.x, p.y];
    });
    const [cx, cy] = ringCentroid(projected);
    const [lon, lat] = ringCentroid(ring);
    return {
      lon,
      lat,
      x: cx,
      y: cy,
      r: clamp(polygonSizePx(projected) * 0.45, 1.2, 1.9),
    };
  });
  const truongSa = selectWellSpaced(truongSaCandidates, TRUONG_SA_SELECTED).map((p) => ({
    x: round1(p.x),
    y: round1(p.y),
    r: round1(p.r),
  }));

  const islets = ISLETS.map((islet) => {
    const p = project(islet.lon, islet.lat);
    return { name: islet.name, x: round1(p.x), y: round1(p.y) };
  });

  // Graticule polylines (clipped by the SVG viewBox) and edge labels.
  const graticuleLines = [];
  const latitudeLabels = [];
  for (const lat of [10, 15, 20]) {
    const points = [];
    for (let lon = 95; lon <= 125; lon += 0.25) {
      const p = project(lon, lat);
      points.push([p.x, p.y]);
    }
    graticuleLines.push({
      kind: "parallel",
      value: lat,
      d: points
        .map(([x, y], i) => `${i === 0 ? "M" : "L"} ${round1(x)} ${round1(y)}`)
        .join(" "),
    });
    // Label at the left margin when the parallel crosses it, else the right margin.
    let anchor = null;
    for (let i = 1; i < points.length; i += 1) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      if ((x0 - 14) * (x1 - 14) <= 0 && x0 !== x1) {
        const t = (14 - x0) / (x1 - x0);
        anchor = { x: 14, y: y0 + (y1 - y0) * t };
        break;
      }
    }
    if (anchor && anchor.y > 10 && anchor.y < MAP_HEIGHT - 10) {
      latitudeLabels.push({
        label: `${lat}°B`,
        x: round1(anchor.x),
        y: round1(anchor.y - 4),
        anchor: "start",
      });
    } else {
      for (let i = 1; i < points.length; i += 1) {
        const [x0, y0] = points[i - 1];
        const [x1, y1] = points[i];
        if ((x0 - (MAP_WIDTH - 14)) * (x1 - (MAP_WIDTH - 14)) <= 0 && x0 !== x1) {
          const t = (MAP_WIDTH - 14 - x0) / (x1 - x0);
          anchor = { x: MAP_WIDTH - 14, y: y0 + (y1 - y0) * t };
          break;
        }
      }
      if (anchor && anchor.y > 10 && anchor.y < MAP_HEIGHT - 10) {
        latitudeLabels.push({
          label: `${lat}°B`,
          x: round1(anchor.x),
          y: round1(anchor.y - 4),
          anchor: "end",
        });
      }
    }
  }
  const longitudeLabels = [];
  for (const lon of [105, 110, 115]) {
    const points = [];
    for (let lat = 2; lat <= 28; lat += 0.25) {
      const p = project(lon, lat);
      points.push([p.x, p.y]);
    }
    graticuleLines.push({
      kind: "meridian",
      value: lon,
      d: points
        .map(([x, y], i) => `${i === 0 ? "M" : "L"} ${round1(x)} ${round1(y)}`)
        .join(" "),
    });
    for (let i = 1; i < points.length; i += 1) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      if ((y0 - (MAP_HEIGHT - 12)) * (y1 - (MAP_HEIGHT - 12)) <= 0 && y0 !== y1) {
        const t = (MAP_HEIGHT - 12 - y0) / (y1 - y0);
        const x = x0 + (x1 - x0) * t;
        if (x > 10 && x < MAP_WIDTH - 10) {
          longitudeLabels.push({
            label: `${lon}°Đ`,
            x: round1(x),
            y: round1(MAP_HEIGHT - 12),
          });
        }
        break;
      }
    }
  }

  const bboxOf = (pts) => ({
    minX: Math.min(...pts.map((p) => p.x)),
    maxX: Math.max(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxY: Math.max(...pts.map((p) => p.y)),
  });
  const mainlandBox = bboxOf(mainlandProjected.map(([x, y]) => ({ x, y })));
  const hoangSaBox = bboxOf(hoangSa);
  const truongSaBox = bboxOf(truongSa);
  const phuQuocRing = islands.find((island) => island.name === "phu-quoc").ring;
  const conDaoRing = islands.find((island) => island.name === "con-dao").ring;
  const phuQuocBox = bboxOf(phuQuocRing.map(([x, y]) => ({ x, y })));
  const conDaoBox = bboxOf(conDaoRing.map(([x, y]) => ({ x, y })));

  const labels = {
    bienDong: {
      x: round1(Math.min(MAP_WIDTH - 78, Math.max(hoangSaBox.maxX, truongSaBox.minX) + 12)),
      y: round1((hoangSaMid(hoangSaBox) + truongSaBox.minY) / 2 + 16),
    },
    vinhBacBo: {
      x: round1(project(107.9, 19.3).x),
      y: round1(project(107.9, 19.3).y),
    },
    hoangSa: {
      x: round1((hoangSaBox.minX + hoangSaBox.maxX) / 2),
      y: round1(hoangSaBox.minY - 10),
    },
    truongSa: {
      x: round1((truongSaBox.minX + truongSaBox.maxX) / 2),
      y: round1(truongSaBox.maxY + 16),
    },
    phuQuoc: {
      x: round1(phuQuocBox.minX - 2),
      y: round1(phuQuocBox.minY - 5),
    },
    conDao: {
      x: round1(conDaoBox.maxX + 7),
      y: round1((conDaoBox.minY + conDaoBox.maxY) / 2 + 3),
    },
  };

  const tupleList = (items) =>
    items.map((item) => `  { x: ${item.x}, y: ${item.y}, r: ${item.r} },`).join("\n");

  const output = `// Generated by scripts/build-vietnam-map.mjs — do not edit by hand.
// Sources: Natural Earth 1:10m admin-0 (VNM) and Free-GIS-Data Vietnam pre-2025
// provinces (Hoàng Sa / Trường Sa). Projection: VN-2000 whole-country Lambert
// Conformal Conic (phi1 = 11°N, phi2 = 21°N, lon0 = 108.5°E, phi0 = 15.5°N),
// uniform scale into a ${MAP_WIDTH} × ${MAP_HEIGHT} viewBox.

export const VIETNAM_MAP_WIDTH = ${MAP_WIDTH};
export const VIETNAM_MAP_HEIGHT = ${MAP_HEIGHT};

// Standard parallels: phi1 = 11°N, phi2 = 21°N; reference latitude: phi0 = 15.5°N.
const LCC_LON0 = ${108.5 * DEG};
const LCC_N = ${LCC_N};
const LCC_F = ${LCC_F};
const LCC_RHO0 = ${LCC_RHO0};
const MAP_SCALE = ${scale};
const MAP_OFFSET_X = ${offsetX};
const MAP_OFFSET_Y = ${offsetY};

/** Project WGS-84 lon/lat to SVG viewBox coordinates using the map's LCC parameters. */
export function projectVietnamLonLat(lon: number, lat: number): { x: number; y: number } {
  const rad = Math.PI / 180;
  const rho = LCC_F / Math.tan(Math.PI / 4 + (lat * rad) / 2) ** LCC_N;
  const theta = LCC_N * (lon * rad - LCC_LON0);
  const rawX = rho * Math.sin(theta);
  const rawY = LCC_RHO0 - rho * Math.cos(theta);
  return {
    x: MAP_OFFSET_X + rawX * MAP_SCALE,
    y: MAP_OFFSET_Y - rawY * MAP_SCALE,
  };
}

export type MapDot = { readonly x: number; readonly y: number; readonly r: number };
export type MapPoint = { readonly x: number; readonly y: number };

export const MAINLAND_PATH =
  "${toPathD(mainlandSimplified)}";

export const MAINLAND_VERTEX_COUNT = ${mainlandSimplified.length};

export const COASTAL_ISLANDS: readonly { readonly name: string; readonly d: string }[] = [
${islands.map((island) => `  { name: "${island.name}", d: "${toPathD(island.ring)}" },`).join("\n")}
];

export const COASTAL_ISLETS: readonly MapPoint[] = [
${islets.map((islet) => `  { x: ${islet.x}, y: ${islet.y} },`).join("\n")}
];

export const HOANG_SA: readonly MapDot[] = [
${tupleList(hoangSa)}
];

export const TRUONG_SA: readonly MapDot[] = [
${tupleList(truongSa)}
];

export const GRATICULE_LINES: readonly string[] = [
${graticuleLines.map((line) => `  "${line.d}",`).join("\n")}
];

export const LATITUDE_LABELS: readonly { readonly label: string; readonly x: number; readonly y: number; readonly anchor: "start" | "end" }[] = [
${latitudeLabels.map((l) => `  { label: "${l.label}", x: ${l.x}, y: ${l.y}, anchor: "${l.anchor}" },`).join("\n")}
];

export const LONGITUDE_LABELS: readonly { readonly label: string; readonly x: number; readonly y: number }[] = [
${longitudeLabels.map((l) => `  { label: "${l.label}", x: ${l.x}, y: ${l.y} },`).join("\n")}
];

export const MAP_LABELS = {
  bienDong: { x: ${labels.bienDong.x}, y: ${labels.bienDong.y} },
  vinhBacBo: { x: ${labels.vinhBacBo.x}, y: ${labels.vinhBacBo.y} },
  hoangSa: { x: ${labels.hoangSa.x}, y: ${labels.hoangSa.y} },
  truongSa: { x: ${labels.truongSa.x}, y: ${labels.truongSa.y} },
  phuQuoc: { x: ${labels.phuQuoc.x}, y: ${labels.phuQuoc.y} },
  conDao: { x: ${labels.conDao.x}, y: ${labels.conDao.y} },
} as const;
`;

  const outPath = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../src/lib/vietnamGeo.ts",
  );
  await writeFile(outPath, output, "utf8");

  console.log("Wrote", outPath);
  console.log("Mainland vertices:", mainlandSimplified.length);
  console.log(
    "Islands:",
    islands.map((island) => `${island.name}=${island.ring.length}`).join(", "),
  );
  console.log("Hoàng Sa dots:", hoangSa.length, "Trường Sa dots:", truongSa.length);
  console.log("Mainland bbox:", mainlandBox);
  console.log("Hoàng Sa bbox:", hoangSaBox);
  console.log("Trường Sa bbox:", truongSaBox);
  console.log("Labels:", labels);
  console.log("Latitude labels:", latitudeLabels);
  console.log("Longitude labels:", longitudeLabels);
}

function hoangSaMid(box) {
  return (box.minY + box.maxY) / 2;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
