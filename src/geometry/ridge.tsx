"use client";

import type {} from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { getBuilding } from "@/lib/data/load";
import { material } from "./materials";
import { alignPlanarUV } from "./uv";
import { ridgeOrnamentSpec, roofSpec } from "./roofCurve";

/** Thickness of the extruded flame aureole and dragon silhouettes. */
export const ORNAMENT_EXTRUDE_DEPTH = 0.12;

/**
 * One multi-tongue flame aureole silhouette: a tall central tongue with two
 * lower side tongues curling up and outward, drawn as a single outline so the
 * tongues never overlap into a blob. Bottom at (0, 0), peak at (0, height),
 * half-width `halfWidth`.
 */
function buildFlameAureoleGeometry(
  halfWidth: number,
  height: number,
): THREE.ExtrudeGeometry {
  const w = halfWidth;
  const h = height;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(w * 0.42, h * 0.02, w * 0.62, h * 0.16);
  shape.quadraticCurveTo(w * 1.02, h * 0.3, w * 0.94, h * 0.52);
  shape.quadraticCurveTo(w * 0.88, h * 0.7, w * 0.66, h * 0.7);
  shape.quadraticCurveTo(w * 0.52, h * 0.68, w * 0.46, h * 0.5);
  shape.quadraticCurveTo(w * 0.34, h * 0.78, w * 0.16, h * 0.9);
  shape.quadraticCurveTo(w * 0.08, h * 0.97, 0, h);
  shape.quadraticCurveTo(-w * 0.08, h * 0.97, -w * 0.16, h * 0.9);
  shape.quadraticCurveTo(-w * 0.34, h * 0.78, -w * 0.46, h * 0.5);
  shape.quadraticCurveTo(-w * 0.52, h * 0.68, -w * 0.66, h * 0.7);
  shape.quadraticCurveTo(-w * 0.88, h * 0.7, -w * 0.94, h * 0.52);
  shape.quadraticCurveTo(-w * 1.02, h * 0.3, -w * 0.62, h * 0.16);
  shape.quadraticCurveTo(-w * 0.42, h * 0.02, 0, 0);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: ORNAMENT_EXTRUDE_DEPTH,
    bevelEnabled: false,
    curveSegments: 10,
    steps: 1,
  });
  geometry.translate(0, 0, -ORNAMENT_EXTRUDE_DEPTH / 2);
  return alignPlanarUV(geometry);
}

/**
 * A stylised dragon in unit local coordinates: head at x = 0 facing +x
 * (inward along the ridge), serpentine body and scroll trailing to x = 1,
 * rising to y = 1 at the horn crest. The head/crest sits at the ridge end.
 * UVs are remapped to metres using the mesh scale.
 */
function buildDragonGeometry(
  scaleX: number,
  scaleY: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.42, 0.72); // snout tip
  shape.quadraticCurveTo(0.32, 0.92, 0.16, 0.94); // forehead
  shape.lineTo(0.04, 1); // horn tip
  shape.quadraticCurveTo(0.14, 0.84, 0.02, 0.78); // back of head
  shape.quadraticCurveTo(-0.01, 0.6, 0.1, 0.54); // neck
  shape.quadraticCurveTo(0.24, 0.58, 0.38, 0.5); // body hump 1
  shape.quadraticCurveTo(0.52, 0.42, 0.64, 0.48); // hump 2
  shape.quadraticCurveTo(0.78, 0.56, 0.9, 0.42); // hump 3
  shape.quadraticCurveTo(1, 0.3, 0.94, 0.18); // tail curl outer
  shape.quadraticCurveTo(0.86, 0.08, 0.78, 0.18); // scroll inner
  shape.quadraticCurveTo(0.86, 0.24, 0.82, 0.32); // curl tip
  shape.quadraticCurveTo(0.7, 0.28, 0.58, 0.2); // belly back
  shape.quadraticCurveTo(0.4, 0.1, 0.22, 0.22); // belly
  shape.quadraticCurveTo(0.1, 0.3, 0.16, 0.42); // jaw
  shape.quadraticCurveTo(0.28, 0.5, 0.38, 0.56); // lower jaw
  shape.quadraticCurveTo(0.44, 0.62, 0.42, 0.72); // close snout
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: ORNAMENT_EXTRUDE_DEPTH,
    bevelEnabled: false,
    curveSegments: 10,
    steps: 1,
  });
  geometry.translate(0, 0, -ORNAMENT_EXTRUDE_DEPTH / 2);
  return alignPlanarUV(geometry, undefined, scaleX, scaleY);
}

/** Lưỡng long chầu nguyệt: two dragons facing a flaming moon at the ridge. */
export function RidgeOrnament() {
  const spec = useMemo(() => roofSpec(getBuilding()), []);
  const ornament = useMemo(() => ridgeOrnamentSpec(spec), [spec]);
  const aureole = useMemo(
    () =>
      buildFlameAureoleGeometry(
        ornament.flameHalfWidth,
        ornament.flameHeight,
      ),
    [ornament],
  );
  const dragon = useMemo(
    () =>
      buildDragonGeometry(ornament.dragonScaleX, ornament.dragonScaleY),
    [ornament],
  );
  const plaster = material("plasteredBrick");
  const dragonPlaster = material("dragonPlaster");
  const paintedRed = material("paintedRed");
  const dragonScale: [number, number, number] = [
    ornament.dragonScaleX,
    ornament.dragonScaleY,
    1,
  ];
  const flameZ = 0;
  const moonZ = 0;

  useEffect(() => {
    return () => {
      aureole.dispose();
      dragon.dispose();
    };
  }, [aureole, dragon]);

  return (
    <group name="ridgeOrnament">
      {/* Central flaming moon: reddish disc inside one plaster flame aureole. */}
      <mesh
        geometry={aureole}
        material={plaster}
        position={[0, ornament.dragonBaseY, flameZ]}
        castShadow
      />
      <mesh
        material={paintedRed}
        position={[0, ornament.moonCenterY, moonZ]}
        rotation={[Math.PI / 2, 0, 0]}
        castShadow
      >
        <cylinderGeometry
          args={[
            ornament.moonOuter,
            ornament.moonOuter,
            ORNAMENT_EXTRUDE_DEPTH + 0.02,
            24,
          ]}
        />
      </mesh>

      {/* Two grey-plaster dragons, heads at the ridge ends facing the moon. */}
      <mesh
        geometry={dragon}
        material={dragonPlaster}
        position={[-ornament.dragonBaseX, ornament.dragonBaseY, 0]}
        scale={dragonScale}
        castShadow
      />
      <mesh
        geometry={dragon}
        material={dragonPlaster}
        position={[ornament.dragonBaseX, ornament.dragonBaseY, 0]}
        rotation={[0, Math.PI, 0]}
        scale={dragonScale}
        castShadow
      />
    </group>
  );
}
