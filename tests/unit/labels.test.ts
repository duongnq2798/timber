import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { PARTS, type PartId } from "@/geometry/parts";
import { frameFor } from "@/scene/camera";
import {
  LABEL_GAP_PX,
  labelPillSize,
  placeLabelsOnScreen,
  type ScreenLabel,
  type ScreenSize,
} from "@/scene/ChuaMotCot";
import { explodedLabelAnchors, separateLabelYs } from "@/scene/labels";

/** The three viewports the dock is tuned for: desktop, laptop and phone. */
const VIEWPORTS: ScreenSize[] = [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
];

type Rect = { x: number; y: number; width: number; height: number };

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

/** The camera `frameFor` gives for the exploded view at a viewport's aspect. */
function cameraFor({ width, height }: ScreenSize): THREE.PerspectiveCamera {
  const aspect = width / height;
  const framing = frameFor(aspect, true);
  const camera = new THREE.PerspectiveCamera(framing.fov, aspect, 0.1, 5000);
  camera.position.set(...framing.position);
  camera.lookAt(new THREE.Vector3(...framing.target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

/**
 * The exploded labels projected onto the building's vertical axis. The live
 * labels sit on each part's centre; every centre is close to that axis, so
 * projecting the axis is the conservative model for vertical collisions.
 */
function axisLabels(lang: "vi" | "en" = "vi"): ScreenLabel[] {
  return explodedLabelAnchors().map((anchor) => ({
    id: anchor.id,
    anchor: [0, anchor.desiredY, 0],
    size: labelPillSize(PARTS[anchor.id].label[lang]),
  }));
}

/** A label's screen rectangle at a given world Y. */
function rectAt(
  worldY: number,
  size: { width: number; height: number },
  camera: THREE.Camera,
  viewport: ScreenSize,
): Rect {
  const ndc = new THREE.Vector3(0, worldY, 0).project(camera);
  const centreX = (ndc.x * 0.5 + 0.5) * viewport.width;
  const centreY = (-ndc.y * 0.5 + 0.5) * viewport.height;
  return {
    x: centreX - size.width / 2,
    y: centreY - size.height / 2,
    width: size.width,
    height: size.height,
  };
}

function anyOverlap(rects: Rect[]): boolean {
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      if (overlaps(rects[i], rects[j])) return true;
    }
  }
  return false;
}

describe("exploded label screen layout", () => {
  it("detects that the world-only separation overlaps on screen", () => {
    // The old placement kept anchors at least LABEL_GAP apart in world metres,
    // which is not enough pixels at a phone aspect: the pills collide.
    const labels = axisLabels();
    const viewport = { width: 390, height: 844 };
    const camera = cameraFor(viewport);
    const resolved = separateLabelYs(explodedLabelAnchors());
    const rects = labels.map((label) =>
      rectAt(resolved.get(label.id)!, label.size, camera, viewport),
    );

    expect(anyOverlap(rects)).toBe(true);
  });

  it("places every label so no two pills overlap on screen", () => {
    for (const viewport of VIEWPORTS) {
      for (const lang of ["vi", "en"] as const) {
        const labels = axisLabels(lang);
        const camera = cameraFor(viewport);
        const resolved = placeLabelsOnScreen(labels, camera, viewport);

        const rects = labels.map((label) => {
          const worldY = resolved.get(label.id);
          expect(worldY).toBeDefined();
          return rectAt(worldY!, label.size, camera, viewport);
        });

        expect(anyOverlap(rects)).toBe(false);
      }
    }
  });

  it("keeps at least the gap between vertically adjacent pills", () => {
    const viewport = { width: 1280, height: 800 };
    const camera = cameraFor(viewport);
    const labels = axisLabels();
    const resolved = placeLabelsOnScreen(labels, camera, viewport);
    const rects = labels
      .map((label) => rectAt(resolved.get(label.id)!, label.size, camera, viewport))
      .sort((a, b) => a.y - b.y);

    for (let i = 1; i < rects.length; i += 1) {
      const gap = rects[i].y - (rects[i - 1].y + rects[i - 1].height);
      expect(gap).toBeGreaterThanOrEqual(LABEL_GAP_PX - 1);
    }
  });

  it("never drops a label below the part it names", () => {
    for (const viewport of VIEWPORTS) {
      const labels = axisLabels();
      const camera = cameraFor(viewport);
      const resolved = placeLabelsOnScreen(labels, camera, viewport);
      for (const label of labels) {
        expect(resolved.get(label.id)!).toBeGreaterThanOrEqual(
          label.anchor[1] - 1e-9,
        );
      }
    }
  });

  it("is deterministic", () => {
    const viewport = { width: 1024, height: 768 };
    const camera = cameraFor(viewport);
    const first = placeLabelsOnScreen(axisLabels(), camera, viewport);
    const second = placeLabelsOnScreen(axisLabels(), camera, viewport);
    for (const [id, y] of first) {
      expect(second.get(id)).toBe(y);
    }
  });
});

describe("labelPillSize", () => {
  it("grows with the label length and keeps a fixed height", () => {
    const short = labelPillSize("Ngói");
    const long = labelPillSize("Lưỡng long chầu nguyệt");
    expect(long.width).toBeGreaterThan(short.width);
    expect(long.height).toBe(short.height);
  });

  it("covers every part label in both languages", () => {
    for (const id of Object.keys(PARTS) as PartId[]) {
      for (const lang of ["vi", "en"] as const) {
        const size = labelPillSize(PARTS[id].label[lang]);
        expect(size.width).toBeGreaterThan(0);
        expect(size.height).toBeGreaterThan(0);
      }
    }
  });
});
