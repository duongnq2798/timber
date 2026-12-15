"use client";

import type {} from "@react-three/fiber";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  type JSX,
} from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getBuilding, p } from "@/lib/data/load";
import { SCENE } from "@/lib/theme";
import { useView } from "@/lib/store";
import { dauDaoSpec, roofSpec } from "@/geometry/roofCurve";
import { LOTUS_SEED, lotusLayout, mulberry32 } from "@/geometry/lotus";

/** Twelve hoa đăng drift on the pond. */
export const FLOATING_LANTERN_COUNT = 12;

export type HangingLantern = {
  position: [number, number, number];
  /** Top of the cord the lantern hangs from. */
  anchor: [number, number, number];
  /** Whether this lantern carries one of the four real point lights. */
  pointLight: boolean;
};

export type FloatingLantern = {
  x: number;
  z: number;
  scale: number;
  phase: number;
  drift: number;
  speed: number;
  rotation: number;
};

/** A slice of the store owned by V5c; read defensively so V5a works alone. */
type BuildSlice = { build?: { progress: number } };

/**
 * Hanging lanterns at the four đầu đao tips plus one under the eave at the
 * stair head. The two on the camera side (x > 0) carry real point lights.
 */
export function hangingLanterns(): HangingLantern[] {
  const building = getBuilding();
  const roof = roofSpec(building);
  const pieces = dauDaoSpec(roof);
  const lanterns: HangingLantern[] = pieces.map((piece) => ({
    position: [piece.tip[0] * 1.02, piece.tip[1] - 0.55, piece.tip[2] * 1.02],
    anchor: [piece.tip[0], piece.tip[1] + 0.02, piece.tip[2]],
    pointLight: piece.base[0] > 0,
  }));

  // One under the −z eave, over the stair head.
  const floorTop =
    p(building, "pillar.height") + p(building, "floor.zoneHeight");
  lanterns.push({
    position: [0, floorTop + 1.15, -2.2],
    anchor: [0, roof.eaveY, -2.2],
    pointLight: false,
  });

  return lanterns;
}

/**
 * Twelve hoa đăng placed on distinct lotus pads, each with its own slow drift
 * phase so the pond never looks mechanical. Deterministic for the seed.
 */
export function floatingLanterns(seed: number): FloatingLantern[] {
  const building = getBuilding();
  const side = p(building, "pond.side");
  const { leaves } = lotusLayout(seed, side);
  const random = mulberry32(seed + 4242);
  const lanterns: FloatingLantern[] = [];

  for (let i = 0; i < FLOATING_LANTERN_COUNT; i += 1) {
    const leaf = leaves[Math.floor((i * leaves.length) / FLOATING_LANTERN_COUNT)];
    if (leaf === undefined) {
      continue;
    }
    lanterns.push({
      x: leaf.x,
      z: leaf.z,
      scale: 0.85 + random() * 0.35,
      phase: random() * Math.PI * 2,
      drift: 0.25 + random() * 0.5,
      speed: 0.03 + random() * 0.03,
      rotation: random() * Math.PI * 2,
    });
  }

  return lanterns;
}

/**
 * How lit a lantern is at a given build progress: they fade in one by one as
 * the build crosses 0.95 and are fully lit at 1.
 */
export function lanternLightFactor(
  progress: number,
  index: number,
  total: number,
): number {
  const start = 0.95 + (index / total) * 0.05;
  const end = start + 0.05 / total;
  return Math.max(0, Math.min(1, (progress - start) / (end - start)));
}

function useBuildProgress(): number {
  return useView(
    (state) => (state as unknown as BuildSlice).build?.progress ?? 1,
  );
}

/** A merged lotus-petal ring for the floating candles. */
function buildPetalGeometry(): THREE.BufferGeometry {
  const petals: THREE.BufferGeometry[] = [];
  const count = 8;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    const petal = new THREE.SphereGeometry(0.075, 6, 4);
    petal.scale(0.55, 1.6, 0.28);
    petal.rotateX(Math.PI * 0.32);
    petal.translate(Math.cos(angle) * 0.075, 0.03, Math.sin(angle) * 0.075);
    petal.rotateY(angle);
    petals.push(petal);
  }
  const merged = mergeGeometries(petals, false);
  return merged ?? new THREE.SphereGeometry(0.12, 8, 6);
}

function HangingLanterns(): JSX.Element {
  const lanterns = useMemo(() => hangingLanterns(), []);
  const progress = useBuildProgress();
  const bodies = useRef<THREE.InstancedMesh>(null);
  const cords = useRef<THREE.InstancedMesh>(null);
  const lights = useRef<(THREE.PointLight | null)[]>([]);

  const bodyGeometry = useMemo(
    () => new THREE.SphereGeometry(0.17, 12, 8),
    [],
  );
  const cordGeometry = useMemo(
    () => new THREE.CylinderGeometry(0.006, 0.006, 1, 4),
    [],
  );
  const bodyMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(SCENE.lantern),
        emissive: new THREE.Color(SCENE.lantern),
        emissiveIntensity: 2.4,
        roughness: 0.6,
        metalness: 0,
      }),
    [],
  );
  const cordMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#0A0A0E"),
        roughness: 0.9,
      }),
    [],
  );

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const bodyMesh = bodies.current;
    const cordMesh = cords.current;

    lanterns.forEach((lantern, index) => {
      const factor = lanternLightFactor(progress, index, lanterns.length);
      const [x, y, z] = lantern.position;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.001 + factor * 0.999);
      dummy.updateMatrix();
      bodyMesh?.setMatrixAt(index, dummy.matrix);

      const [ax, ay, az] = lantern.anchor;
      const midY = (ay + y + 0.17) / 2;
      const length = Math.max(0.001, ay - (y + 0.17));
      dummy.position.set((ax + x) / 2, midY, (az + z) / 2);
      dummy.scale.set(1, length, 1);
      dummy.updateMatrix();
      cordMesh?.setMatrixAt(index, dummy.matrix);
    });

    if (bodyMesh !== null) {
      bodyMesh.instanceMatrix.needsUpdate = true;
    }
    if (cordMesh !== null) {
      cordMesh.instanceMatrix.needsUpdate = true;
    }

    let pointIndex = 0;
    lanterns.forEach((lantern, index) => {
      if (!lantern.pointLight) {
        return;
      }
      const light = lights.current[pointIndex];
      pointIndex += 1;
      if (light !== null && light !== undefined) {
        light.intensity =
          8 * lanternLightFactor(progress, index, lanterns.length);
      }
    });
  }, [lanterns, progress]);

  return (
    <group name="hanging-lanterns">
      <instancedMesh
        ref={bodies}
        args={[bodyGeometry, bodyMaterial, lanterns.length]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={cords}
        args={[cordGeometry, cordMaterial, lanterns.length]}
        frustumCulled={false}
      />
      {lanterns
        .filter((lantern) => lantern.pointLight)
        .map((lantern, index) => (
          <pointLight
            key={index}
            ref={(light) => {
              lights.current[index] = light;
            }}
            position={lantern.position}
            color={SCENE.lantern}
            intensity={8}
            distance={10}
            decay={2}
          />
        ))}
    </group>
  );
}

function FloatingLanterns(): JSX.Element {
  const lanterns = useMemo(() => floatingLanterns(LOTUS_SEED), []);
  const progress = useBuildProgress();
  const petals = useRef<THREE.InstancedMesh>(null);
  const cores = useRef<THREE.InstancedMesh>(null);
  const reducedMotion = useRef(false);
  const elapsed = useRef(0);

  useLayoutEffect(() => {
    reducedMotion.current =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const petalGeometry = useMemo(() => buildPetalGeometry(), []);
  const coreGeometry = useMemo(
    () => new THREE.SphereGeometry(0.045, 8, 6),
    [],
  );
  const petalMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#B8556A"),
        emissive: new THREE.Color("#FF6A4A"),
        emissiveIntensity: 0.8,
        roughness: 0.6,
        metalness: 0,
      }),
    [],
  );
  const coreMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(SCENE.lantern),
        emissive: new THREE.Color(SCENE.lantern),
        emissiveIntensity: 3.2,
        roughness: 0.5,
        metalness: 0,
      }),
    [],
  );

  useFrame((_, delta) => {
    if (!reducedMotion.current) {
      elapsed.current += delta;
    }
    const time = elapsed.current;
    const dummy = new THREE.Object3D();

    lanterns.forEach((lantern, index) => {
      const factor = lanternLightFactor(progress, index, lanterns.length);
      const angle = time * lantern.speed + lantern.phase;
      const x = lantern.x + Math.cos(angle) * lantern.drift;
      const z = lantern.z + Math.sin(angle) * lantern.drift * 0.7;
      const y = 0.03 + Math.sin(time * 0.9 + lantern.phase) * 0.012;
      const scale = factor * lantern.scale;

      dummy.position.set(x, y, z);
      dummy.rotation.set(0, lantern.rotation + angle * 0.2, 0);
      dummy.scale.setScalar(Math.max(0.0001, scale));
      dummy.updateMatrix();
      petals.current?.setMatrixAt(index, dummy.matrix);

      dummy.position.set(x, y + 0.09 * lantern.scale, z);
      dummy.scale.setScalar(Math.max(0.0001, scale));
      dummy.updateMatrix();
      cores.current?.setMatrixAt(index, dummy.matrix);
    });

    if (petals.current !== null) {
      petals.current.instanceMatrix.needsUpdate = true;
    }
    if (cores.current !== null) {
      cores.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="hoa-dang">
      <instancedMesh
        ref={petals}
        args={[petalGeometry, petalMaterial, lanterns.length]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={cores}
        args={[coreGeometry, coreMaterial, lanterns.length]}
        frustumCulled={false}
      />
    </group>
  );
}

/** Hanging lanterns and drifting hoa đăng; both fade in at the finale. */
export function Lanterns(): JSX.Element {
  return (
    <>
      <HangingLanterns />
      <FloatingLanterns />
    </>
  );
}
