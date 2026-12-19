/** The ten Sculta parts of Tháp Rùa, bottom to top (build order). */
export const THAP_RUA_PART_NAMES = [
  "lakeWater",
  "turtleIslet",
  "basePlinth",
  "tier1Arcade",
  "tier1Balustrade",
  "tier2Arcade",
  "tier2Balustrade",
  "tier3Chamber",
  "curvedRoof",
  "roofFinials",
] as const;

export type ThapRuaPartName = (typeof THAP_RUA_PART_NAMES)[number];
