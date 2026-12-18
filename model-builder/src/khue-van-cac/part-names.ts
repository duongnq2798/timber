/** The ten Sculta parts of Khuê Văn Các, bottom to top (build order). */
export const KVC_PART_NAMES = [
  "plinth",
  "pillars",
  "lowerBeams",
  "galleryFloor",
  "balustrade",
  "upperWalls",
  "sunWindows",
  "lowerRoof",
  "upperRoof",
  "roofOrnaments",
] as const;

export type KvcPartName = (typeof KVC_PART_NAMES)[number];
