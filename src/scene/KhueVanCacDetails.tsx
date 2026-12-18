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
import { heritageMaterial } from "@/geometry/heritageMaterials";
import {
  GALLERY_FRIEZE,
  KVC_DAU_DAO_MODEL_URL,
  KVC_DETAIL_HOSTS,
  KVC_DETAILS_MONUMENT_ID,
  LANTERN,
  PILLAR_RELIEF,
  cauDoiBoardsGeometry,
  cauDoiPlacements,
  galleryFriezeMatrices,
  galleryFriezeShellGeometry,
  hoanhPhiBoardsGeometry,
  kvcDauDaoMatrices,
  kvcDetailTextureUrl,
  lanternLayout,
  pillarReliefMatrices,
  type KvcDetailGroup,
} from "@/geometry/kvcDetails";
import { scultaModelRotationY } from "@/geometry/scultaAssets";
import { useTimber, type ViewMode } from "@/lib/store";
import { epistemicMaterial } from "@/scene/partMaterials";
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

/** Gilt metalness is baked into the ORM blue channel; the factor stays 1. */
const ORM_METALNESS_FACTOR = 1;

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
  | "reliefOrm"
  | "friezeAlbedo"
  | "friezeNormal"
  | "friezeOrm"
  | "plaqueAlbedo"
  | "plaqueNormal"
  | "plaqueOrm"
  | "coupletAlbedo"
  | "coupletNormal"
  | "coupletOrm",
  THREE.Texture
>;

const DETAIL_MAP_URLS: Record<keyof DetailMaps, string> = {
  reliefAlbedo: kvcDetailTextureUrl("pillarRelief", "albedo"),
  reliefNormal: kvcDetailTextureUrl("pillarRelief", "normal"),
  reliefOrm: kvcDetailTextureUrl("pillarRelief", "orm"),
  friezeAlbedo: kvcDetailTextureUrl("galleryFrieze", "albedo"),
  friezeNormal: kvcDetailTextureUrl("galleryFrieze", "normal"),
  friezeOrm: kvcDetailTextureUrl("galleryFrieze", "orm"),
  plaqueAlbedo: kvcDetailTextureUrl("hoanhPhi", "albedo"),
  plaqueNormal: kvcDetailTextureUrl("hoanhPhi", "normal"),
  plaqueOrm: kvcDetailTextureUrl("hoanhPhi", "orm"),
  coupletAlbedo: kvcDetailTextureUrl("cauDoiAtlas", "albedo"),
  coupletNormal: kvcDetailTextureUrl("cauDoiAtlas", "normal"),
  coupletOrm: kvcDetailTextureUrl("cauDoiAtlas", "orm"),
};

const ALBEDO_KEYS = new Set<keyof DetailMaps>([
  "reliefAlbedo",
  "friezeAlbedo",
  "plaqueAlbedo",
  "coupletAlbedo",
]);

const FRIEZE_KEYS = new Set<keyof DetailMaps>(["friezeAlbedo", "friezeNormal", "friezeOrm"]);

/**
 * Load every detail map (suspends) and set colour space, wrapping and UV
 * channel. Every map, the ORM `aoMap` included, reads `uv` (channel 0): the
 * detail geometries carry one UV set, so the AO needs no second `uv1` set.
 */
function useDetailMaps(): DetailMaps {
  const maps = useTexture(DETAIL_MAP_URLS) as DetailMaps;
  useMemo(() => {
    for (const key of Object.keys(maps) as (keyof DetailMaps)[]) {
      const texture = maps[key];
      texture.colorSpace = ALBEDO_KEYS.has(key)
        ? THREE.SRGBColorSpace
        : THREE.NoColorSpace;
      texture.anisotropy = 8;
      texture.channel = 0;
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

type PbrMaps = { albedo: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture };

/**
 * A detail material on one albedo / normal / ORM set: the ORM map drives
 * `aoMap` (R), `roughnessMap` (G) and `metalnessMap` (B) together.
 */
function detailMaterial(
  name: string,
  maps: PbrMaps,
  extra: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name,
    map: maps.albedo,
    normalMap: maps.normal,
    aoMap: maps.orm,
    aoMapIntensity: 1,
    roughnessMap: maps.orm,
    metalnessMap: maps.orm,
    roughness: 1,
    metalness: ORM_METALNESS_FACTOR,
    ...extra,
  });
}

/**
 * Gold-on-lacquer calligraphy material: gilt metalness from the ORM map and a
 * soft glow that uses the albedo itself as the emissive map, so the gold leaf
 * glows and the dark lacquer barely does.
 */
function giltBoardMaterial(name: string, maps: PbrMaps): THREE.MeshStandardMaterial {
  return detailMaterial(name, maps, {
    emissiveMap: maps.albedo,
    emissive: GOLD_GLOW,
    emissiveIntensity: GOLD_GLOW_INTENSITY,
  });
}

/** One InstancedMesh of a shared geometry, matrices set once on mount. */
function InstancedDetail({
  matrices,
  geometry,
  material,
  name,
}: {
  matrices: THREE.Matrix4[];
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  name: string;
}): JSX.Element {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  // Re-apply the instance matrices whenever the material swaps (provenance
  // shading changes the constructor args, so R3F rebuilds the InstancedMesh).
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (mesh === null) {
      return;
    }
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [matrices, material]);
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

type BoardMeshSpec = {
  name: string;
  geometry: THREE.BufferGeometry;
  face: THREE.Material;
  lacquer: THREE.Material;
};

/** One merged-board mesh: face group 0 (textured) and lacquer group 1. */
function BoardMesh({ name, geometry, face, lacquer }: BoardMeshSpec): JSX.Element {
  const materials = useMemo(() => [face, lacquer], [face, lacquer]);
  return (
    <mesh
      name={name}
      geometry={geometry}
      material={materials}
      castShadow={false}
      receiveShadow
      userData={{ noMerge: true }}
    />
  );
}

/**
 * Merged lacquer boards: one geometry, two draw calls (textured faces in
 * group 0, lacquer in group 1) however many boards it holds. Provenance mode
 * may split the boards into several meshes so each epistemic tier gets its
 * own matte material (observed front couplets, inferred side couplets).
 */
function Boards({
  name,
  meshes,
  groupRef,
}: {
  name: string;
  meshes: BoardMeshSpec[];
  groupRef: RefObject<Group | null>;
}): JSX.Element {
  return (
    <group ref={groupRef} name={name}>
      {meshes.map((mesh) => (
        <BoardMesh key={mesh.name} {...mesh} />
      ))}
    </group>
  );
}

/** Hexagonal lantern: brass rod, lacquered caps and ribs, glowing silk. */
function Lantern({
  lacquer,
  provenance,
  groupRef,
}: {
  lacquer: THREE.MeshStandardMaterial;
  provenance: boolean;
  groupRef: RefObject<Group | null>;
}): JSX.Element {
  const ai = epistemicMaterial("ai_detail");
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
  const silkMaterial = provenance ? ai : silk;
  const brassMaterial = provenance ? ai : brass;
  const capMaterial = provenance ? ai : lacquer;
  useLayoutEffect(() => {
    const mesh = ribRef.current;
    if (mesh === null) {
      return;
    }
    ribMatrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [ribMatrices, capMaterial]);

  const [, cy] = layout.centre;
  const capY = layout.bodyHeight / 2 + layout.capHeight / 2;
  const rodLength = layout.rodTopY - layout.rodBottomY;
  const shared = { castShadow: false, receiveShadow: false, userData: { noMerge: true } };
  return (
    <group ref={groupRef} name="kvc-lantern">
      <mesh position={[0, layout.rodBottomY + rodLength / 2, 0]} material={brassMaterial} {...shared}>
        <cylinderGeometry args={[0.008, 0.008, rodLength, 8]} />
      </mesh>
      <group position={[0, cy, 0]}>
        <mesh material={silkMaterial} {...shared}>
          <cylinderGeometry
            args={[LANTERN.radius, LANTERN.radius, layout.bodyHeight, LANTERN.sides, 1, true]}
          />
        </mesh>
        <mesh position={[0, capY, 0]} material={capMaterial} {...shared}>
          <cylinderGeometry
            args={[0.05, LANTERN.radius + 0.025, layout.capHeight, LANTERN.sides]}
          />
        </mesh>
        <mesh position={[0, -capY, 0]} material={capMaterial} {...shared}>
          <cylinderGeometry
            args={[LANTERN.radius + 0.025, 0.04, layout.capHeight, LANTERN.sides]}
          />
        </mesh>
      </group>
      <instancedMesh
        ref={ribRef}
        args={[ribGeometry, capMaterial, ribMatrices.length]}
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
  provenance,
  groupRef,
}: {
  provenance: boolean;
  groupRef: RefObject<Group | null>;
}): JSX.Element {
  const gltf = useGLTF(KVC_DAU_DAO_MODEL_URL);
  const material = provenance
    ? epistemicMaterial("ai_detail")
    : heritageMaterial("lime_plaster", KVC_DETAILS_MONUMENT_ID);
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
    // A material swap rebuilds the InstancedMesh; re-apply the build mask.
    maskRef.current = -1;
  }, [matrices, material]);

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
  const shading = useTimber((state) => state.shading);
  const provenance = shading === "provenance";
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
      detailMaterial("kvc-pillar-relief", {
        albedo: maps.reliefAlbedo,
        normal: maps.reliefNormal,
        orm: maps.reliefOrm,
      }),
    maps,
  );
  const frieze = useDisposable(
    () =>
      detailMaterial(
        "kvc-gallery-frieze",
        { albedo: maps.friezeAlbedo, normal: maps.friezeNormal, orm: maps.friezeOrm },
        { alphaTest: 0.4, side: THREE.DoubleSide },
      ),
    maps,
  );
  const plaque = useDisposable(
    () =>
      giltBoardMaterial("kvc-hoanh-phi", {
        albedo: maps.plaqueAlbedo,
        normal: maps.plaqueNormal,
        orm: maps.plaqueOrm,
      }),
    maps,
  );
  const couplet = useDisposable(
    () =>
      giltBoardMaterial("kvc-cau-doi-atlas", {
        albedo: maps.coupletAlbedo,
        normal: maps.coupletNormal,
        orm: maps.coupletOrm,
      }),
    maps,
  );
  const reliefGeometry = useDisposable(
    () => new THREE.PlaneGeometry(PILLAR_RELIEF.width, PILLAR_RELIEF.height),
    null,
  );
  const friezeGeometry = useDisposable(() => galleryFriezeShellGeometry(), null);
  const plaqueGeometry = useDisposable(() => hoanhPhiBoardsGeometry(), null);
  const coupletGeometry = useDisposable(() => cauDoiBoardsGeometry(), null);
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
  const aiDetail = epistemicMaterial("ai_detail");
  const observed = epistemicMaterial("observed_geometry");
  const inferred = epistemicMaterial("architectural_inference");

  // Front couplets are photographed (observed geometry); the side couplets
  // are symmetry-inferred from them (architectural inference). The heritage
  // path keeps all eight boards in one two-group mesh; provenance splits them
  // so each tier gets its own matte material.
  const frontCoupletPlacements = useMemo(
    () => cauDoiPlacements().filter((p) => p.line === "left" || p.line === "right"),
    [],
  );
  const sideCoupletPlacements = useMemo(
    () => cauDoiPlacements().filter((p) => p.line === "sideLeft" || p.line === "sideRight"),
    [],
  );
  const frontCoupletGeometry = useDisposable(
    () => cauDoiBoardsGeometry(frontCoupletPlacements),
    frontCoupletPlacements,
  );
  const sideCoupletGeometry = useDisposable(
    () => cauDoiBoardsGeometry(sideCoupletPlacements),
    sideCoupletPlacements,
  );

  const plaqueMeshes = useMemo<BoardMeshSpec[]>(
    () => [
      {
        name: "kvc-hoanh-phi-boards",
        geometry: plaqueGeometry,
        face: provenance ? observed : plaque,
        lacquer: provenance ? observed : lacquer,
      },
    ],
    [plaqueGeometry, plaque, lacquer, observed, provenance],
  );
  const coupletMeshes = useMemo<BoardMeshSpec[]>(
    () =>
      provenance
        ? [
            {
              name: "kvc-cau-doi-front-boards",
              geometry: frontCoupletGeometry,
              face: observed,
              lacquer: observed,
            },
            {
              name: "kvc-cau-doi-side-boards",
              geometry: sideCoupletGeometry,
              face: inferred,
              lacquer: inferred,
            },
          ]
        : [
            {
              name: "kvc-cau-doi-boards",
              geometry: coupletGeometry,
              face: couplet,
              lacquer,
            },
          ],
    [
      provenance,
      frontCoupletGeometry,
      sideCoupletGeometry,
      coupletGeometry,
      observed,
      inferred,
      couplet,
      lacquer,
    ],
  );

  return (
    <>
      <DetailsReady />
      <group ref={pillarReliefsRef} name="kvc-pillar-reliefs">
        <InstancedDetail
          name="kvc-pillar-relief-panels"
          matrices={reliefMatrices}
          geometry={reliefGeometry}
          material={provenance ? aiDetail : relief}
        />
      </group>
      <group ref={galleryFriezeRef} name="kvc-gallery-frieze">
        <InstancedDetail
          name="kvc-gallery-frieze-strips"
          matrices={friezeMatrices}
          geometry={friezeGeometry}
          material={provenance ? aiDetail : frieze}
        />
      </group>
      <Boards name="kvc-hoanh-phi" meshes={plaqueMeshes} groupRef={hoanhPhiRef} />
      <Boards name="kvc-cau-doi" meshes={coupletMeshes} groupRef={cauDoiRef} />
      <Lantern lacquer={lacquer} provenance={provenance} groupRef={lanternRef} />
      <DauDaoFinials provenance={provenance} groupRef={dauDaoRef} />
    </>
  );
}

/**
 * Stage 6.5 component details of Khuê Văn Các (carved pillar reliefs, hoành
 * phi, câu đối, pierced gallery frieze, hanging lantern, đầu đao finials).
 * Mounted only in the `Hoàn thiện` finish of Khuê Văn Các; `Mộc bản` and
 * `Vật liệu` never load the maps. Under provenance shading the details stay
 * mounted and render with their 3-tier epistemic matte materials: observed
 * geometry for the photographed plaques/couplets, architectural inference for
 * the symmetry-inferred side couplets, AI-synthesized detail for the Meshy
 * sculpts and Nano Banana reliefs. It shares the Sculta parts' rotation so
 * every placement uses the CAD frame.
 */
export function KhueVanCacDetails(): JSX.Element | null {
  const finish = useTimber((state) => state.finish);
  const monumentId = useTimber((state) => state.monumentId);
  if (monumentId !== KVC_DETAILS_MONUMENT_ID || finish !== "heritage") {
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
