import type { FinishMode, TimberStore } from "@/lib/store";

export const SHOT_NAMES = [
  "hero",
  "struts",
  "roof",
  "exploded",
  "provenance",
  "lookdev",
  "heritage-hero",
  "heritage-struts",
  "heritage-roof",
  "heritage-lotus",
  "heritage-shrine",
] as const;

export type ShotName = (typeof SHOT_NAMES)[number];

declare global {
  interface Window {
    __timberShotReady?: boolean;
  }
}

/** Parse `?shot=` from a location search string; unknown values are ignored. */
export function parseShot(search: string): ShotName | null {
  const value = new URLSearchParams(search).get("shot");
  if (value === null) {
    return null;
  }
  return (SHOT_NAMES as readonly string[]).includes(value)
    ? (value as ShotName)
    : null;
}

export const FINISH_PARAM_VALUES: readonly FinishMode[] = [
  "wooden",
  "materials",
  "heritage",
];

/**
 * Parse `?finish=` (`wooden`, `materials` or `heritage`) from a location
 * search string; unknown values are ignored. It overrides the finish a shot
 * would force, so `?shot=heritage-hero&finish=materials` captures Tab 2.
 */
export function parseFinish(search: string): FinishMode | null {
  const value = new URLSearchParams(search).get("finish");
  if (value === null) {
    return null;
  }
  return (FINISH_PARAM_VALUES as readonly string[]).includes(value)
    ? (value as FinishMode)
    : null;
}

/** The store state a shot forces before the scene is captured. */
export function shotState(shot: ShotName): Partial<TimberStore> {
  const closed = {
    selectedPartId: null,
    partsDrawerOpen: false,
    infoOpen: false,
    uiHidden: false,
    lang: "vi" as const,
  };
  switch (shot) {
    case "exploded":
      return {
        ...closed,
        mode: "explode",
        explodeT: 1,
        shading: "material",
        finish: "wooden",
      };
    case "provenance":
      return {
        ...closed,
        mode: "overview",
        explodeT: 0,
        shading: "provenance",
        finish: "wooden",
      };
    case "lookdev":
      return {
        ...closed,
        mode: "overview",
        explodeT: 0,
        shading: "material",
        finish: "heritage",
        uiHidden: true,
      };
    case "heritage-hero":
    case "heritage-struts":
    case "heritage-roof":
    case "heritage-lotus":
    case "heritage-shrine":
      return {
        ...closed,
        mode: "overview",
        explodeT: 0,
        shading: "material",
        finish: "heritage",
      };
    case "hero":
    case "struts":
    case "roof":
    default:
      return {
        ...closed,
        mode: "overview",
        explodeT: 0,
        shading: "material",
        finish: "wooden",
      };
  }
}
