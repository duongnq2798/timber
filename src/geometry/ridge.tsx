"use client";

import type {} from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { getBuilding } from "@/lib/data/load";
import { material } from "./materials";
import { ridgeOrnamentSpec, roofSpec } from "./roofCurve";

/**
 * The flaming moon disc (mặt nguyệt) that the two dragons face. A spiked,
 * even star reads as the ring of flames around the disc.
 */
function buildMoonGeometry(outer: number, inner: number): THREE.ExtrudeGeometry {
  const spikes = 8;
  const shape = new THREE.Shape();
  for (let i = 0; i < spikes * 2; i += 1) {
    const angle = (i / (spikes * 2)) * Math.PI * 2;
    const radius = i % 2 === 0 ? outer : inner;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) {
      shape.moveTo(x, y);
    } else {
      shape.lineTo(x, y);
    }
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.05,
    bevelEnabled: false,
    curveSegments: 4,
    steps: 1,
  });
}

/** A stylised dragon silhouette facing local +x, tail at the origin. */
function buildDragonGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.02, 0.12, 0.12, 0.2);
  shape.quadraticCurveTo(0.26, 0.3, 0.34, 0.44);
  shape.lineTo(0.3, 0.5);
  shape.quadraticCurveTo(0.36, 0.56, 0.44, 0.5);
  shape.lineTo(0.5, 0.52);
  shape.lineTo(0.46, 0.44);
  shape.quadraticCurveTo(0.36, 0.42, 0.32, 0.34);
  shape.quadraticCurveTo(0.26, 0.22, 0.16, 0.16);
  shape.quadraticCurveTo(0.08, 0.1, 0.06, 0);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    bevelSegments: 1,
    curveSegments: 12,
    steps: 1,
  });
}

/** Lưỡng long chầu nguyệt: two dragons facing a flaming moon at the ridge. */
export function RidgeOrnament() {
  const spec = useMemo(() => roofSpec(getBuilding()), []);
  const ornament = useMemo(() => ridgeOrnamentSpec(spec), [spec]);
  const moon = useMemo(
    () => buildMoonGeometry(ornament.moonOuter, ornament.moonInner),
    [ornament],
  );
  const dragon = useMemo(() => buildDragonGeometry(), []);
  const plaster = material("plasteredBrick");
  const paintedRed = material("paintedRed");
  const dragonScale: [number, number, number] = [
    ornament.dragonScaleX,
    ornament.dragonScaleY,
    ornament.dragonScaleY,
  ];

  return (
    <group name="ridgeOrnament">
      <mesh
        geometry={moon}
        material={paintedRed}
        position={[0, ornament.moonCenterY, -0.025]}
        castShadow
      />
      <mesh
        geometry={dragon}
        material={plaster}
        position={[-ornament.dragonBaseX, ornament.dragonBaseY, -0.025]}
        scale={dragonScale}
        castShadow
      />
      <mesh
        geometry={dragon}
        material={plaster}
        position={[ornament.dragonBaseX, ornament.dragonBaseY, 0.025]}
        rotation={[0, Math.PI, 0]}
        scale={dragonScale}
        castShadow
      />
    </group>
  );
}
