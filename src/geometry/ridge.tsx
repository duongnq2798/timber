"use client";

import type {} from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { getBuilding } from "@/lib/data/load";
import { material } from "./materials";
import { ridgeOrnamentSpec, roofSpec } from "./roofCurve";

/** A pointed flame tongue outline, bottom at (0, 0), tip at (0, height). */
function buildFlameGeometry(width: number, height: number): THREE.ExtrudeGeometry {
  const w = width / 2;
  const h = height;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(w * 1.1, h * 0.28, w * 0.7, h * 0.58);
  shape.quadraticCurveTo(w * 0.35, h * 0.85, 0, h);
  shape.quadraticCurveTo(-w * 0.35, h * 0.85, -w * 0.7, h * 0.58);
  shape.quadraticCurveTo(-w * 1.1, h * 0.28, 0, 0);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.05,
    bevelEnabled: false,
    curveSegments: 8,
    steps: 1,
  });
  geometry.translate(0, 0, -0.025);
  return geometry;
}

/**
 * A stylised dragon in unit local coordinates: head at x = 0 facing +x
 * (inward along the ridge), serpentine body and scroll trailing to x = 1,
 * rising to y = 1 at the horn crest. The head/crest sits at the ridge end.
 */
function buildDragonGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.34, 0.72); // snout tip
  shape.quadraticCurveTo(0.26, 0.9, 0.14, 0.92); // forehead
  shape.lineTo(0.06, 1); // horn tip
  shape.quadraticCurveTo(0.12, 0.82, 0.02, 0.78); // back of head
  shape.quadraticCurveTo(0, 0.62, 0.1, 0.56); // neck
  shape.quadraticCurveTo(0.24, 0.6, 0.38, 0.52); // body hump 1
  shape.quadraticCurveTo(0.52, 0.44, 0.64, 0.5); // hump 2
  shape.quadraticCurveTo(0.78, 0.58, 0.9, 0.44); // hump 3
  shape.quadraticCurveTo(1, 0.32, 0.94, 0.2); // tail curl outer
  shape.quadraticCurveTo(0.86, 0.1, 0.78, 0.2); // scroll inner
  shape.quadraticCurveTo(0.86, 0.26, 0.82, 0.34); // curl tip
  shape.quadraticCurveTo(0.7, 0.3, 0.58, 0.22); // belly back
  shape.quadraticCurveTo(0.4, 0.12, 0.22, 0.24); // belly
  shape.quadraticCurveTo(0.1, 0.32, 0.16, 0.44); // jaw
  shape.quadraticCurveTo(0.26, 0.5, 0.34, 0.56); // lower jaw
  shape.quadraticCurveTo(0.38, 0.62, 0.34, 0.72); // close snout
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.06,
    bevelEnabled: false,
    curveSegments: 8,
    steps: 1,
  });
  geometry.translate(0, 0, -0.03);
  return geometry;
}

/** Lưỡng long chầu nguyệt: two dragons facing a flaming moon at the ridge. */
export function RidgeOrnament() {
  const spec = useMemo(() => roofSpec(getBuilding()), []);
  const ornament = useMemo(() => ridgeOrnamentSpec(spec), [spec]);
  const centralFlame = useMemo(
    () =>
      buildFlameGeometry(
        ornament.flameHalfWidth,
        ornament.flameHeight,
      ),
    [ornament],
  );
  const sideFlame = useMemo(
    () =>
      buildFlameGeometry(
        ornament.flameHalfWidth * 0.7,
        ornament.flameHeight * 0.7,
      ),
    [ornament],
  );
  const dragon = useMemo(() => buildDragonGeometry(), []);
  const plaster = material("plasteredBrick");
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
      centralFlame.dispose();
      sideFlame.dispose();
      dragon.dispose();
    };
  }, [centralFlame, sideFlame, dragon]);

  return (
    <group name="ridgeOrnament">
      {/* Central flaming moon: reddish disc inside a plaster flame aureole. */}
      <mesh
        geometry={centralFlame}
        material={plaster}
        position={[0, ornament.dragonBaseY, flameZ]}
        castShadow
      />
      <mesh
        geometry={sideFlame}
        material={plaster}
        position={[
          ornament.flameHalfWidth * 0.55,
          ornament.dragonBaseY,
          flameZ,
        ]}
        castShadow
      />
      <mesh
        geometry={sideFlame}
        material={plaster}
        position={[
          -ornament.flameHalfWidth * 0.55,
          ornament.dragonBaseY,
          flameZ,
        ]}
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
            0.1,
            24,
          ]}
        />
      </mesh>

      {/* Two plaster dragons, heads at the ridge ends facing the moon. */}
      <mesh
        geometry={dragon}
        material={plaster}
        position={[-ornament.dragonBaseX, ornament.dragonBaseY, 0]}
        scale={dragonScale}
        castShadow
      />
      <mesh
        geometry={dragon}
        material={plaster}
        position={[ornament.dragonBaseX, ornament.dragonBaseY, 0]}
        rotation={[0, Math.PI, 0]}
        scale={dragonScale}
        castShadow
      />
    </group>
  );
}
