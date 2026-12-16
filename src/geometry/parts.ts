import type { Bilingual, ParamKey } from "@/lib/data/schema";

export type PartId =
  | "pond"
  | "steps"
  | "pillar"
  | "struts"
  | "floorFrame"
  | "columns"
  | "beams"
  | "walls"
  | "roofFrame"
  | "roofTiles"
  | "dauDao"
  | "ridgeOrnament";

export type PartInfo = {
  id: PartId;
  label: Bilingual;
  description: Bilingual;
  paramKeys: ParamKey[];
  /**
   * Secondary estimated details shown in the inspector without changing the
   * part's provenance tier, which is derived from `paramKeys` alone.
   */
  extraParamKeys?: ParamKey[];
  explodeOffset: [number, number, number];
};

export const PARTS: Record<PartId, PartInfo> = {
  pond: {
    id: "pond",
    label: { vi: "Hồ Linh Chiểu", en: "Lotus pond" },
    description: {
      vi: "Hồ vuông có lan can gạch men xanh, cột đá đứng giữa hồ.",
      en: "A square pond ringed by a green-glazed brick railing, the stone pillar rising at its centre.",
    },
    paramKeys: ["pond.side", "pond.bankHeight"],
    // The pond sinks slightly while the other eleven parts lift, so all
    // twelve parts separate vertically in "Tách kết cấu".
    explodeOffset: [0, -0.4, 0],
  },
  steps: {
    id: "steps",
    label: { vi: "Bậc thang", en: "Steps" },
    description: {
      vi: "Mười ba bậc gạch dẫn lên sân chùa, có tường gạch hai bên.",
      en: "Thirteen brick steps lead up to the temple platform, with brick walls on both sides.",
    },
    paramKeys: ["steps.count", "steps.width"],
    explodeOffset: [0, 0.35, 0],
  },
  pillar: {
    id: "pillar",
    label: { vi: "Cột đá", en: "Stone pillar" },
    description: {
      vi: "Hai khối đá tròn ghép lại, cao 4 m, đỡ toàn bộ đài sen.",
      en: "Two round stone blocks joined as one, 4 m tall, carrying the whole lotus pavilion.",
    },
    paramKeys: ["pillar.diameter", "pillar.height", "pillar.blocks"],
    extraParamKeys: [
      "pillar.plinthHeight",
      "pillar.plinthProjection",
      "pillar.capitalHeight",
      "pillar.capitalProjection",
    ],
    explodeOffset: [0, 0.8, 0],
  },
  struts: {
    id: "struts",
    label: { vi: "Cánh gỗ đỡ", en: "Wooden struts" },
    description: {
      vi: "Tám cánh gỗ như cánh sen nửa nở, nối cột đá với tám cột gỗ.",
      en: "Eight wooden petals, like a half-open lotus, link the stone pillar to the eight columns.",
    },
    paramKeys: [
      "struts.count",
      "struts.rootDrop",
      "struts.radius",
      "struts.seatDepth",
      "struts.bowOut",
      "struts.bowRise",
    ],
    explodeOffset: [0, 1.4, 0],
  },
  floorFrame: {
    id: "floorFrame",
    label: { vi: "Khung sàn", en: "Floor frame" },
    description: {
      vi: "Khung gỗ vuông có lưới dầm chữ # ôm đầu cột, cột treo và dầm vòng giằng dưới, tạo mặt bằng cho đài sen.",
      en: "A square timber frame with a # tie-beam grid locked over the pillar head, hanging posts and a lower ring, forming the floor of the lotus pavilion.",
    },
    paramKeys: [
      "floor.zoneHeight",
      "floor.side",
      "floor.deckThickness",
      "floor.beamWidth",
      "floor.beamHeight",
      "floor.gridOffset",
      "floor.postSize",
      "floor.postDrop",
      "floor.ringBeamWidth",
      "floor.ringBeamHeight",
    ],
    explodeOffset: [0, 2.2, 0],
  },
  columns: {
    id: "columns",
    label: { vi: "Cột gỗ", en: "Wooden columns" },
    description: {
      vi: "Bốn cột lớn và bốn cột phụ đỡ các dầm mái.",
      en: "Four large and four secondary columns carry the roof beams.",
    },
    paramKeys: ["pavilion.side", "pavilion.columns"],
    extraParamKeys: ["pavilion.columnInset"],
    explodeOffset: [0, 3.0, 0],
  },
  walls: {
    id: "walls",
    label: { vi: "Vách", en: "Walls" },
    description: {
      vi: "Vách gỗ nhẹ bao quanh gian thờ, để hở cho ánh sáng và gió.",
      en: "Light wooden walls enclose the shrine, left open to light and air.",
    },
    paramKeys: ["pavilion.side", "pavilion.columns"],
    explodeOffset: [0, 3.8, 0],
  },
  beams: {
    id: "beams",
    label: { vi: "Dầm ngang", en: "Beams" },
    description: {
      vi: "Các dầm ngang nối đầu cột, giữ khung nhà vững chắc.",
      en: "Horizontal beams tie the column tops together and stiffen the frame.",
    },
    paramKeys: ["pavilion.floorToEave"],
    explodeOffset: [0, 4.6, 0],
  },
  roofFrame: {
    id: "roofFrame",
    label: { vi: "Khung mái", en: "Roof frame" },
    description: {
      vi: "Hệ rui kèo bốn mái dựng trên dầm, tạo dáng mái cong.",
      en: "The four-slope rafter frame rises from the beams to shape the curved roof.",
    },
    paramKeys: ["roof.slopes", "roof.eaveSide", "roof.height"],
    explodeOffset: [0, 5.4, 0],
  },
  roofTiles: {
    id: "roofTiles",
    label: { vi: "Ngói", en: "Roof tiles" },
    description: {
      vi: "Ngói ta truyền thống phủ bốn mặt mái.",
      en: "Traditional Vietnamese tiles cover the four roof faces.",
    },
    paramKeys: ["roof.slopes", "roof.eaveSide", "roof.height"],
    explodeOffset: [0, 6.2, 0],
  },
  dauDao: {
    id: "dauDao",
    label: { vi: "Đầu đao", en: "Upturned roof corners" },
    description: {
      vi: "Bốn góc mái uốn cong vút lên, tạo dáng đặc trưng của kiến trúc Việt.",
      en: "Four corners sweep upward, the signature gesture of Vietnamese architecture.",
    },
    paramKeys: ["roof.cornerCount", "roof.cornerLift"],
    explodeOffset: [0, 7.0, 0],
  },
  ridgeOrnament: {
    id: "ridgeOrnament",
    label: { vi: "Lưỡng long chầu nguyệt", en: "Ridge ornament" },
    description: {
      vi: "Hai đầu rồng hướng về mặt nguyệt bốc lửa trên đỉnh mái.",
      en: "Two dragon heads face a flaming moon disc at the roof ridge.",
    },
    paramKeys: ["ridge.ornamentHeight", "roof.ridgeLength"],
    explodeOffset: [0, 7.8, 0],
  },
};

// Bottom to top, covering all twelve parts. The pond sinks slightly below the
// waterline while the other eleven parts lift vertically by their offset.
export const EXPLODE_ORDER: PartId[] = [
  "pond",
  "steps",
  "pillar",
  "struts",
  "floorFrame",
  "columns",
  "walls",
  "beams",
  "roofFrame",
  "roofTiles",
  "dauDao",
  "ridgeOrnament",
];
