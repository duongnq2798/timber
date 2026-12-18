"use client";

/*
 * Detail visibility is driven from the frame loop off the store's build
 * progress, and the loaded maps get their colour space and wrapping set in
 * place; the React Compiler's immutability rule does not model these live
 * three.js mutations, so it is disabled here.
 */
/* eslint-disable react-hooks/immutability */

import { useGLTF, useTexture } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type JSX,
  type RefObject,
} from "react";
import * as THREE from "three";
import type { Group } from "three";
import { heritageDecorRendered } from "@/geometry/heritageDecor";
import { heritageMaterial } from "@/geometry/heritageMaterials";
import {
  CAU_DOI,
  GALLERY_FRIEZE,
  HOANH_PHI,
  KVC_DAU_DAO_MODEL_URL,
  KVC_DETAIL_HOSTS,
  KVC_DETAILS_MONUMENT_ID,
  LANTERN,
  PILLAR_RELIEF,
  cauDoiPlacements,
  galleryFriezeMatrices,
  hoanhPhiPlacements,
  kvcDauDaoMatrices,
  kvcDetailTextureUrl,
  lanternLayout,
  pillarReliefMatrices,
  type KvcDetailGroup,
} from "@/geometry/kvcDetails";
import { scultaModelRotationY } from "@/geometry/scultaAssets";
import { useTimber, type ViewMode } from "@/lib/store";
import {
  getAssemblyForMonument,
  getStage,
  partLanded,
  type StageId,
} from "./assembly";

const LACQUER_DARK = "#3E0F0D";
const LACQUER_ROUGHNESS = 0.45;
const BRASS = "#9C7A3C";
const SILK = "#F2D79A";
const SILK_GLOW = "#E2AE52";
const SILK_GLOW_INTENSITY = 0.28;
const GOLD_GLOW = "#C89B32";
const GOLD_GLOW_INTENSITY = 0.28;

/** Index of the +Z face in a BoxGeometry's material groups. */
const BOX_FRONT_FACE = 4;

/**
 * Whether one detail group shows: always in overview, never in explode
 * (its host part lifts away), and in build once the host part has landed.
 */
export function kvcDetailVisible(
  group: KvcDetailGroup,
  mode: ViewMode,
  buildProgress: number,
): boolean {
  if (mode === "explode") {
    return false;
  }
  if (mode !== "build") {
    return true;
  }
  const assembly = getAssemblyForMonument(KVC_DETAILS_MONUMENT_ID);
  const host = KVC_DETAIL_HOSTS[group];
  const stageId = (assembly.partStage as Record<string, StageId | undefined>)[host];
  if (stageId === undefined) {
    throw new Error(`Khuê Văn Các assembly has no stage for detail host part "${host}"`);
  }
  const stage = getStage(stageId, assembly);
  return partLanded(buildProgress, stage, assembly);
}

declare global {
  interface Window {
    /** True once the Khuê Văn Các detail maps have loaded and mounted. */
    __timberDecorReady?: boolean;
  }
}

function DetailsReady(): null {
  const gl = useThree((state) => state.gl);
  useEffect(() => {
    window.__timberDecorReady = true;
    gl.shadowMap.needsUpdate = true;
    return () => {
      window.__timberDecorReady = false;
    };
  }, [gl]);
  return null;
}

type DetailMaps = Record<
  | "reliefAlbedo"
  | "reliefNormal"
  | "reliefRoughness"
  | "friezeAlbedo"
  | "friezeNormal"
  | "friezeRoughness"
  | "plaqueAlbedo"
  | "plaqueNormal"
  | "plaqueRoughness"
  | "plaqueEmissive"
  | "leftAlbedo"
  | "leftNormal"
  | "leftEmissive"
  | "rightAlbedo"
  | "rightNormal"
  | "rightEmissive"
  | "sideLeftAlbedo"
  | "sideLeftNormal"
  | "sideLeftEmissive"
  | "sideRightAlbedo"
  | "sideRightNormal"
  | "sideRightEmissive",
  THREE.Texture
>;

const DETAIL_MAP_URLS: Record<keyof DetailMaps, string> = {
  reliefAlbedo: kvcDetailTextureUrl("pillarRelief", "albedo"),
  reliefNormal: kvcDetailTextureUrl("pillarRelief", "normal"),
  reliefRoughness: kvcDetailTextureUrl("pillarRelief", "roughness"),
  friezeAlbedo: kvcDetailTextureUrl("galleryFrieze", "albedo"),
  friezeNormal: kvcDetailTextureUrl("galleryFrieze", "normal"),
  friezeRoughness: kvcDetailTextureUrl("galleryFrieze", "roughness"),
  plaqueAlbedo: kvcDetailTextureUrl("hoanhPhi", "albedo"),
  plaqueNormal: kvcDetailTextureUrl("hoanhPhi", "normal"),
  plaqueRoughness: kvcDetailTextureUrl("hoanhPhi", "roughness"),
  plaqueEmissive: kvcDetailTextureUrl("hoanhPhi", "emissive"),
  leftAlbedo: kvcDetailTextureUrl("cauDoiLeft", "albedo"),
  leftNormal: kvcDetailTextureUrl("cauDoiLeft", "normal"),
  leftEmissive: kvcDetailTextureUrl("cauDoiLeft", "emissive"),
  rightAlbedo: kvcDetailTextureUrl("cauDoiRight", "albedo"),
  rightNormal: kvcDetailTextureUrl("cauDoiRight", "normal"),
  rightEmissive: kvcDetailTextureUrl("cauDoiRight", "emissive"),
  sideLeftAlbedo: kvcDetailTextureUrl("cauDoiSideLeft", "albedo"),
  sideLeftNormal: kvcDetailTextureUrl("cauDoiSideLeft", "normal"),
  sideLeftEmissive: kvcDetailTextureUrl("cauDoiSideLeft", "emissive"),
  sideRightAlbedo: kvcDetailTextureUrl("cauDoiSideRight", "albedo"),
  sideRightNormal: kvcDetailTextureUrl("cauDoiSideRight", "normal"),
  sideRightEmissive: kvcDetailTextureUrl("cauDoiSideRight", "emissive"),
};

const ALBEDO_KEYS = new Set<keyof DetailMaps>([
  "reliefAlbedo",
  "friezeAlbedo",
  "plaqueAlbedo",
  "plaqueEmissive",
  "leftAlbedo",
  "leftEmissive",
  "rightAlbedo",
  "rightEmissive",
  "sideLeftAlbedo",
  "sideLeftEmissive",
  "sideRightAlbedo",
  "sideRightEmissive",
]);

const FRIEZE_KEYS = new Set<keyof DetailMaps>([
  "friezeAlbedo",
  "friezeNormal",
  "friezeRoughness",
]);

/** Load every detail map (suspends) and set colour space and wrapping. */
function useDetailMaps(): DetailMaps {
  const maps = useTexture(DETAIL_MAP_URLS) as DetailMaps;
  useMemo(() => {
    for (const key of Object.keys(maps) as (keyof DetailMaps)[]) {
      const texture = maps[key];
      texture.colorSpace = ALBEDO_KEYS.has(key)
        ? THREE.SRGBColorSpace
        : THREE.NoColorSpace;
      texture.anisotropy = 8;
      if (FRIEZE_KEYS.has(key)) {
        texture.wrapS = THREE.RepeatWrapping;
        texture.repeat.set(GALLERY_FRIEZE.repeatU, 1);
      }
      texture.needsUpdate = true;
    }
  }, [maps]);
  return maps;
}

/**
 * Memoise a three.js resource on one input and dispose it when the input
 * changes or the component unmounts.
 */
function useDisposable<T extends { dispose(): void }>(factory: () => T, input: unknown): T {
  // The factory reads only `input`, so it is the one dependency.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => factory(), [input]);
  useEffect(() => () => value.dispose(), [value]);
  return value;
}

/** One InstancedMesh of planes, matrices set once on mount. */
function InstancedPlanes({
  matrices,
  width,
  height,
  material,
  name,
}: {
  matrices: THREE.Matrix4[];
  width: number;
  height: number;
  material: THREE.Material;
  name: string;
}): JSX.Element {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useDisposable(() => new THREE.PlaneGeometry(width, height), `${width}x${height}`);
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (mesh === null) {
      return;
    }
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [matrices]);
  return (
    <instancedMesh
      ref={meshRef}
      name={name}
      args={[geometry, material, matrices.length]}
      castShadow={false}
      receiveShadow
      userData={{ noMerge: true }}
    />
  );
}

/** Box board whose +Z face carries the map and the rest dark lacquer. */
function useBoardMaterials(
  front: THREE.MeshStandardMaterial,
  lacquer: THREE.MeshStandardMaterial,
): THREE.Material[] {
  return useMemo(() => {
    const faces: THREE.Material[] = Array.from({ length: 6 }, () => lacquer);
    faces[BOX_FRONT_FACE] = front;
    return faces;
  }, [front, lacquer]);
}

function HoanhPhi({
  maps,
  lacquer,
  groupRef,
}: {
  maps: DetailMaps;
  lacquer: THREE.MeshStandardMaterial;
  groupRef: RefObject<Group | null>;
}): JSX.Element {
  const front = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        name: "kvc-hoanh-phi",
        map: maps.plaqueAlbedo,
        normalMap: maps.plaqueNormal,
        roughnessMap: maps.plaqueRoughness,
        emissiveMap: maps.plaqueEmissive,
        emissive: GOLD_GLOW,
        emissiveIntensity: GOLD_GLOW_INTENSITY,
        roughness: 1,
        metalness: 0.25,
      }),
    maps,
  );
  const faces = useBoardMaterials(front, lacquer);
  return (
    <group ref={groupRef} name="kvc-hoanh-phi">
      {hoanhPhiPlacements().map((placement, index) => (
        <group key={index} position={placement.position} rotation={[0, placement.yaw, 0]}>
          <group rotation={[placement.tilt, 0, 0]}>
            <mesh material={faces} castShadow={false} receiveShadow userData={{ noMerge: true }}>
              <boxGeometry args={[HOANH_PHI.width, HOANH_PHI.height, HOANH_PHI.depth]} />
            </mesh>
            <mesh
              position={[0, 0, -(HOANH_PHI.depth + HOANH_PHI.frameDepth) / 2 + 0.01]}
              material={lacquer}
              castShadow={false}
              receiveShadow
              userData={{ noMerge: true }}
            >
              <boxGeometry
                args={[HOANH_PHI.frameWidth, HOANH_PHI.frameHeight, HOANH_PHI.frameDepth]}
              />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
}

type CoupletMaps = {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  emissive: THREE.Texture;
};

/** One gold-on-lacquer couplet material from a map set. */
function useCoupletMaterial(
  name: string,
  maps: CoupletMaps,
  key: unknown,
): THREE.MeshStandardMaterial {
  return useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        name,
        map: maps.albedo,
        normalMap: maps.normal,
        emissiveMap: maps.emissive,
        emissive: GOLD_GLOW,
        emissiveIntensity: GOLD_GLOW_INTENSITY,
        roughness: 0.38,
        metalness: 0.2,
      }),
    key,
  );
}

function CauDoi({
  maps,
  lacquer,
  groupRef,
}: {
  maps: DetailMaps;
  lacquer: THREE.MeshStandardMaterial;
  groupRef: RefObject<Group | null>;
}): JSX.Element {
  const left = useCoupletMaterial(
    "kvc-cau-doi-left",
    { albedo: maps.leftAlbedo, normal: maps.leftNormal, emissive: maps.leftEmissive },
    maps,
  );
  const right = useCoupletMaterial(
    "kvc-cau-doi-right",
    { albedo: maps.rightAlbedo, normal: maps.rightNormal, emissive: maps.rightEmissive },
    maps,
  );
  const sideLeft = useCoupletMaterial(
    "kvc-cau-doi-side-left",
    { albedo: maps.sideLeftAlbedo, normal: maps.sideLeftNormal, emissive: maps.sideLeftEmissive },
    maps,
  );
  const sideRight = useCoupletMaterial(
    "kvc-cau-doi-side-right",
    {
      albedo: maps.sideRightAlbedo,
      normal: maps.sideRightNormal,
      emissive: maps.sideRightEmissive,
    },
    maps,
  );
  const faces: Record<string, THREE.Material[]> = {
    left: useBoardMaterials(left, lacquer),
    right: useBoardMaterials(right, lacquer),
    sideLeft: useBoardMaterials(sideLeft, lacquer),
    sideRight: useBoardMaterials(sideRight, lacquer),
  };
  return (
    <group ref={groupRef} name="kvc-cau-doi">
      {cauDoiPlacements().map((placement, index) => (
        <mesh
          key={index}
          position={placement.position}
          rotation={[0, placement.yaw, 0]}
          material={faces[placement.line]}
          castShadow={false}
          receiveShadow
          userData={{ noMerge: true }}
        >
          <boxGeometry args={[CAU_DOI.width, CAU_DOI.height, CAU_DOI.depth]} />
        </mesh>
      ))}
    </group>
  );
}

/** Hexagonal lantern: brass rod, lacquered caps and ribs, glowing silk. */
function Lantern({
  lacquer,
  groupRef,
}: {
  lacquer: THREE.MeshStandardMaterial;
  groupRef: RefObject<Group | null>;
}): JSX.Element {
  const layout = useMemo(() => lanternLayout(), []);
  const silk = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        name: "kvc-lantern-silk",
        color: SILK,
        emissive: SILK_GLOW,
        emissiveIntensity: SILK_GLOW_INTENSITY,
        roughness: 0.8,
        side: THREE.DoubleSide,
      }),
    null,
  );
  const brass = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        name: "kvc-lantern-brass",
        color: BRASS,
        roughness: 0.35,
        metalness: 0.8,
      }),
    null,
  );
  const ribMatrices = useMemo(
    () =>
      layout.ribs.map((rib) =>
        new THREE.Matrix4().makeTranslation(rib[0], rib[1], rib[2]),
      ),
    [layout],
  );
  const ribRef = useRef<THREE.InstancedMesh>(null);
  const ribGeometry = useDisposable(
    () => new THREE.BoxGeometry(0.018, layout.bodyHeight + 0.01, 0.018),
    layout,
  );
  useLayoutEffect(() => {
    const mesh = ribRef.current;
    if (mesh === null) {
      return;
    }
    ribMatrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [ribMatrices]);

  const [, cy] = layout.centre;
  const capY = layout.bodyHeight / 2 + layout.capHeight / 2;
  const rodLength = layout.rodTopY - layout.rodBottomY;
  const shared = { castShadow: false, receiveShadow: false, userData: { noMerge: true } };
  return (
    <group ref={groupRef} name="kvc-lantern">
      <mesh position={[0, layout.rodBottomY + rodLength / 2, 0]} material={brass} {...shared}>
        <cylinderGeometry args={[0.008, 0.008, rodLength, 8]} />
      </mesh>
      <group position={[0, cy, 0]}>
        <mesh material={silk} {...shared}>
          <cylinderGeometry
            args={[LANTERN.radius, LANTERN.radius, layout.bodyHeight, LANTERN.sides, 1, true]}
          />
        </mesh>
        <mesh position={[0, capY, 0]} material={lacquer} {...shared}>
          <cylinderGeometry
            args={[0.05, LANTERN.radius + 0.025, layout.capHeight, LANTERN.sides]}
          />
        </mesh>
        <mesh position={[0, -capY, 0]} material={lacquer} {...shared}>
          <cylinderGeometry
            args={[LANTERN.radius + 0.025, 0.04, layout.capHeight, LANTERN.sides]}
          />
        </mesh>
      </group>
      <instancedMesh
        ref={ribRef}
        args={[ribGeometry, lacquer, ribMatrices.length]}
        castShadow={false}
        userData={{ noMerge: true }}
      />
    </group>
  );
}

/**
 * One InstancedMesh of the sculpted đầu đao finial on all 8 roof corners.
 * In build mode each corner waits for its own roof tier (lowerRoof/upperRoof)
 * by zeroing the matrix of the instances whose tier has not landed yet.
 */
function DauDaoFinials({
  groupRef,
}: {
  groupRef: RefObject<Group | null>;
}): JSX.Element {
  const gltf = useGLTF(KVC_DAU_DAO_MODEL_URL);
  const material = heritageMaterial("lime_plaster", KVC_DETAILS_MONUMENT_ID);
  const geometry = useMemo(() => {
    const meshes: THREE.Mesh[] = [];
    gltf.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (meshes.length === 0 && mesh.isMesh) {
        meshes.push(mesh);
      }
    });
    const mesh = meshes[0];
    if (mesh === undefined) {
      throw new Error("dauDao.glb contains no mesh");
    }
    // The quantized GLB stores normalized positions under a node transform,
    // so bake the node's world matrix into the instanced geometry.
    mesh.updateWorldMatrix(true, false);
    return mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  }, [gltf]);
  const matrices = useMemo(() => kvcDauDaoMatrices(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const maskRef = useRef(-1);
  const zeroRef = useRef(new THREE.Matrix4().makeScale(0, 0, 0));

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (mesh === null) {
      return;
    }
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [matrices]);

  useFrame(() => {
    const mesh = meshRef.current;
    const group = groupRef.current;
    if (mesh === null || group === null) {
      return;
    }
    const { mode, buildProgress } = useTimber.getState();
    const lower = kvcDetailVisible("dauDaoLower", mode, buildProgress);
    const upper = kvcDetailVisible("dauDaoUpper", mode, buildProgress);
    group.visible = lower || upper;
    let mask = 0;
    if (lower) mask |= 0b00001111;
    if (upper) mask |= 0b11110000;
    if (mask === maskRef.current) {
      return;
    }
    maskRef.current = mask;
    const zero = zeroRef.current;
    matrices.forEach((matrix, index) => {
      mesh.setMatrixAt(index, mask & (1 << index) ? matrix : zero);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group ref={groupRef} name="kvc-dau-dao">
      <instancedMesh
        ref={meshRef}
        name="kvc-dau-dao-finials"
        args={[geometry, material, matrices.length]}
        castShadow={false}
        receiveShadow
        userData={{ noMerge: true }}
      />
    </group>
  );
}

/** The five Stage 6.5 details, once their maps have loaded. */
function KvcDetailsScene(): JSX.Element {
  const maps = useDetailMaps();
  const pillarReliefsRef = useRef<Group>(null);
  const galleryFriezeRef = useRef<Group>(null);
  const hoanhPhiRef = useRef<Group>(null);
  const cauDoiRef = useRef<Group>(null);
  const lanternRef = useRef<Group>(null);
  const dauDaoRef = useRef<Group>(null);

  useFrame(() => {
    const { mode, buildProgress } = useTimber.getState();
    const groups: [KvcDetailGroup, Group | null][] = [
      ["pillarReliefs", pillarReliefsRef.current],
      ["galleryFrieze", galleryFriezeRef.current],
      ["hoanhPhi", hoanhPhiRef.current],
      ["cauDoi", cauDoiRef.current],
      ["lantern", lanternRef.current],
    ];
    for (const [id, group] of groups) {
      if (group !== null) {
        group.visible = kvcDetailVisible(id, mode, buildProgress);
      }
    }
  });

  const relief = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        name: "kvc-pillar-relief",
        map: maps.reliefAlbedo,
        normalMap: maps.reliefNormal,
        roughnessMap: maps.reliefRoughness,
        roughness: 1,
        metalness: 0,
      }),
    maps,
  );
  const frieze = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        name: "kvc-gallery-frieze",
        map: maps.friezeAlbedo,
        normalMap: maps.friezeNormal,
        roughnessMap: maps.friezeRoughness,
        roughness: 1,
        metalness: 0.15,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
      }),
    maps,
  );
  const lacquer = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        name: "kvc-lacquer-dark",
        color: LACQUER_DARK,
        roughness: LACQUER_ROUGHNESS,
        metalness: 0,
      }),
    null,
  );
  const reliefMatrices = useMemo(() => pillarReliefMatrices(), []);
  const friezeMatrices = useMemo(() => galleryFriezeMatrices(), []);

  return (
    <>
      <DetailsReady />
      <group ref={pillarReliefsRef} name="kvc-pillar-reliefs">
        <InstancedPlanes
          name="kvc-pillar-relief-panels"
          matrices={reliefMatrices}
          width={PILLAR_RELIEF.width}
          height={PILLAR_RELIEF.height}
          material={relief}
        />
      </group>
      <group ref={galleryFriezeRef} name="kvc-gallery-frieze">
        <InstancedPlanes
          name="kvc-gallery-frieze-strips"
          matrices={friezeMatrices}
          width={GALLERY_FRIEZE.width}
          height={GALLERY_FRIEZE.height}
          material={frieze}
        />
      </group>
      <HoanhPhi maps={maps} lacquer={lacquer} groupRef={hoanhPhiRef} />
      <CauDoi maps={maps} lacquer={lacquer} groupRef={cauDoiRef} />
      <Lantern lacquer={lacquer} groupRef={lanternRef} />
      <DauDaoFinials groupRef={dauDaoRef} />
    </>
  );
}

/**
 * Stage 6.5 component details of Khuê Văn Các (carved pillar reliefs, hoành
 * phi, câu đối, pierced gallery frieze, hanging lantern). Mounted only in the
 * `Hoàn thiện` finish of Khuê Văn Các and never under provenance shading;
 * `Mộc bản` and `Vật liệu` never load the maps. It shares the Sculta parts'
 * rotation so every placement uses the CAD frame.
 */
export function KhueVanCacDetails(): JSX.Element | null {
  const finish = useTimber((state) => state.finish);
  const shading = useTimber((state) => state.shading);
  const monumentId = useTimber((state) => state.monumentId);
  if (monumentId !== KVC_DETAILS_MONUMENT_ID || !heritageDecorRendered(finish, shading)) {
    return null;
  }
  return (
    <group
      name="khue-van-cac-details"
      rotation={[0, scultaModelRotationY(KVC_DETAILS_MONUMENT_ID), 0]}
    >
      <KvcDetailsScene />
    </group>
  );
}
