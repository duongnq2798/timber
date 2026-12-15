/**
 * Strings for the "Dựng chùa" build controls, kept apart from the general UI
 * strings so the assembly owns its own vocabulary. Every entry is bilingual.
 */

import type { Bilingual, Lang } from "@/lib/data/schema";
import type { StageId } from "@/scene/assembly";

export type BuildStringKey =
  | "build.title"
  | "build.play"
  | "build.pause"
  | "build.reset"
  | "build.replay"
  | "build.rebuild"
  | "build.speed"
  | "build.scrub"
  | "build.progress"
  | "stage.bank"
  | "stage.water"
  | "stage.pillar"
  | "stage.struts"
  | "stage.floorFrame"
  | "stage.floor"
  | "stage.steps"
  | "stage.columns"
  | "stage.beams"
  | "stage.walls"
  | "stage.roofFrame"
  | "stage.roofTiles"
  | "stage.dauDao"
  | "stage.ridge"
  | "stage.lanterns";

export const BUILD_STRINGS: Record<BuildStringKey, Bilingual> = {
  "build.title": { vi: "Dựng chùa", en: "Building the pagoda" },
  "build.play": { vi: "Chạy", en: "Play" },
  "build.pause": { vi: "Dừng", en: "Pause" },
  "build.reset": { vi: "Đặt lại", en: "Reset" },
  "build.replay": { vi: "Dựng chùa", en: "Build again" },
  "build.rebuild": { vi: "Dựng lại", en: "Build again" },
  "build.speed": { vi: "Tốc độ", en: "Speed" },
  "build.scrub": { vi: "Tiến trình dựng chùa", en: "Build progress" },
  "build.progress": { vi: "Tiến trình", en: "Progress" },
  "stage.bank": { vi: "Bờ hồ", en: "Pond bank" },
  "stage.water": { vi: "Nước dâng", en: "Water fills" },
  "stage.pillar": { vi: "Dựng cột đá", en: "Raising the pillar" },
  "stage.struts": { vi: "Cánh gỗ đỡ", en: "Wooden struts" },
  "stage.floorFrame": { vi: "Khung sàn", en: "Floor frame" },
  "stage.floor": { vi: "Lát sàn", en: "Laying the floor" },
  "stage.steps": { vi: "Xây bậc thang", en: "Laying the stairs" },
  "stage.columns": { vi: "Dựng cột gỗ", en: "Raising the columns" },
  "stage.beams": { vi: "Lên dầm", en: "Setting the beams" },
  "stage.walls": { vi: "Vách và lan can", en: "Walls and railing" },
  "stage.roofFrame": { vi: "Khung mái", en: "Roof frame" },
  "stage.roofTiles": { vi: "Lợp ngói", en: "Laying tiles" },
  "stage.dauDao": { vi: "Uốn đầu đao", en: "Turning the roof corners" },
  "stage.ridge": { vi: "Đặt lưỡng long", en: "Setting the ridge" },
  "stage.lanterns": { vi: "Thắp đèn", en: "Lighting the lanterns" },
};

const STAGE_KEY: Record<StageId, BuildStringKey> = {
  bank: "stage.bank",
  water: "stage.water",
  pillar: "stage.pillar",
  struts: "stage.struts",
  floorFrame: "stage.floorFrame",
  floor: "stage.floor",
  steps: "stage.steps",
  columns: "stage.columns",
  beams: "stage.beams",
  walls: "stage.walls",
  roofFrame: "stage.roofFrame",
  roofTiles: "stage.roofTiles",
  dauDao: "stage.dauDao",
  ridge: "stage.ridge",
  lanterns: "stage.lanterns",
};

export function buildString(key: BuildStringKey, lang: Lang): string {
  return BUILD_STRINGS[key][lang];
}

/** The current stage's name in the active language. */
export function stageString(stage: StageId, lang: Lang): string {
  return buildString(STAGE_KEY[stage], lang);
}

/**
 * Group thousands the way each locale reads them: a space in Vietnamese
 * ("1 640"), a comma in English ("1,640").
 */
export function formatBuildNumber(value: number, lang: Lang): string {
  const digits = Math.max(0, Math.round(value)).toString();
  const separator = lang === "vi" ? " " : ",";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

/** "412 / 1 640 cấu kiện" or "412 / 1,640 pieces". */
export function formatCounter(step: number, total: number, lang: Lang): string {
  const noun = lang === "vi" ? "cấu kiện" : "pieces";
  return `${formatBuildNumber(step, lang)} / ${formatBuildNumber(total, lang)} ${noun}`;
}

/** "0,5×" in Vietnamese, "0.5×" in English. */
export function formatSpeed(speed: number, lang: Lang): string {
  const text = Number.isInteger(speed)
    ? String(speed)
    : String(speed).replace(".", lang === "vi" ? "," : ".");
  return `${text}×`;
}
