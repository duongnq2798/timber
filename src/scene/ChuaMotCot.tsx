"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ComponentType,
  type JSX,
  type RefObject,
} from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { Box3, Vector3, type Box3Helper, type Group } from "three";
import { getBuilding, p } from "@/lib/data/load";
import type { Lang } from "@/lib/data/schema";
import { PALETTE } from "@/lib/theme";
import { PARTS, type PartId } from "@/geometry/parts";
import { strutsSpec } from "@/geometry/struts";
import { getEra } from "@/lib/timeline";
import { Pond } from "@/geometry/pond";
import { Steps } from "@/geometry/steps";
import { Pillar, type Vec3 } from "@/geometry/pillar";
import { Struts } from "@/geometry/struts";
import { FloorFrame } from "@/geometry/floor";
import { Beams, Columns, Walls } from "@/geometry/pavilion";
import { DauDao, RoofFrame, RoofTiles } from "@/geometry/roof";
import { RidgeOrnament } from "@/geometry/ridge";
import { useView } from "@/lib/store";
import { AssembledPart, AssemblyScope } from "./Assembly";
import { mergeStaticSubtree } from "./mergeStatic";
import { LABEL_OFFSET } from "./labels";

/** Base position [0,0,0] plus the part's explode offset scaled by `explodeT`. */
export function partPosition(id: PartId, explodeT: number): Vec3 {
  const [x, y, z] = PARTS[id].explodeOffset;
  return [x * explodeT, y * explodeT, z * explodeT];
}

/**
 * Cubic ease-in-out applied to the linear explode progress, so the parts
 * start and stop gently instead of snapping into motion.
 */
export function easeInOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5
    ? 4 * clamped ** 3
    : 1 - (-2 * clamped + 2) ** 3 / 2;
}

/** Label pill metrics used for screen-space overlap avoidance, in CSS px. */
export const LABEL_PILL_HEIGHT_PX = 28;
const LABEL_CHAR_WIDTH_PX = 7.2;
const LABEL_PILL_PADDING_PX = 22;
/** Extra clearance between two pills, absorbing text-metric estimation error. */
export const LABEL_GAP_PX = 8;

/** Approximate on-screen size of a label pill for the given text. */
export function labelPillSize(label: string): { width: number; height: number } {
  return {
    width: Math.round(label.length * LABEL_CHAR_WIDTH_PX + LABEL_PILL_PADDING_PX),
    height: LABEL_PILL_HEIGHT_PX,
  };
}

export type ScreenLabel = {
  id: PartId;
  /** World-space point the pill is centred on. */
  anchor: [number, number, number];
  /** Pill size in CSS pixels. */
  size: { width: number; height: number };
};

export type ScreenSize = { width: number; height: number };

type PixelRect = { x: number; y: number; width: number; height: number };

function rectsOverlap(a: PixelRect, b: PixelRect): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

function projectToPixels(
  point: [number, number, number],
  camera: THREE.Camera,
  viewport: ScreenSize,
): { x: number; y: number } {
  const ndc = new THREE.Vector3(...point).project(camera);
  return {
    x: (ndc.x * 0.5 + 0.5) * viewport.width,
    y: (-ndc.y * 0.5 + 0.5) * viewport.height,
  };
}

/**
 * Resolve exploded labels so their pills never overlap on screen.
 *
 * Each label hangs above its part and the camera is the one `frameFor` places.
 * We project every anchor, then walk from the lowest pill upward, raising a
 * label in world Y until its screen rectangle clears the pills already placed
 * (plus `gapPx`). A label only ever moves up, so it never drops below the part
 * it names. Returns the resolved world Y for each part.
 */
export function placeLabelsOnScreen(
  labels: ScreenLabel[],
  camera: THREE.Camera,
  viewport: ScreenSize,
  gapPx: number = LABEL_GAP_PX,
): Map<PartId, number> {
  const items = labels.map((label) => {
    const at = projectToPixels(label.anchor, camera, viewport);
    const oneMetreUp = projectToPixels(
      [label.anchor[0], label.anchor[1] + 1, label.anchor[2]],
      camera,
      viewport,
    );
    return {
      label,
      at,
      screenY: at.y,
      pxPerMetre: Math.max(1e-6, Math.abs(at.y - oneMetreUp.y)),
    };
  });

  // Lowest on screen first: screen Y grows downward, so larger Y is lower.
  items.sort((a, b) => b.at.y - a.at.y);

  const placed: PixelRect[] = [];
  const resolved = new Map<PartId, number>();

  for (const item of items) {
    const { width, height } = item.label.size;
    const rectAt = (screenY: number): PixelRect => ({
      x: item.at.x - width / 2,
      y: screenY - height / 2,
      width,
      height,
    });

    let rect = rectAt(item.screenY);
    let guard = 0;
    for (;;) {
      const hits = placed.filter((other) => rectsOverlap(other, rect));
      if (hits.length === 0) break;
      // Clear the highest pill we collide with, plus the gap.
      const top = Math.min(...hits.map((other) => other.y));
      const lift = rect.y + rect.height - (top - gapPx);
      if (lift <= 0.5 || guard >= 64) break;
      guard += 1;
      item.screenY -= lift;
      rect = rectAt(item.screenY);
    }

    placed.push(rect);
    resolved.set(
      item.label.id,
      item.label.anchor[1] + (item.at.y - item.screenY) / item.pxPerMetre,
    );
  }

  return resolved;
}

const DESTROYED_PARTS: PartId[] = ["pond", "steps", "pillar", "struts"];

/**
 * Which parts stand in a given structure. The 1954 destruction left only the
 * pond, the stairs, the stone pillar and the wooden struts.
 */
export function visibleParts(structure: "intact" | "destroyed"): PartId[] {
  if (structure === "destroyed") {
    return [...DESTROYED_PARTS];
  }
  return Object.keys(PARTS) as PartId[];
}

const PART_COMPONENTS: Record<PartId, ComponentType> = {
  pond: Pond,
  steps: Steps,
  pillar: Pillar,
  struts: Struts,
  floorFrame: FloorFrame,
  columns: Columns,
  beams: Beams,
  walls: Walls,
  roofFrame: RoofFrame,
  roofTiles: RoofTiles,
  dauDao: DauDao,
  ridgeOrnament: RidgeOrnament,
};

const EXPLODE_DURATION_S = 0.8;
const VISIBILITY_DURATION_S = 0.6;
const CHARRED = "#2b231d";

/**
 * The burnt remains of the 1954 destruction: charred ends on the strut tips
 * and a few beam fragments lying on the former floor area. No fire or
 * explosion — just what the sources say was left behind.
 */
function DestroyedRemains(): JSX.Element {
  const building = getBuilding();
  const { tips } = useMemo(() => strutsSpec(building), [building]);
  const charred = useMemo(
    () => new THREE.MeshStandardMaterial({ color: CHARRED, roughness: 0.95 }),
    [],
  );

  const floorY = tips[0]?.[1] ?? p(building, "pillar.height");
  const spread = p(building, "pavilion.side") / 2;

  const fragments = useMemo(() => {
    const layout = [
      { x: 0.9, z: 0.6, rot: 0.5, len: 1.1 },
      { x: -1.0, z: 0.9, rot: -0.7, len: 0.9 },
      { x: 0.3, z: -1.1, rot: 1.2, len: 1.3 },
      { x: -0.7, z: -0.5, rot: -1.1, len: 0.8 },
      { x: 1.2, z: -0.4, rot: 0.2, len: 1.0 },
    ];
    return layout.map((fragment) => ({
      position: [
        fragment.x * spread * 0.5,
        floorY + 0.08,
        fragment.z * spread * 0.5,
      ] as [number, number, number],
      rotation: [0, fragment.rot, 0] as [number, number, number],
      size: [fragment.len, 0.12, 0.16] as [number, number, number],
    }));
  }, [floorY, spread]);

  return (
    <group name="destroyed-remains">
      {tips.map((tip, index) => (
        <mesh
          key={`char-${index}`}
          position={[tip[0], tip[1] + 0.04, tip[2]]}
          material={charred}
        >
          <sphereGeometry args={[0.11, 8, 8]} />
        </mesh>
      ))}
      {fragments.map((fragment, index) => (
        <mesh
          key={`fragment-${index}`}
          position={fragment.position}
          rotation={fragment.rotation}
          material={charred}
        >
          <boxGeometry args={fragment.size} />
        </mesh>
      ))}
    </group>
  );
}

type AnnotationProps = {
  partId: PartId;
  groups: RefObject<Map<PartId, Group>>;
  labelGroups: RefObject<Map<PartId, Group>>;
  labelBoxes: RefObject<Map<PartId, Box3>>;
  selected: boolean;
  exploded: boolean;
  lang: Lang;
};

/**
 * The selected part gets a plum wireframe outline; while the joinery is
 * exploded, every part carries a floating label in the current language.
 * Both are children of the animated group, so they travel with their part.
 * The parent positions the labels as a group so they never overlap.
 */
function PartAnnotations({
  partId,
  groups,
  labelGroups,
  labelBoxes,
  selected,
  exploded,
  lang,
}: AnnotationProps): JSX.Element | null {
  // The part's local bounds are fixed, so measure them once from the inner
  // group (which never moves) and then apply them imperatively each frame:
  // no React state, and the 60 fps loop stays allocation-free.
  const selectPart = useView((state) => state.selectPart);
  const measured = useRef<Box3 | null>(null);
  const initialBox = useMemo(() => new Box3(), []);
  const outlineRef = useRef<Box3Helper | null>(null);

  useFrame(() => {
    if (!selected && !exploded) {
      return;
    }
    if (measured.current === null) {
      const group = groups.current.get(partId);
      if (group === undefined) {
        return;
      }
      const box = new Box3().setFromObject(group);
      if (box.isEmpty()) {
        return;
      }
      measured.current = box;
      labelBoxes.current.set(partId, box);
    }

    const box = measured.current;
    if (outlineRef.current !== null) {
      outlineRef.current.box.copy(box).expandByScalar(0.08);
    }
  });

  if (!selected && !exploded) {
    return null;
  }

  return (
    <>
      {selected ? (
        <box3Helper ref={outlineRef} args={[initialBox, PALETTE.plum]} />
      ) : null}
      {exploded ? (
        <group
          ref={(group) => {
            if (group === null) {
              labelGroups.current.delete(partId);
            } else {
              labelGroups.current.set(partId, group);
            }
          }}
        >
          <Html
            center
            occlude
            // Keep scene annotations under the page controls (z-10 and up) so
            // an exploded label can never intercept a button.
            zIndexRange={[5, 0]}
            style={{ pointerEvents: "auto" }}
          >
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                selectPart(partId);
              }}
              className="whitespace-nowrap rounded-full border border-bank/40 bg-straw/95 px-2.5 py-1 text-xs font-medium text-ink shadow-sm transition-colors hover:border-bank hover:bg-straw focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum"
            >
              {PARTS[partId].label[lang]}
            </button>
          </Html>
        </group>
      ) : null}
    </>
  );
}

/**
 * Assembles the parts bottom to top, animates the exploded view and lets a
 * click select a part. `explodeT` is held in a ref and applied to the groups
 * each frame so the 0.8 s ease never re-renders React.
 */
export function ChuaMotCot(): JSX.Element {
  const exploded = useView((state) => state.exploded);
  const selectedPart = useView((state) => state.selectedPart);
  const lang = useView((state) => state.lang);
  const selectPart = useView((state) => state.selectPart);
  const eraId = useView((state) => state.eraId);

  const structure = getEra(eraId).scene.structure;
  const shown = useMemo(() => new Set(visibleParts(structure)), [structure]);

  const groups = useRef(new Map<PartId, Group>());
  const partGroups = useRef(new Map<PartId, Group>());
  const labelGroups = useRef(new Map<PartId, Group>());
  const labelBoxes = useRef(new Map<PartId, Box3>());
  const explodeT = useRef(0);
  const visibleT = useRef(new Map<PartId, number>());
  const reducedMotion = useRef(false);
  const mergedStatic = useRef(false);
  const scratch = useMemo(() => new Vector3(), []);

  // Collapse each part's many small meshes into one draw call per material.
  // Runs once after the parts mount; the part groups still move and click.
  useLayoutEffect(() => {
    if (mergedStatic.current) {
      return;
    }
    mergedStatic.current = true;
    partGroups.current.forEach((group) => mergeStaticSubtree(group));
  }, []);

  useEffect(() => {
    reducedMotion.current =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  useFrame((state, delta) => {
    const target = exploded ? 1 : 0;
    if (reducedMotion.current) {
      explodeT.current = target;
    } else {
      const remaining = target - explodeT.current;
      const step = Math.min(Math.abs(remaining), delta / EXPLODE_DURATION_S);
      explodeT.current += Math.sign(remaining) * step;
    }
    groups.current.forEach((group, id) => {
      group.position.set(...partPosition(id, easeInOutCubic(explodeT.current)));

      // Parts appear and disappear with the era: scale in or out over 0.6 s.
      const target = shown.has(id) ? 1 : 0;
      const current = visibleT.current.get(id) ?? target;
      let next = target;
      if (!reducedMotion.current) {
        const remaining = target - current;
        const step = Math.min(
          Math.abs(remaining),
          delta / VISIBILITY_DURATION_S,
        );
        next = current + Math.sign(remaining) * step;
      }
      visibleT.current.set(id, next);
      group.scale.setScalar(easeInOutCubic(next));
      group.visible = next > 0;
    });

    if (!exploded) {
      return;
    }

    // Collect each label's anchor and push the pills apart in screen space so
    // no two overlap at any viewport aspect, then place each above its part.
    const labels: ScreenLabel[] = [];
    const placement = new Map<PartId, { x: number; z: number; baseY: number }>();
    labelBoxes.current.forEach((box, id) => {
      const group = groups.current.get(id);
      if (group === undefined || !group.visible) {
        return;
      }
      box.getCenter(scratch);
      placement.set(id, { x: scratch.x, z: scratch.z, baseY: group.position.y });
      labels.push({
        id,
        anchor: [
          scratch.x,
          group.position.y + box.max.y + LABEL_OFFSET,
          scratch.z,
        ],
        size: labelPillSize(PARTS[id].label[lang]),
      });
    });

    const resolved = placeLabelsOnScreen(labels, state.camera, state.size);
    placement.forEach(({ x, z, baseY }, id) => {
      const label = labelGroups.current.get(id);
      const y = resolved.get(id);
      if (label === undefined || y === undefined) {
        return;
      }
      label.position.set(x, y - baseY, z);
    });
  });

  const handleClick = (id: PartId) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    selectPart(id);
  };

  return (
    <group name="chua-mot-cot">
      <AssemblyScope>
        {(Object.keys(PART_COMPONENTS) as PartId[]).map((id) => {
          const Part = PART_COMPONENTS[id];
          return (
            <group
              key={id}
              name={id}
              ref={(group) => {
                if (group === null) {
                  groups.current.delete(id);
                } else {
                  groups.current.set(id, group);
                }
              }}
              onClick={handleClick(id)}
            >
              <AssembledPart partId={id}>
                <group
                  ref={(group) => {
                    if (group === null) {
                      partGroups.current.delete(id);
                    } else {
                      partGroups.current.set(id, group);
                    }
                  }}
                >
                  <Part />
                </group>
                {/* Inside the wrapper, so the outline and labels follow a
                    part while it drops in. */}
                <PartAnnotations
                  partId={id}
                  groups={partGroups}
                  labelGroups={labelGroups}
                  labelBoxes={labelBoxes}
                  selected={selectedPart === id}
                  exploded={exploded}
                  lang={lang}
                />
              </AssembledPart>
            </group>
          );
        })}
      </AssemblyScope>
      {structure === "destroyed" && <DestroyedRemains />}
    </group>
  );
}
