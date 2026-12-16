import { describe, expect, it } from "vitest";
import { MATERIAL_SPECS, MOSS_FADE, MOSS_LINE } from "@/geometry/materials";

describe("material spec", () => {
  it("matches the approved base colours, roughness ranges and PBR fields", () => {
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
      color: "#8A7468",
      albedoTarget: "#7B7069",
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
      color: "#E8E2D5",
      roughnessRange: [0.88, 0.96],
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
