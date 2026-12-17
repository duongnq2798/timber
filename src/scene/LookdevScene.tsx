"use client";

/*
 * The shadow map is a live three.js object owned by the renderer; flipping
 * `needsUpdate` imperatively is the intended API. The React Compiler's
 * immutability rule does not model that, so it is disabled here.
 */
/* eslint-disable react-hooks/immutability */

import { useEffect, useLayoutEffect, useMemo, type JSX } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import type { SemanticMaterialId } from "@/geometry/heritageMaterials";
import { heritageMaterial } from "@/geometry/heritageMaterials";

declare global {
  interface Window {
    __timberModelsReady?: boolean;
  }
}

/**
 * Lookdev lab for the heritage PBR set (`?shot=lookdev`).
 *
 * Nine calibration spheres in two rows on a neutral paper floor, lit by the
 * studio Lighting already mounted by the parent scene:
 *   - top row (5): the five main heritage slots,
 *   - bottom row (4): glazed_green, pond_water and two references
 *     (18% neutral grey, 100% chrome) to judge value and reflection.
 *
 * The layout is exported as plain constants so the camera can frame the lab
 * without duplicating any numbers.
 */
export const LOOKDEV_SPHERE_RADIUS = 0.65;
export const LOOKDEV_SPHERE_SEGMENTS: readonly [number, number] = [48, 32];
export const LOOKDEV_COLUMN_SPACING = 1.7;
export const LOOKDEV_ROW_GAP = 1.85;
export const LOOKDEV_FLOOR_Y = 0;
export const LOOKDEV_FLOOR_SIZE: readonly [number, number] = [18, 9];
export const LOOKDEV_FLOOR_COLOR = "#E7E0D1";

/** Midpoint between the two sphere rows, for camera targets. */
export const LOOKDEV_CENTER: readonly [number, number, number] = [
  0,
  LOOKDEV_FLOOR_Y + LOOKDEV_SPHERE_RADIUS + LOOKDEV_ROW_GAP / 2,
  0,
];

/** 18% neutral grey reference sphere. */
export const LOOKDEV_NEUTRAL_GREY = {
  color: "#777777",
  roughness: 0.9,
  metalness: 0,
} as const;

/** 100% chrome mirror reference sphere. */
export const LOOKDEV_CHROME = {
  color: "#FFFFFF",
  roughness: 0.02,
  metalness: 1.0,
} as const;

export type LookdevRow = "top" | "bottom";

export type LookdevSphereSpec =
  | {
      kind: "heritage";
      id: SemanticMaterialId;
      row: LookdevRow;
      position: [number, number, number];
    }
  | {
      kind: "reference";
      id: "neutral_grey" | "chrome";
      color: string;
      roughness: number;
      metalness: number;
      row: LookdevRow;
      position: [number, number, number];
    };

const TOP_ROW: readonly SemanticMaterialId[] = [
  "lim_wood",
  "lime_plaster",
  "terracotta_tile",
  "limestone",
  "brick_tread",
];

const BOTTOM_ROW: readonly (
  | SemanticMaterialId
  | "neutral_grey"
  | "chrome"
)[] = ["glazed_green", "pond_water", "neutral_grey", "chrome"];

function rowX(index: number, count: number): number {
  return (index - (count - 1) / 2) * LOOKDEV_COLUMN_SPACING;
}

const ROW_BOTTOM_Y = LOOKDEV_FLOOR_Y + LOOKDEV_SPHERE_RADIUS;
const ROW_TOP_Y = ROW_BOTTOM_Y + LOOKDEV_ROW_GAP;

function topRowSpecs(): LookdevSphereSpec[] {
  return TOP_ROW.map((id, index) => ({
    kind: "heritage" as const,
    id,
    row: "top" as const,
    position: [rowX(index, TOP_ROW.length), ROW_TOP_Y, 0],
  }));
}

function bottomRowSpecs(): LookdevSphereSpec[] {
  return BOTTOM_ROW.map((id, index): LookdevSphereSpec => {
    const position: [number, number, number] = [
      rowX(index, BOTTOM_ROW.length),
      ROW_BOTTOM_Y,
      0,
    ];
    if (id === "neutral_grey" || id === "chrome") {
      const reference = id === "neutral_grey" ? LOOKDEV_NEUTRAL_GREY : LOOKDEV_CHROME;
      return { kind: "reference", id, ...reference, row: "bottom", position };
    }
    return { kind: "heritage", id, row: "bottom", position };
  });
}

/** The nine calibration spheres, top row first. */
export const LOOKDEV_SPHERES: readonly LookdevSphereSpec[] = [
  ...topRowSpecs(),
  ...bottomRowSpecs(),
];

/** Lookdev lab scene subtree: neutral paper floor and nine spheres. */
export function LookdevScene(): JSX.Element {
  const gl = useThree((state) => state.gl);

  const sphereGeometry = useMemo(
    () =>
      new THREE.SphereGeometry(
        LOOKDEV_SPHERE_RADIUS,
        LOOKDEV_SPHERE_SEGMENTS[0],
        LOOKDEV_SPHERE_SEGMENTS[1],
      ),
    [],
  );
  const floorMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        name: "lookdev-floor",
        color: new THREE.Color(LOOKDEV_FLOOR_COLOR),
        roughness: 0.95,
        metalness: 0,
      }),
    [],
  );
  const referenceMaterials = useMemo(
    () => ({
      neutral_grey: new THREE.MeshStandardMaterial({
        name: "lookdev-neutral-grey",
        color: new THREE.Color(LOOKDEV_NEUTRAL_GREY.color),
        roughness: LOOKDEV_NEUTRAL_GREY.roughness,
        metalness: LOOKDEV_NEUTRAL_GREY.metalness,
      }),
      chrome: new THREE.MeshStandardMaterial({
        name: "lookdev-chrome",
        color: new THREE.Color(LOOKDEV_CHROME.color),
        roughness: LOOKDEV_CHROME.roughness,
        metalness: LOOKDEV_CHROME.metalness,
      }),
    }),
    [],
  );

  useEffect(() => {
    return () => {
      sphereGeometry.dispose();
      floorMaterial.dispose();
      referenceMaterials.neutral_grey.dispose();
      referenceMaterials.chrome.dispose();
    };
  }, [sphereGeometry, floorMaterial, referenceMaterials]);

  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
    window.__timberModelsReady = true;
  }, [gl]);

  return (
    <group name="lookdev-lab">
      <mesh
        name="lookdev-floor"
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, LOOKDEV_FLOOR_Y, 0]}
        material={floorMaterial}
        receiveShadow
      >
        <planeGeometry args={[LOOKDEV_FLOOR_SIZE[0], LOOKDEV_FLOOR_SIZE[1]]} />
      </mesh>
      {LOOKDEV_SPHERES.map((spec) => (
        <mesh
          key={`${spec.row}-${spec.id}`}
          name={`lookdev-${spec.id}`}
          geometry={sphereGeometry}
          position={spec.position}
          material={
            spec.kind === "heritage"
              ? heritageMaterial(spec.id)
              : referenceMaterials[spec.id]
          }
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}
