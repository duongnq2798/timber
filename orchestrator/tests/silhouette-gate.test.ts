import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  chamferBidirectional,
  edt2d,
  extractContour,
  makeMask,
  overhangErrPct,
  silhouetteIou,
  tierErrPct,
  widthProfile,
  writeOverlayPng,
} from "../src/silhouette/edt.js";
import {
  auditBilateralSymmetry,
  auditEaveCornerLift,
  auditSlopeConcavity,
} from "../src/silhouette/geometry-audit.js";
import { runSilhouetteGate } from "../src/silhouette/gate.js";
import {
  loadGlbTriangles,
  mergeGlbs,
  projectBounds,
  rasterizeSilhouette,
  type LoadedGlb,
  type PoseBounds,
} from "../src/silhouette/project.js";

/** Build a minimal binary glTF 2.0 with one float POSITION + uint32 indices. */
function buildGlb(positions: readonly number[][], triangles: readonly number[][]): Uint8Array {
  const pos = new Float32Array(positions.flat());
  const idx = new Uint32Array(triangles.flat());
  const posBytes = Buffer.from(pos.buffer, pos.byteOffset, pos.byteLength);
  const idxBytes = Buffer.from(idx.buffer, idx.byteOffset, idx.byteLength);
  const bin = Buffer.concat([posBytes, idxBytes]);
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: posBytes.length, byteLength: idxBytes.length, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length, type: "VEC3" },
      { bufferView: 1, componentType: 5125, count: triangles.length * 3, type: "SCALAR" },
    ],
  };
  const jsonRaw = Buffer.from(JSON.stringify(json), "utf8");
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonBytes = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);
  const binPad = (4 - (bin.length % 4)) % 4;
  const binBytes = Buffer.concat([bin, Buffer.alloc(binPad, 0)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBytes.length + 8 + binBytes.length, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBytes.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBytes.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return new Uint8Array(
    Buffer.concat([header, jsonHeader, jsonBytes, binHeader, binBytes]),
  );
}

interface RoofOptions {
  halfSpan?: number;
  eaveY?: number;
  ridgeY?: number;
  /** Concavity exponent: < 1 sags below the chord, 1 = straight pyramid. */
  sagExponent?: number;
  cornerLift?: number;
  shiftX?: number;
}

/** A 4-sided pavilion roof as a tessellated grid surface (glTF Y-up). */
function roofGlb(options: RoofOptions = {}): Uint8Array {
  const halfSpan = options.halfSpan ?? 3;
  const eaveY = options.eaveY ?? 0.5;
  const ridgeY = options.ridgeY ?? 3;
  const exponent = options.sagExponent ?? 0.7;
  const cornerLift = options.cornerLift ?? 0.35;
  const shiftX = options.shiftX ?? 0;
  const steps = 8;
  const positions: number[][] = [];
  const triangles: number[][] = [];
  for (let i = 0; i <= steps; i += 1) {
    for (let j = 0; j <= steps; j += 1) {
      const u = (i / steps) * 2 - 1;
      const v = (j / steps) * 2 - 1;
      const t = Math.max(Math.abs(u), Math.abs(v));
      const y =
        ridgeY -
        (ridgeY - eaveY) * Math.pow(t, exponent) +
        cornerLift * Math.pow(Math.abs(u), 4) * Math.pow(Math.abs(v), 4);
      positions.push([u * halfSpan + shiftX, y, v * halfSpan]);
    }
  }
  const row = steps + 1;
  for (let i = 0; i < steps; i += 1) {
    for (let j = 0; j < steps; j += 1) {
      const a = i * row + j;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      triangles.push([a, c, b], [b, c, d]);
    }
  }
  return buildGlb(positions, triangles);
}

/** A simple symmetric box (plinth / body). */
function boxGlb(halfX: number, halfZ: number, height: number): Uint8Array {
  const positions: number[][] = [];
  const triangles: number[][] = [];
  for (const x of [-halfX, halfX]) {
    for (const z of [-halfZ, halfZ]) {
      for (const y of [0, height]) positions.push([x, y, z]);
    }
  }
  // 8 corners -> 12 triangles (outward winding is irrelevant to silhouettes).
  const faces: [number, number][] = [
    [0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  for (const [a, b] of faces) triangles.push([a, b, a ^ 2], [b, a ^ 2, b ^ 2]);
  return buildGlb(positions, triangles);
}

function load(bytes: Uint8Array): LoadedGlb {
  return loadGlbTriangles(bytes);
}

interface ReferenceFixture {
  reference: { front: ReturnType<typeof rasterizeSilhouette>; side: ReturnType<typeof rasterizeSilhouette> };
  referenceBounds: { front: PoseBounds; side: PoseBounds };
}

function referenceMasks(glbs: readonly Uint8Array[], resolution = 128): ReferenceFixture {
  const merged = mergeGlbs(glbs.map((bytes) => load(bytes)));
  const frontBounds = projectBounds(merged, "front");
  const sideBounds = projectBounds(merged, "side");
  return {
    reference: {
      front: rasterizeSilhouette(merged, "front", resolution, frontBounds),
      side: rasterizeSilhouette(merged, "side", resolution, sideBounds),
    },
    referenceBounds: { front: frontBounds, side: sideBounds },
  };
}

const KVC_PARTS = ["plinth", "lowerRoof"] as const;
const BASE_GLBS: Record<string, Uint8Array> = {
  plinth: boxGlb(2.2, 2.2, 0.6),
  lowerRoof: roofGlb(),
};

function kvcBytes(overrides: Record<string, Uint8Array> = {}) {
  const glbs: Record<string, Uint8Array> = { ...BASE_GLBS, ...overrides };
  return (partId: string): Uint8Array | undefined => glbs[partId];
}

const GATE_BASE = {
  monument: "khue-van-cac",
  partIds: KVC_PARTS,
  proportionExpectations: {},
  resolution: 128,
};

describe("edt.ts primitives", () => {
  it("computes the exact Euclidean distance transform in O(HW)", () => {
    const mask = makeMask(9, 9);
    mask.data[4 * 9 + 4] = 1;
    const field = edt2d(mask, 1);
    expect(field[4 * 9 + 4]).toBe(0);
    expect(field[4 * 9 + 8]).toBeCloseTo(4, 6);
    expect(field[0 * 9 + 0]).toBeCloseTo(Math.hypot(4, 4), 6);
    expect(field[4 * 9 + 5]).toBeCloseTo(1, 6);
  });

  it("extracts the 4-connected contour and the 64-strip width profile", () => {
    const mask = makeMask(10, 10);
    for (let y = 2; y < 8; y += 1) {
      for (let x = 3; x < 7; x += 1) mask.data[y * 10 + x] = 1;
    }
    const contour = extractContour(mask);
    expect(contour.length).toBe(2 * 4 + 2 * 6 - 4);
    const profile = widthProfile(mask);
    expect(profile).toHaveLength(64);
    expect(Math.max(...profile)).toBe(4);
  });

  it("measures IoU, Chamfer, tier and overhang errors between silhouettes", () => {
    const a = makeMask(20, 20);
    const b = makeMask(20, 20);
    for (let y = 2; y < 18; y += 1) {
      for (let x = 4; x < 16; x += 1) {
        a.data[y * 20 + x] = 1;
        if (x < 14) b.data[y * 20 + x] = 1;
      }
    }
    expect(silhouetteIou(a, a)).toBe(1);
    const iou = silhouetteIou(a, b);
    expect(iou).toBeGreaterThan(0.7);
    expect(iou).toBeLessThan(1);
    expect(chamferBidirectional(a, a)).toBe(0);
    expect(chamferBidirectional(a, b)).toBeGreaterThan(0);
    const profileA = widthProfile(a);
    const profileB = widthProfile(b);
    expect(tierErrPct(profileA, profileA)).toBe(0);
    expect(tierErrPct(profileA, profileB)).toBeGreaterThan(0);
    expect(overhangErrPct(profileA, profileB)).toBeCloseTo(16.67, 0);
  });

  it("writes the red/green/yellow overlay PNG via loadSharp()", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "timber-overlay-"));
    try {
      const a = makeMask(16, 16);
      const b = makeMask(16, 16);
      for (let i = 0; i < 16; i += 1) {
        a.data[i * 16 + i] = 1;
        b.data[i * 16 + i] = 1;
        b.data[i * 16 + 15 - i] = 1;
      }
      const out = path.join(dir, "overlay.png");
      await writeOverlayPng(a, b, out);
      const bytes = await readFile(out);
      expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(bytes.length).toBeGreaterThan(50);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("geometry-audit.ts 3D checks", () => {
  it("detects eave corner lift on a curved roof and flags a flat loft() eave", () => {
    const curved = load(roofGlb());
    const curvedAudit = auditEaveCornerLift(curved.positions);
    expect(curvedAudit.ok).toBe(true);
    expect(curvedAudit.eaveLiftRatio).toBeGreaterThan(0.02);

    const flat = load(roofGlb({ cornerLift: 0 }));
    const flatAudit = auditEaveCornerLift(flat.positions);
    expect(flatAudit.ok).toBe(false);
    expect(flatAudit.eaveLiftRatio).toBeCloseTo(0, 5);
  });

  it("detects strong corner lift that rises above the lower eave band", () => {
    const strong = load(roofGlb({ cornerLift: 0.7 }));
    const audit = auditEaveCornerLift(strong.positions);
    expect(audit.ok).toBe(true);
    expect(audit.eaveLiftRatio).toBeGreaterThan(0.09);
  });

  it("measures bilateral symmetry vertex-to-surface when triangles are supplied", () => {
    const symmetric = load(roofGlb());
    expect(
      auditBilateralSymmetry(symmetric.positions, "x", 0.002, symmetric.triangles).rmseM,
    ).toBeLessThan(0.002);
    const shifted = load(roofGlb({ shiftX: 0.05 }));
    expect(
      auditBilateralSymmetry(shifted.positions, "x", 0.002, shifted.triangles).ok,
    ).toBe(false);
  });

  it("detects concave roof sag and flags a straight ROOF_SAG=0 pyramid", () => {
    const concave = load(roofGlb({ sagExponent: 0.7 }));
    const concaveAudit = auditSlopeConcavity(concave.positions);
    expect(concaveAudit.ok).toBe(true);
    expect(concaveAudit.concavityRatio).toBeGreaterThan(0.03);

    const straight = load(roofGlb({ sagExponent: 1 }));
    const straightAudit = auditSlopeConcavity(straight.positions);
    expect(straightAudit.ok).toBe(false);
    expect(straightAudit.concavityRatio).toBeCloseTo(0, 5);
  });

  it("audits bilateral symmetry RMSE across X=0 and Z=0", () => {
    const symmetric = load(roofGlb());
    expect(auditBilateralSymmetry(symmetric.positions, "x").ok).toBe(true);
    expect(auditBilateralSymmetry(symmetric.positions, "z").ok).toBe(true);
    expect(auditBilateralSymmetry(symmetric.positions, "x").rmseM).toBeLessThan(0.002);

    const shifted = load(roofGlb({ shiftX: 0.05 }));
    const audit = auditBilateralSymmetry(shifted.positions, "x");
    expect(audit.ok).toBe(false);
    expect(audit.rmseM).toBeGreaterThan(0.002);
  });

  it("parses GLB nodes, indices and world-space vertices", () => {
    const glb = load(boxGlb(1, 1, 2));
    expect(glb.vertexCount).toBe(8);
    expect(glb.triangleCount).toBe(24);
    const merged = mergeGlbs([glb, glb]);
    expect(merged.vertexCount).toBe(16);
    expect(merged.triangleCount).toBe(48);
  });
});

describe("runSilhouetteGate", () => {
  it("passes a correct curved symmetric pavilion with IoU 1.0 against its reference", async () => {
    const fixture = referenceMasks([BASE_GLBS.plinth!, BASE_GLBS.lowerRoof!]);
    const report = await runSilhouetteGate({
      ...GATE_BASE,
      glbBytes: kvcBytes(),
      ...fixture,
    });
    expect(report.verdict).toBe("pass");
    expect(report.defects).toEqual([]);
    expect(report.referenceAvailable).toBe(true);
    expect(report.poses).toHaveLength(2);
    for (const pose of report.poses) {
      expect(pose.iouGlobal).toBeCloseTo(1, 4);
      expect(pose.iouRoofZone).toBeCloseTo(1, 4);
      expect(pose.chamfer).toBeCloseTo(0, 5);
    }
    expect(report.costUsd).toBe(0);
    expect(report.paramSuggestions).toEqual([]);
  });

  it("catches all 4 synthetic CAD bugs with the expected defect kinds", async () => {
    const fixture = referenceMasks([BASE_GLBS.plinth!, BASE_GLBS.lowerRoof!]);

    const flatEave = await runSilhouetteGate({
      ...GATE_BASE,
      glbBytes: kvcBytes({ lowerRoof: roofGlb({ cornerLift: 0 }) }),
      ...fixture,
    });
    expect(flatEave.verdict).toBe("fail");
    expect(flatEave.defects.some((defect) => defect.kind === "flat_eave")).toBe(true);

    const straightRoof = await runSilhouetteGate({
      ...GATE_BASE,
      glbBytes: kvcBytes({ lowerRoof: roofGlb({ sagExponent: 1 }) }),
      ...fixture,
    });
    expect(straightRoof.verdict).toBe("fail");
    expect(straightRoof.defects.some((defect) => defect.kind === "zero_roof_sag")).toBe(true);

    const asymmetric = await runSilhouetteGate({
      ...GATE_BASE,
      glbBytes: kvcBytes({ lowerRoof: roofGlb({ shiftX: 0.05 }) }),
      ...fixture,
    });
    expect(asymmetric.verdict).toBe("fail");
    expect(asymmetric.defects.some((defect) => defect.kind === "asymmetry")).toBe(true);

    const tinyRoof = await runSilhouetteGate({
      ...GATE_BASE,
      glbBytes: kvcBytes({ lowerRoof: roofGlb({ halfSpan: 1.4 }) }),
      ...fixture,
    });
    expect(tinyRoof.verdict).toBe("fail");
    expect(tinyRoof.defects.some((defect) => defect.kind === "silhouette_mismatch")).toBe(true);
    const worstIou = Math.min(...tinyRoof.poses.map((pose) => pose.iouRoofZone));
    expect(worstIou).toBeLessThan(0.75);
  });

  it("rejects sound geometry when a real elevation is missing", async () => {
    const fixture = referenceMasks(Object.values(BASE_GLBS));
    for (const reference of [{}, {front: fixture.reference.front}]) {
      const report = await runSilhouetteGate({...GATE_BASE, glbBytes:kvcBytes(), reference});
      expect(report.referenceAvailable).toBe(false);
      expect(report.verdict).toBe("fail");
    }
    await expect(runSilhouetteGate({...GATE_BASE, glbBytes:()=>undefined})).rejects.toThrow("Missing GLB");
  });

  it("catches the 3D roof flatness even with no reference mask (geometry audit alone)", async () => {
    const report = await runSilhouetteGate({
      ...GATE_BASE,
      glbBytes: kvcBytes({ lowerRoof: roofGlb({ cornerLift: 0, sagExponent: 1 }) }),
    });
    expect(report.referenceAvailable).toBe(false);
    expect(report.poses).toEqual([]);
    expect(report.verdict).toBe("fail");
    const kinds = report.defects.map((defect) => defect.kind).sort();
    expect(kinds).toEqual(["flat_eave", "zero_roof_sag"]);
    expect(report.defects.every((defect) => defect.partId === "lowerRoof")).toBe(true);
  });

  it("generalizes to Chùa Một Cột: a straight single-tier roof fails, a curved one passes", async () => {
    const goodRoof = roofGlb({ halfSpan: 3.2, cornerLift: 0.4, sagExponent: 0.7 });
    const badRoof = roofGlb({ halfSpan: 3.2, cornerLift: 0, sagExponent: 1 });
    const pond = boxGlb(4, 4, 0.3);
    const cmcBase = {
      monument: "chua-mot-cot",
      partIds: ["pond", "roofTiles"] as const,
      proportionExpectations: {},
      resolution: 128,
    };
    const fixture = referenceMasks([pond, goodRoof]);
    const good = await runSilhouetteGate({
      ...cmcBase,
      glbBytes: (partId) =>
        partId === "pond" ? pond : partId === "roofTiles" ? goodRoof : undefined,
      ...fixture,
    });
    expect(good.verdict).toBe("pass");

    const bad = await runSilhouetteGate({
      ...cmcBase,
      glbBytes: (partId) =>
        partId === "pond" ? pond : partId === "roofTiles" ? badRoof : undefined,
      ...fixture,
    });
    expect(bad.verdict).toBe("fail");
    expect(bad.defects.map((defect) => defect.kind)).toEqual(
      expect.arrayContaining(["flat_eave", "zero_roof_sag"]),
    );
    expect(bad.defects.every((defect) => defect.partId === "roofTiles")).toBe(true);
  });

  it("signs parameter suggestions and respects sourced parameter locks", async () => {
    const report = await runSilhouetteGate({
      ...GATE_BASE,
      glbBytes: kvcBytes({ lowerRoof: roofGlb({ cornerLift: 0 }) }),
    });
    // Khuê Văn Các has no roof.cornerLift param, so no suggestion is emitted.
    expect(report.paramSuggestions).toEqual([]);

    const cmc = await runSilhouetteGate({
      monument: "chua-mot-cot",
      partIds: ["roofTiles"],
      proportionExpectations: {},
      glbBytes: (partId) =>
        partId === "roofTiles" ? roofGlb({ halfSpan: 3.2, cornerLift: 0 }) : undefined,
    });
    expect(cmc.verdict).toBe("fail");
    const suggestion = cmc.paramSuggestions.find((item) => item.param === "roof.cornerLift");
    expect(suggestion).toBeDefined();
    if (suggestion !== undefined) {
      expect(suggestion.signature).toHaveLength(64);
      // roof.cornerLift is estimated in data/chua-mot-cot.json: unlocked, raised.
      expect(suggestion.locked).toBe(false);
      expect(suggestion.suggested).toBeGreaterThan(suggestion.current);
    }

    // A sourced parameter is locked: the suggestion keeps the current value.
    const locked = await runSilhouetteGate({
      monument: "chua-mot-cot",
      partIds: ["roofTiles"],
      proportionExpectations: {},
      params: { "roof.cornerLift": { value: 0.4, status: "sourced" } },
      glbBytes: (partId) =>
        partId === "roofTiles" ? roofGlb({ halfSpan: 3.2, cornerLift: 0 }) : undefined,
    });
    const lockedSuggestion = locked.paramSuggestions.find(
      (item) => item.param === "roof.cornerLift",
    );
    expect(lockedSuggestion?.locked).toBe(true);
    expect(lockedSuggestion?.suggested).toBe(lockedSuggestion?.current);
  });

  it("writes overlay PNGs and reports a sub-second $0 run", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "timber-gate-"));
    try {
      const report = await runSilhouetteGate({
        ...GATE_BASE,
        glbBytes: kvcBytes({ lowerRoof: roofGlb({ halfSpan: 2 }) }),
        ...referenceMasks([BASE_GLBS.plinth!, BASE_GLBS.lowerRoof!]),
        overlayDir: dir,
      });
      expect(report.overlays).toHaveLength(2);
      for (const overlay of report.overlays) {
        const bytes = await readFile(overlay);
        expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      }
      expect(report.costUsd).toBe(0);
      expect(report.durationMs).toBeLessThan(5000);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
