import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  UV_TILE_METRES,
  alignBoxFacesUV,
  alignBoxUV,
  alignBracketUV,
  alignLatheUV,
  alignTubeUV,
  scaleCylinderUV,
} from "@/geometry/uv";

function uvOf(geometry: THREE.BufferGeometry) {
  const uv = geometry.attributes.uv;
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  const vertices = [];
  for (let k = 0; k < uv.count; k += 1) {
    vertices.push({
      u: uv.getX(k),
      v: uv.getY(k),
      p: [pos.getX(k), pos.getY(k), pos.getZ(k)] as [number, number, number],
      n: [nor.getX(k), nor.getY(k), nor.getZ(k)] as [number, number, number],
    });
  }
  return vertices;
}

describe("alignBoxUV", () => {
  it("runs V along X on an X-beam, U across the in-plane axis", () => {
    const geometry = alignBoxUV(new THREE.BoxGeometry(4, 0.16, 0.12));
    for (const vertex of uvOf(geometry)) {
      expect(vertex.v).toBeCloseTo(vertex.p[0] / UV_TILE_METRES, 6);
      const nx = Math.abs(vertex.n[0]);
      const ny = Math.abs(vertex.n[1]);
      const nz = Math.abs(vertex.n[2]);
      const normalAxis = nx >= ny && nx >= nz ? 0 : ny >= nz ? 1 : 2;
      // Long axis is X (0); the in-plane axis is the remaining one.
      const planeAxis = [1, 2].find((axis) => axis !== normalAxis) ?? 1;
      expect(vertex.u).toBeCloseTo(vertex.p[planeAxis] / UV_TILE_METRES, 6);
    }
  });

  it("runs V along Z on a Z-beam, including the top and bottom faces", () => {
    const geometry = alignBoxUV(new THREE.BoxGeometry(0.12, 0.16, 4));
    for (const vertex of uvOf(geometry)) {
      expect(vertex.v).toBeCloseTo(vertex.p[2] / UV_TILE_METRES, 6);
    }
  });

  it("runs V along Y on a vertical slat or rafter", () => {
    const geometry = alignBoxUV(new THREE.BoxGeometry(0.035, 3, 0.04));
    for (const vertex of uvOf(geometry)) {
      expect(vertex.v).toBeCloseTo(vertex.p[1] / UV_TILE_METRES, 6);
    }
  });

  it("forces the square floor deck grain along X", () => {
    const geometry = alignBoxUV(new THREE.BoxGeometry(3.6, 0.2, 3.6), undefined, 0);
    const top = uvOf(geometry).filter(
      (vertex) => vertex.n[1] > 0.9,
    );
    expect(top.length).toBeGreaterThan(0);
    for (const vertex of top) {
      expect(vertex.v).toBeCloseTo(vertex.p[0] / UV_TILE_METRES, 6);
      expect(vertex.u).toBeCloseTo(vertex.p[2] / UV_TILE_METRES, 6);
    }
  });

  it("picks X when the two largest dimensions tie within 1%", () => {
    const geometry = alignBoxUV(new THREE.BoxGeometry(2, 2.005, 0.1));
    for (const vertex of uvOf(geometry)) {
      expect(vertex.v).toBeCloseTo(vertex.p[0] / UV_TILE_METRES, 6);
    }
  });
});

describe("alignBoxFacesUV", () => {
  it("keeps V vertical on wall faces and scales to metres", () => {
    const geometry = alignBoxFacesUV(new THREE.BoxGeometry(16, 1, 0.5));
    const sideFaces = uvOf(geometry).filter((vertex) => Math.abs(vertex.n[2]) > 0.9);
    expect(sideFaces.length).toBeGreaterThan(0);
    for (const vertex of sideFaces) {
      expect(vertex.v).toBeCloseTo(vertex.p[1] / UV_TILE_METRES, 6);
      expect(vertex.u).toBeCloseTo(vertex.p[0] / UV_TILE_METRES, 6);
    }
    const endFaces = uvOf(geometry).filter((vertex) => Math.abs(vertex.n[0]) > 0.9);
    for (const vertex of endFaces) {
      expect(vertex.v).toBeCloseTo(vertex.p[1] / UV_TILE_METRES, 6);
      expect(vertex.u).toBeCloseTo(vertex.p[2] / UV_TILE_METRES, 6);
    }
  });
});

describe("alignTubeUV", () => {
  it("swaps U/V so V runs along the tube length and scales to metres", () => {
    const curve = new THREE.LineCurve3(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 2, 0),
    );
    const radius = 0.06;
    const length = curve.getLength();
    const geometry = new THREE.TubeGeometry(curve, 24, radius, 8, false);
    const original = uvOf(geometry);
    alignTubeUV(geometry, length, radius);
    const aligned = uvOf(geometry);

    const maxV = Math.max(...aligned.map((vertex) => vertex.v));
    const maxU = Math.max(...aligned.map((vertex) => vertex.u));
    expect(maxV).toBeCloseTo(length / UV_TILE_METRES, 5);
    expect(maxU).toBeCloseTo((2 * Math.PI * radius) / UV_TILE_METRES, 5);

    // V is the original length parameter (original U), so vertices at the far
    // end of the tube have the largest V, and V correlates with height (Y).
    for (let k = 0; k < aligned.length; k += 1) {
      expect(aligned[k].v).toBeCloseTo(original[k].u * (length / UV_TILE_METRES), 6);
      expect(aligned[k].u).toBeCloseTo(
        original[k].v * ((2 * Math.PI * radius) / UV_TILE_METRES),
        6,
      );
    }
    let meanY = 0;
    let meanV = 0;
    for (const vertex of aligned) {
      meanY += vertex.p[1];
      meanV += vertex.v;
    }
    meanY /= aligned.length;
    meanV /= aligned.length;
    let cov = 0;
    let varY = 0;
    let varV = 0;
    for (const vertex of aligned) {
      cov += (vertex.p[1] - meanY) * (vertex.v - meanV);
      varY += (vertex.p[1] - meanY) ** 2;
      varV += (vertex.v - meanV) ** 2;
    }
    expect(cov / Math.sqrt(varY * varV)).toBeGreaterThan(0.95);
  });
});

describe("cylinder, lathe and bracket UVs", () => {
  it("scales cylinder UVs to circumference and height", () => {
    const geometry = scaleCylinderFixture(0.11, 2.2);
    const maxU = Math.max(...uvOf(geometry).map((vertex) => vertex.u));
    const maxV = Math.max(...uvOf(geometry).map((vertex) => vertex.v));
    expect(maxU).toBeCloseTo((2 * Math.PI * 0.11) / UV_TILE_METRES, 5);
    expect(maxV).toBeCloseTo(2.2 / UV_TILE_METRES, 5);
  });

  it("scales lathe UVs around the revolution and along the profile", () => {
    const geometry = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.03, 0),
        new THREE.Vector2(0.055, 1),
      ],
      8,
    );
    alignLatheUV(geometry, 0.055, 1);
    const maxU = Math.max(...uvOf(geometry).map((vertex) => vertex.u));
    const maxV = Math.max(...uvOf(geometry).map((vertex) => vertex.v));
    expect(maxU).toBeCloseTo((2 * Math.PI * 0.055) / UV_TILE_METRES, 5);
    expect(maxV).toBeCloseTo(1 / UV_TILE_METRES, 5);
  });

  it("maps bracket V to the arm axis (+x)", () => {
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.1);
    shape.lineTo(0.4, -0.1);
    shape.lineTo(0.4, 0.1);
    shape.lineTo(0, 0.1);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.13,
      bevelEnabled: false,
    });
    alignBracketUV(geometry);
    for (const vertex of uvOf(geometry)) {
      expect(vertex.v).toBeCloseTo(vertex.p[0] / UV_TILE_METRES, 5);
      expect(vertex.u).toBeCloseTo(
        (vertex.p[1] + vertex.p[2]) / UV_TILE_METRES,
        5,
      );
    }
  });
});

function scaleCylinderFixture(radius: number, height: number) {
  const geometry = new THREE.CylinderGeometry(radius, radius, height, 16);
  return scaleCylinderUVHelper(geometry, radius, height);
}

function scaleCylinderUVHelper(
  geometry: THREE.BufferGeometry,
  radius: number,
  height: number,
) {
  return scaleCylinderUV(geometry, radius, height);
}
