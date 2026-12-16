import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { getBuilding } from "@/lib/data/load";
import {
  MATERIAL_SPECS,
  MOSS_FADE,
  MOSS_LINE,
  applyStoneMossShader,
  type StoneMossShader,
} from "@/geometry/materials";
import { buildPillarMeshes, pillarSpec } from "@/geometry/pillar";
import { mergeStaticSubtree } from "@/scene/mergeStatic";

describe("material spec", () => {
  it("matches the approved spec plus the documented round-1 deviations", () => {
    expect(MATERIAL_SPECS.limWood).toMatchObject({
      color: "#9A8B7E",
      albedoTarget: "#54463A",
      roughnessRange: [0.68, 0.88],
      metalness: 0,
      normalScale: 0.55,
      aoMapIntensity: 0.35,
      clearcoat: 0,
    });
    expect(MATERIAL_SPECS.terracotta).toMatchObject({
      color: "#8C7470",
      albedoTarget: "#6E645C",
      roughnessRange: [0.8, 0.94],
      normalScale: 0.6,
      aoMapIntensity: 0.5,
    });
    expect(MATERIAL_SPECS.stone).toMatchObject({
      color: "#F2EDE0",
      roughnessRange: [0.82, 0.94],
      normalScale: 0.45,
      aoMapIntensity: 0.65,
    });
    expect(MATERIAL_SPECS.plasteredBrick).toMatchObject({
      color: "#F0ECE2",
      albedoTarget: "#D6D1C5",
      roughnessRange: [0.88, 0.96],
    });
    expect(MATERIAL_SPECS.dragonPlaster).toMatchObject({
      color: "#C9C4BA",
      albedoTarget: "#9E9A90",
      roughnessRange: [0.88, 0.96],
    });
    expect(MATERIAL_SPECS.gateWood).toMatchObject({
      color: "#8A5640",
      albedoTarget: "#5E3A2C",
    });
    expect(MATERIAL_SPECS.brick).toMatchObject({
      color: "#9A634E",
      roughnessRange: [0.84, 0.94],
    });
    expect(MATERIAL_SPECS.glazedGreenBrick).toMatchObject({
      color: "#3A6B4E",
      roughnessRange: [0.42, 0.55],
    });
    expect(MATERIAL_SPECS.soffit).toMatchObject({
      color: "#C0AD9C",
      albedoTarget: "#6A5949",
      roughnessRange: [0.72, 0.88],
    });
    expect(MATERIAL_SPECS.redLacquer).toMatchObject({
      color: "#8C2B22",
      roughnessRange: [0.38, 0.52],
      clearcoat: 0.55,
      clearcoatRoughness: 0.28,
    });
    expect(MATERIAL_SPECS.gold).toMatchObject({
      color: "#C89B45",
      roughnessRange: [0.3, 0.42],
      metalness: 0.85,
      emissive: "#000000",
      emissiveIntensity: 0,
    });
    expect(MATERIAL_SPECS.paintedRed).toMatchObject({
      color: "#8C2F24",
      roughnessRange: [0.72, 0.86],
    });
    expect(MATERIAL_SPECS.water).toMatchObject({
      color: "#2F4A3F",
      roughnessRange: [0.12, 0.22],
      metalness: 0,
      aoMapIntensity: 0,
    });
  });

  it("keeps the roof shell a dark weathered terracotta under the tiles", () => {
    expect(MATERIAL_SPECS.roofShell).toMatchObject({
      color: "#4A2E25",
      albedoTarget: "#33201A",
      roughnessRange: [0.86, 0.96],
      metalness: 0,
      normalScale: 0.6,
      aoMapIntensity: 0.65,
    });
    const luminance = (hex: string) => {
      const color = new THREE.Color(hex);
      return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
    };
    // Warm (red > green > blue) and clearly darker than the lit tile tint so
    // any grazing gap reads as shadow rather than a pink plane.
    const shell = new THREE.Color(MATERIAL_SPECS.roofShell.color);
    expect(shell.r).toBeGreaterThan(shell.g);
    expect(shell.g).toBeGreaterThan(shell.b);
    expect(luminance(MATERIAL_SPECS.roofShell.color)).toBeLessThan(
      luminance(MATERIAL_SPECS.terracotta.color) * 0.6,
    );
  });

  it("retires the night-tuned palette and gold emissive", () => {
    const text = JSON.stringify(MATERIAL_SPECS);
    for (const retired of [
      "#5C3A26",
      "#5A2E22",
      "#8E8A80",
      "#6B6154",
      "#4A2A20",
      "#2E5446",
      "#6E4A2C",
      "#07121A",
      "#9E2B25",
      "#D4A24C",
      "#3A2606",
    ]) {
      expect(text).not.toContain(retired);
    }
  });

  it("keeps the pillar moss band in pillar-local metres", () => {
    expect(MOSS_LINE).toBe(0.55);
    expect(MOSS_FADE).toBe(0.35);
  });
});

describe("pillar moss object-space behaviour", () => {
  it("bakes pillar geometries into part-local Y so mergeStatic and explode preserve the band", () => {
    const spec = pillarSpec(getBuilding());
    const meshes = buildPillarMeshes(spec);
    const union = new THREE.Box3();
    for (const { geometry } of meshes) {
      geometry.computeBoundingBox();
      const box = geometry.boundingBox!;
      // Local geometry spans the pillar from its base (0) to its capital top.
      expect(box.min.y).toBeGreaterThanOrEqual(-1e-6);
      expect(box.max.y).toBeLessThanOrEqual(spec.topY + 1e-6);
      union.union(box);
    }
    expect(union.min.y).toBeCloseTo(0, 5);
    expect(union.max.y).toBeCloseTo(spec.topY, 5);

    // Merge the pillar under an exploded outer group (the part group stays at
    // the origin): merged local Y must still match pillar-local 0..topY.
    const outer = new THREE.Group();
    outer.position.set(0, 0.8, 0);
    const part = new THREE.Group();
    outer.add(part);
    const material = new THREE.MeshStandardMaterial();
    for (const { geometry } of meshes) {
      part.add(new THREE.Mesh(geometry, material));
    }
    outer.updateMatrixWorld(true);
    mergeStaticSubtree(part);
    const merged = part.children.find(
      (child) => child.name === "merged-static",
    ) as THREE.Mesh | undefined;
    expect(merged).toBeDefined();
    merged!.geometry.computeBoundingBox();
    expect(merged!.geometry.boundingBox!.min.y).toBeCloseTo(0, 5);
    expect(merged!.geometry.boundingBox!.max.y).toBeCloseTo(spec.topY, 5);

    // Moving the outer group afterwards (explodeT) leaves local Y untouched.
    outer.position.set(0, 1.4, 0);
    outer.updateMatrixWorld(true);
    merged!.geometry.computeBoundingBox();
    expect(merged!.geometry.boundingBox!.min.y).toBeCloseTo(0, 5);
    expect(merged!.geometry.boundingBox!.max.y).toBeCloseTo(spec.topY, 5);
  });

  it("reads transformed (local) position in the stone shader, not modelMatrix", () => {
    const makeShader = (): StoneMossShader => ({
      uniforms: {},
      vertexShader:
        "#include <common>\n#include <begin_vertex>\n#include <worldpos_vertex>",
      fragmentShader: "#include <common>\n#include <map_fragment>",
    });
    const pillar = makeShader();
    applyStoneMossShader(pillar, true);
    expect(pillar.vertexShader).toContain("vMossLocalPos = transformed;");
    expect(pillar.vertexShader).not.toContain("modelMatrix");
    expect(pillar.fragmentShader).toContain("vMossLocalPos.y");
    expect(pillar.fragmentShader).toContain("vMossLocalPos.xz");
    expect(pillar.uniforms.uMossEnabled.value).toBe(1);

    const plain = makeShader();
    applyStoneMossShader(plain, false);
    expect(plain.uniforms.uMossEnabled.value).toBe(0);
    expect(plain.vertexShader).toContain("vMossLocalPos = transformed;");
  });
});
