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
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type JSX,
} from "react";
import * as THREE from "three";
import type { Group } from "three";
import {
  DETAIL_GILT,
  DETAIL_LACQUER,
  DETAIL_LANTERN,
  DETAIL_ORM_METALNESS_FACTOR,
  boardTierPlan,
  defaultFrameFor,
  detailSpecTextureUrls,
  getMonumentDetailSpec,
  groupEpistemicTier,
  type BoardPlacementSpec,
  type CoupletsAtlasGroup,
  type DetailOverlayGroup,
  type FramedPlaquesGroup,
  type InstancedGlbGroup,
  type MonumentDetailSceneSpec,
  type PiercedFriezeGroup,
  type PlanarPanelsGroup,
  type ProceduralLanternGroup,
} from "@/geometry/detailOverlaySpecs";
import { heritageMaterial } from "@/geometry/heritageMaterials";
import {
  boardsGeometry,
  piercedFriezeShellGeometry,
  placementMatrix,
  type BoardBox,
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
import {
  mountDecorSubtree,
  resolveDecorSubtree,
  unmountDecorSubtree,
} from "./decorReady";

/**
 * Whether one detail group shows: always in overview, never in explode
 * (its host part lifts away), and in build once the host part has landed.
 */
export function detailGroupVisible(
  monumentId: string,
  hostPartId: string,
  mode: ViewMode,
  buildProgress: number,
): boolean {
  if (mode === "explode") {
    return false;
  }
  if (mode !== "build") {
    return true;
  }
  const assembly = getAssemblyForMonument(monumentId);
  const stageId = (assembly.partStage as Record<string, StageId | undefined>)[
    hostPartId
  ];
  if (stageId === undefined) {
    throw new Error(
      `Monument "${monumentId}" assembly has no stage for detail host part "${hostPartId}"`,
    );
  }
  const stage = getStage(stageId, assembly);
  return partLanded(buildProgress, stage, assembly);
}

/** Registers a decor root as mounted before its Suspense children resolve. */
function DecorPending({ gateId }: { gateId: string }): null {
  useEffect(() => {
    mountDecorSubtree(gateId);
    return () => {
      unmountDecorSubtree(gateId);
    };
  }, [gateId]);
  return null;
}

/** Marks a decor root as resolved once its maps and GLBs have loaded. */
function DecorResolved({ gateId }: { gateId: string }): null {
  const gl = useThree((state) => state.gl);
  useEffect(() => {
    resolveDecorSubtree(gateId);
    gl.shadowMap.needsUpdate = true;
  }, [gl, gateId]);
  return null;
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
    metalness: DETAIL_ORM_METALNESS_FACTOR,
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
    emissive: DETAIL_GILT.glow,
    emissiveIntensity: DETAIL_GILT.intensity,
  });
}

/**
 * Memoise a three.js resource on one input and dispose it when the input
 * changes or the component unmounts.
 */
function useDisposable<T extends { dispose(): void }>(
  factory: () => T,
  input: unknown,
): T {
  // The factory reads only `input`, so it is the one dependency.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => factory(), [input]);
  useEffect(() => () => value.dispose(), [value]);
  return value;
}

/** One InstancedMesh of a shared geometry, matrices set once per material. */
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

/** Board boxes of one framed-plaque or couplet-atlas placement list. */
function boardBoxes(
  group: FramedPlaquesGroup | CoupletsAtlasGroup,
  placements: readonly BoardPlacementSpec[],
): BoardBox[] {
  if (group.kind === "framed_plaques") {
    const boxes: BoardBox[] = [];
    for (const placement of placements) {
      const board =
        placement.size === undefined
          ? group.board
          : {
              width: placement.size[0],
              height: placement.size[1],
              depth: placement.size[2],
            };
      const frame = group.frame ?? defaultFrameFor(board);
      boxes.push({
        size: [board.width, board.height, board.depth],
        matrix: placementMatrix(placement, placement.tilt ?? 0),
        frontU: [0, 1],
      });
      boxes.push({
        size: [frame.width, frame.height, frame.depth],
        matrix: placementMatrix(placement, placement.tilt ?? 0, frame.offsetZ),
        frontU: null,
      });
    }
    return boxes;
  }
  const step = 1 / Math.max(1, group.atlasColumns);
  return placements.map((placement) => {
    const board =
      placement.size === undefined
        ? group.board
        : {
            width: placement.size[0],
            height: placement.size[1],
            depth: placement.size[2],
          };
    const column = placement.atlasColumn ?? 0;
    return {
      size: [board.width, board.height, board.depth],
      matrix: placementMatrix(placement, placement.tilt ?? 0),
      frontU: [column * step, (column + 1) * step],
    };
  });
}

/** Hexagonal lantern: brass rod, lacquered caps and ribs, glowing silk. */
function LanternGroup({
  group,
  lacquer,
  provenance,
}: {
  group: ProceduralLanternGroup;
  lacquer: THREE.MeshStandardMaterial;
  provenance: boolean;
}): JSX.Element {
  const { centreY, height, radius, sides, capHeight } = group.lantern;
  const ai = epistemicMaterial(groupEpistemicTier(group));
  const layout = useMemo(() => {
    const bodyHeight = height - 2 * capHeight;
    const top = centreY + height / 2;
    const ribs = Array.from({ length: sides }, (_, index) => {
      const angle = (index / sides) * Math.PI * 2;
      return [
        Math.sin(angle) * radius,
        centreY,
        Math.cos(angle) * radius,
      ] as [number, number, number];
    });
    return {
      centre: [0, centreY, 0] as [number, number, number],
      rodBottomY: top,
      rodTopY: group.lantern.rodTopY(),
      bodyHeight,
      capHeight,
      ribs,
    };
  }, [centreY, height, radius, sides, capHeight, group]);
  const silk = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        name: `${group.id}-silk`,
        color: DETAIL_LANTERN.silk,
        emissive: DETAIL_LANTERN.silkGlow,
        emissiveIntensity: DETAIL_LANTERN.silkGlowIntensity,
        roughness: 0.8,
        side: THREE.DoubleSide,
      }),
    null,
  );
  const brass = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        name: `${group.id}-brass`,
        color: DETAIL_LANTERN.brass,
        roughness: 0.35,
        metalness: 0.8,
      }),
    null,
  );
  const ribMatrices = useMemo(
    () =>
      layout.ribs.map(
        (rib) => new THREE.Matrix4().makeTranslation(rib[0], rib[1], rib[2]),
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
  const shared = {
    castShadow: false,
    receiveShadow: false,
    userData: { noMerge: true },
  };
  return (
    <group name={`${group.id}-lantern`}>
      <mesh
        position={[0, layout.rodBottomY + rodLength / 2, 0]}
        material={brassMaterial}
        {...shared}
      >
        <cylinderGeometry args={[0.008, 0.008, rodLength, 8]} />
      </mesh>
      <group position={[0, cy, 0]}>
        <mesh material={silkMaterial} {...shared}>
          <cylinderGeometry
            args={[radius, radius, layout.bodyHeight, sides, 1, true]}
          />
        </mesh>
        <mesh position={[0, capY, 0]} material={capMaterial} {...shared}>
          <cylinderGeometry
            args={[0.05, radius + 0.025, layout.capHeight, sides]}
          />
        </mesh>
        <mesh position={[0, -capY, 0]} material={capMaterial} {...shared}>
          <cylinderGeometry
            args={[radius + 0.025, 0.04, layout.capHeight, sides]}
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
 * One InstancedMesh of an instanced GLB sculpt (for example the eight đầu
 * đao finials). When `instanceHostPartIds` is set, each instance reveals with
 * its own host part during the build by zeroing the matrix of instances whose
 * host has not landed yet.
 */
function GlbGroup({
  group,
  monumentId,
  provenance,
}: {
  group: InstancedGlbGroup;
  monumentId: string;
  provenance: boolean;
}): JSX.Element {
  const gltf = useGLTF(group.modelUrl);
  const embeddedMaterial = useMemo<THREE.Material | null>(() => {
    let found: THREE.Material | null = null;
    gltf.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (found === null && mesh.isMesh) {
        found = Array.isArray(mesh.material)
          ? (mesh.material[0] ?? null)
          : mesh.material;
      }
    });
    return found;
  }, [gltf]);
  const material = useMemo(() => {
    if (provenance) {
      return epistemicMaterial(groupEpistemicTier(group));
    }
    if (group.preserveEmbeddedMaterials === true) {
      if (embeddedMaterial === null) {
        throw new Error(`${group.modelUrl} contains no material`);
      }
      return embeddedMaterial;
    }
    return heritageMaterial(group.heritageSlot, monumentId);
  }, [provenance, embeddedMaterial, group, monumentId]);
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
      throw new Error(`${group.modelUrl} contains no mesh`);
    }
    // The quantized GLB stores normalized positions under a node transform,
    // so bake the node's world matrix into the instanced geometry.
    mesh.updateWorldMatrix(true, false);
    return mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  }, [gltf, group.modelUrl]);
  const matrices = useMemo(() => group.matrices(), [group]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const maskRef = useRef(-1);
  const zeroRef = useRef(new THREE.Matrix4().makeScale(0, 0, 0));
  const hosts = group.instanceHostPartIds;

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
    if (mesh === null || hosts === undefined) {
      return;
    }
    const { mode, buildProgress } = useTimber.getState();
    let mask = 0;
    matrices.forEach((_, index) => {
      const host = hosts[index];
      if (
        host !== undefined &&
        detailGroupVisible(monumentId, host, mode, buildProgress)
      ) {
        mask |= 1 << index;
      }
    });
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
    <instancedMesh
      ref={meshRef}
      name={`${group.id}-finials`}
      args={[geometry, material, matrices.length]}
      castShadow={false}
      receiveShadow
      userData={{ noMerge: true }}
    />
  );
}

function panelMaterial(
  group: PlanarPanelsGroup,
  maps: PbrMaps,
): THREE.MeshStandardMaterial {
  const extra: THREE.MeshStandardMaterialParameters = {};
  if (group.normalScale !== undefined) {
    extra.normalScale = new THREE.Vector2(group.normalScale, group.normalScale);
  }
  if (group.roughness !== undefined) {
    extra.roughness = group.roughness;
  }
  if (group.metalness !== undefined) {
    extra.metalness = group.metalness;
  }
  if (group.emissive !== undefined) {
    extra.emissive = new THREE.Color(group.emissive);
    extra.emissiveMap = maps.albedo;
    extra.emissiveIntensity = group.emissiveIntensity ?? DETAIL_GILT.intensity;
  }
  if (group.alphaTest !== undefined) {
    extra.alphaTest = group.alphaTest;
  }
  if (group.doubleSide === true) {
    extra.side = THREE.DoubleSide;
  }
  return detailMaterial(`${group.id}-pbr`, maps, extra);
}

function PanelGroup({
  group,
  maps,
  provenance,
}: {
  group: PlanarPanelsGroup;
  maps: PbrMaps;
  provenance: boolean;
}): JSX.Element {
  const geometry = useDisposable(
    () => new THREE.PlaneGeometry(group.plane.width, group.plane.height),
    group,
  );
  const matrices = useMemo(() => group.matrices(), [group]);
  const pbr = useDisposable(() => panelMaterial(group, maps), [group, maps]);
  const material = provenance ? epistemicMaterial(groupEpistemicTier(group)) : pbr;
  return (
    <InstancedDetail
      name={`${group.id}-panels`}
      matrices={matrices}
      geometry={geometry}
      material={material}
    />
  );
}

function FriezeGroup({
  group,
  maps,
  provenance,
}: {
  group: PiercedFriezeGroup;
  maps: PbrMaps;
  provenance: boolean;
}): JSX.Element {
  const geometry = useDisposable(
    () =>
      piercedFriezeShellGeometry(
        group.strip.width,
        group.strip.height,
        group.strip.shellDepth,
        group.strip.shellLayers,
      ),
    group,
  );
  const matrices = useMemo(() => group.matrices(), [group]);
  const pbr = useDisposable(
    () =>
      detailMaterial(`${group.id}-frieze`, maps, {
        alphaTest: 0.4,
        side: THREE.DoubleSide,
      }),
    [group, maps],
  );
  const material = provenance ? epistemicMaterial(groupEpistemicTier(group)) : pbr;
  return (
    <InstancedDetail
      name={`${group.id}-strips`}
      matrices={matrices}
      geometry={geometry}
      material={material}
    />
  );
}

/**
 * Merged lacquer boards: one geometry, two draw calls (textured faces in
 * group 0, lacquer in group 1) however many boards it holds. Provenance mode
 * splits the boards into several meshes so each epistemic tier gets its own
 * matte material (observed front couplets, inferred side couplets).
 */
function BoardsGroup({
  group,
  maps,
  provenance,
  lacquer,
}: {
  group: FramedPlaquesGroup | CoupletsAtlasGroup;
  maps: PbrMaps;
  provenance: boolean;
  lacquer: THREE.MeshStandardMaterial;
}): JSX.Element {
  const placements = useMemo(() => group.placements(), [group]);
  const allGeometry = useMemo(
    () => boardsGeometry(boardBoxes(group, placements)),
    [group, placements],
  );
  useEffect(() => () => allGeometry.dispose(), [allGeometry]);
  const tierPlans = useMemo(
    () => boardTierPlan(group, placements),
    [group, placements],
  );
  const tierGeometries = useMemo(
    () =>
      tierPlans.map((plan) => ({
        tier: plan.tier,
        geometry: boardsGeometry(boardBoxes(group, plan.placements)),
      })),
    [group, tierPlans],
  );
  useEffect(
    () => () => {
      tierGeometries.forEach((entry) => entry.geometry.dispose());
    },
    [tierGeometries],
  );
  const face = useMemo(
    () => giltBoardMaterial(`${group.id}-face`, maps),
    [group, maps],
  );
  useEffect(() => () => face.dispose(), [face]);

  const meshes = useMemo<BoardMeshSpec[]>(() => {
    if (!provenance) {
      return [
        {
          name: `${group.id}-boards`,
          geometry: allGeometry,
          face,
          lacquer,
        },
      ];
    }
    return tierGeometries.map((entry) => {
      const material = epistemicMaterial(entry.tier);
      return {
        name: `${group.id}-boards-${entry.tier}`,
        geometry: entry.geometry,
        face: material,
        lacquer: material,
      };
    });
  }, [provenance, group.id, allGeometry, tierGeometries, face, lacquer]);

  return (
    <>
      {meshes.map((mesh) => (
        <BoardMesh key={mesh.name} {...mesh} />
      ))}
    </>
  );
}

/** Resolve one group's three maps out of the loaded texture table. */
function groupMaps(
  group: PlanarPanelsGroup | PiercedFriezeGroup | FramedPlaquesGroup | CoupletsAtlasGroup,
  table: Map<string, THREE.Texture>,
): PbrMaps {
  const albedo = table.get(group.textures.albedo);
  const normal = table.get(group.textures.normal);
  const orm = table.get(group.textures.orm);
  if (albedo === undefined || normal === undefined || orm === undefined) {
    throw new Error(`detail textures of group "${group.id}" were not loaded`);
  }
  return { albedo, normal, orm };
}

type TexturedGroup =
  | PlanarPanelsGroup
  | PiercedFriezeGroup
  | FramedPlaquesGroup
  | CoupletsAtlasGroup;

function isTextured(group: DetailOverlayGroup): group is TexturedGroup {
  return (
    group.kind === "planar_panels" ||
    group.kind === "pierced_frieze" ||
    group.kind === "framed_plaques" ||
    group.kind === "couplets_atlas"
  );
}

/** Every group of the spec, once the maps have loaded. */
function DetailSceneBody({
  spec,
  gateId,
  textureTable,
}: {
  spec: MonumentDetailSceneSpec;
  gateId: string;
  textureTable: Map<string, THREE.Texture>;
}): JSX.Element {
  const shading = useTimber((state) => state.shading);
  const provenance = shading === "provenance";
  const groupRefs = useRef(new Map<string, Group>());
  const lacquer = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        name: "detail-lacquer-dark",
        color: DETAIL_LACQUER.color,
        roughness: DETAIL_LACQUER.roughness,
        metalness: 0,
      }),
    null,
  );

  useFrame(() => {
    const { mode, buildProgress } = useTimber.getState();
    for (const group of spec.groups) {
      const node = groupRefs.current.get(group.id);
      if (node === undefined) {
        continue;
      }
      if (group.kind === "instanced_glb" && group.instanceHostPartIds !== undefined) {
        node.visible = group.instanceHostPartIds.some((host) =>
          detailGroupVisible(spec.monumentId, host, mode, buildProgress),
        );
      } else {
        node.visible = detailGroupVisible(
          spec.monumentId,
          group.hostPartId,
          mode,
          buildProgress,
        );
      }
    }
  });

  return (
    <>
      <DecorResolved gateId={gateId} />
      {spec.groups.map((group) => (
        <group
          key={group.id}
          name={`${spec.monumentId}-${group.id}`}
          ref={(node) => {
            if (node === null) {
              groupRefs.current.delete(group.id);
            } else {
              groupRefs.current.set(group.id, node);
            }
          }}
        >
          {isTextured(group) ? (
            group.kind === "planar_panels" ? (
              <PanelGroup
                group={group}
                maps={groupMaps(group, textureTable)}
                provenance={provenance}
              />
            ) : group.kind === "pierced_frieze" ? (
              <FriezeGroup
                group={group}
                maps={groupMaps(group, textureTable)}
                provenance={provenance}
              />
            ) : (
              <BoardsGroup
                group={group}
                maps={groupMaps(group, textureTable)}
                provenance={provenance}
                lacquer={lacquer}
              />
            )
          ) : group.kind === "instanced_glb" ? (
            <GlbGroup
              group={group}
              monumentId={spec.monumentId}
              provenance={provenance}
            />
          ) : (
            <LanternGroup group={group} lacquer={lacquer} provenance={provenance} />
          )}
        </group>
      ))}
    </>
  );
}

/**
 * Load every detail map of the spec (suspends), then configure colour space,
 * wrapping and UV channel. Albedo maps are sRGB; normal and ORM maps stay
 * linear. Every map reads `uv` (channel 0).
 */
function TexturedDetailScene({
  spec,
  gateId,
  urls,
  albedoUrls,
  repeatByUrl,
}: {
  spec: MonumentDetailSceneSpec;
  gateId: string;
  urls: string[];
  albedoUrls: Set<string>;
  repeatByUrl: Map<string, number>;
}): JSX.Element {
  const loaded = useTexture(urls) as unknown as THREE.Texture[];
  const textureTable = useMemo(() => {
    const table = new Map<string, THREE.Texture>();
    loaded.forEach((texture, index) => {
      const url = urls[index];
      if (url === undefined) {
        return;
      }
      texture.colorSpace = albedoUrls.has(url)
        ? THREE.SRGBColorSpace
        : THREE.NoColorSpace;
      texture.anisotropy = 8;
      texture.channel = 0;
      const repeatU = repeatByUrl.get(url);
      if (repeatU !== undefined) {
        texture.wrapS = THREE.RepeatWrapping;
        texture.repeat.set(repeatU, 1);
      }
      texture.needsUpdate = true;
      table.set(url, texture);
    });
    return table;
  }, [loaded, urls, albedoUrls, repeatByUrl]);
  return (
    <DetailSceneBody spec={spec} gateId={gateId} textureTable={textureTable} />
  );
}

function ManifestDetailScene({
  spec,
  gateId,
}: {
  spec: MonumentDetailSceneSpec;
  gateId: string;
}): JSX.Element {
  const urls = useMemo(() => detailSpecTextureUrls(spec), [spec]);
  const albedoUrls = useMemo(() => {
    const set = new Set<string>();
    for (const group of spec.groups) {
      if (isTextured(group)) {
        set.add(group.textures.albedo);
      }
    }
    return set;
  }, [spec]);
  const repeatByUrl = useMemo(() => {
    const map = new Map<string, number>();
    for (const group of spec.groups) {
      if (group.kind === "pierced_frieze") {
        const repeat = group.strip.repeatU;
        map.set(group.textures.albedo, repeat);
        map.set(group.textures.normal, repeat);
        map.set(group.textures.orm, repeat);
      } else if (
        group.kind === "planar_panels" &&
        group.repeatU !== undefined
      ) {
        map.set(group.textures.albedo, group.repeatU);
        map.set(group.textures.normal, group.repeatU);
        map.set(group.textures.orm, group.repeatU);
      }
    }
    return map;
  }, [spec]);

  if (urls.length === 0) {
    return (
      <DetailSceneBody spec={spec} gateId={gateId} textureTable={new Map()} />
    );
  }
  return (
    <TexturedDetailScene
      spec={spec}
      gateId={gateId}
      urls={urls}
      albedoUrls={albedoUrls}
      repeatByUrl={repeatByUrl}
    />
  );
}

/**
 * Declarative Stage 6.5 detail layer: renders the overlay spec of any
 * monument (planar relief panels, pierced frieze, framed plaques, couplet
 * atlas boards, instanced GLB sculpts, procedural lanterns) in the
 * `Hoàn thiện` finish only, driven entirely by `detailOverlaySpecs.ts` and
 * the optional `sceneOverlays` array of the monument's detail manifest.
 * Under provenance shading the details stay mounted and render with their
 * 3-tier epistemic matte materials.
 */
export function ManifestDetailLayer({
  monumentId,
}: {
  monumentId: string;
}): JSX.Element | null {
  const finish = useTimber((state) => state.finish);
  if (finish !== "heritage") {
    return null;
  }
  const spec = getMonumentDetailSpec(monumentId);
  if (spec === null) {
    return null;
  }
  const gateId = `detail-layer-${monumentId}`;
  return (
    <group
      name={`${monumentId}-details`}
      rotation={[0, scultaModelRotationY(monumentId), 0]}
    >
      <DecorPending gateId={gateId} />
      <Suspense fallback={null}>
        <ManifestDetailScene spec={spec} gateId={gateId} />
      </Suspense>
    </group>
  );
}
