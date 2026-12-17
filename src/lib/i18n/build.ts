/**
 * Strings for the "Dựng" build controls, kept apart from the general UI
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
  | "build.speed"
  | "build.scrub"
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
  | "stage.ridge";

export const BUILD_STRINGS: Record<BuildStringKey, Bilingual> = {
  "build.title": { vi: "Dựng", en: "Build" },
  "build.play": { vi: "Chạy", en: "Play" },
  "build.pause": { vi: "Tạm dừng", en: "Pause" },
  "build.reset": { vi: "Đặt lại", en: "Reset" },
  "build.replay": { vi: "Dựng lại", en: "Replay" },
  "build.speed": { vi: "Tốc độ", en: "Speed" },
  "build.scrub": { vi: "Tiến trình dựng", en: "Build progress" },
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
};

export function buildString(key: BuildStringKey, lang: Lang): string {
  return BUILD_STRINGS[key][lang].normalize("NFC");
}

/** The current stage's name in the active language. */
export function stageString(stage: StageId, lang: Lang): string {
  return buildString(STAGE_KEY[stage], lang);
}

const STAGE_CAPTIONS: Record<StageId, Bilingual> = {
  bank: {
    vi: "Hồ Linh Chiểu vuông cạnh 16 m bao quanh đài chùa, định vị móng trụ.",
    en: "Square Linh Chiểu pond, 16 m a side, framing the pagoda and anchoring its base.",
  },
  water: {
    vi: "Mặt nước Linh Chiểu nâng đóa sen Liên Hoa Đài vươn lên.",
    en: "Linh Chiểu's water surface lifts the lotus pavilion above it.",
  },
  pillar: {
    vi: "Trụ đá đường kính 1,2 m cao 4 m đỡ toàn bộ Liên Hoa Đài.",
    en: "Stone pillar (1.2 m wide, 4 m tall) supporting the entire pavilion.",
  },
  struts: {
    vi: "Tám thanh kẻ gỗ vươn chéo tỏa tải từ sàn xuống đầu trụ.",
    en: "Eight diagonal timber struts spreading the pavilion load onto the pillar.",
  },
  floorFrame: {
    vi: "Khung dầm gỗ đỡ sàn Liên Hoa Đài vuông 3 m mỗi cạnh.",
    en: "Timber beam frame carrying the 3 m square pavilion floor.",
  },
  floor: {
    vi: "Sàn gỗ Liên Hoa Đài rộng 3 m mỗi cạnh, cách diềm mái 2,2 m.",
    en: "Wooden pavilion floor, 3 m per side, 2.2 m below the eaves.",
  },
  steps: {
    vi: "Mười ba bậc gạch rộng 1,4 m có tường gạch hai bên.",
    en: "Thirteen brick steps, 1.4 m wide, with brick walls on both sides.",
  },
  columns: {
    vi: "Tám cột gỗ: bốn cột lớn, bốn cột phụ đỡ dầm mái.",
    en: "Eight timber columns, four large and four secondary, carrying roof beams.",
  },
  beams: {
    vi: "Dầm mái ngang liên kết tám cột bằng mộng khít, không cần chêm.",
    en: "Horizontal roof beams tie the eight columns with tight mortise-and-tenon joints.",
  },
  walls: {
    vi: "Vách gỗ và lan can bao sàn, bên trong đặt tượng Quan Âm.",
    en: "Timber walls and railing enclose the floor around the Quan Âm statue.",
  },
  roofFrame: {
    vi: "Khung mái hồi bốn dốc với hai tam giác đầu hồi lộ hồi.",
    en: "Hip-and-gable roof frame with four slopes and two open gables.",
  },
  roofTiles: {
    vi: "Mái lợp ngói ta phẳng xếp lớp như vảy cá theo hàng ngang.",
    en: "Flat traditional tiles laid in overlapping horizontal courses like fish scales.",
  },
  dauDao: {
    vi: "Bốn góc đao uốn cong đắp hình đầu rồng.",
    en: "Four upturned corners (đầu đao) moulded as dragon heads.",
  },
  ridge: {
    vi: "Lưỡng long chầu nguyệt: hai đầu rồng hướng vào mặt nguyệt bốc lửa.",
    en: "Lưỡng long chầu nguyệt: two dragon heads facing a flaming moon disc.",
  },
};

/** One-line structural caption for the build stage, bilingual and NFC. */
export function stageCaption(stage: StageId, lang: Lang): string {
  return STAGE_CAPTIONS[stage][lang].normalize("NFC");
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
