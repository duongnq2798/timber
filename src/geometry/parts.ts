import type { Bilingual, ParamKey } from "@/lib/data/schema";

export type PartId =
  | "pond"
  | "steps"
  | "gate"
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
    // The pond sinks slightly while the other twelve parts lift, so all
    // thirteen parts separate vertically in "Tách kết cấu".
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
  gate: {
    id: "gate",
    label: { vi: "Cổng gỗ chân thang", en: "Stair-foot wooden gate" },
    description: {
      vi: "Hai cánh cổng gỗ chạm khắc màu đỏ nâu, đỉnh vòm, có chạm lộng ở phần trên, mở ra hai bên trên hai cột đá có nụ sen ở chân cầu thang.",
      en: "Two dark red-brown carved wooden leaves with arched tops and openwork upper panels, swung open on two stone posts with lotus-bud finials at the foot of the stair.",
    },
    paramKeys: ["gate.width", "gate.height", "gate.leafCount"],
    explodeOffset: [0, 0.55, 0],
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
    explodeOffset: [0, 1.8, 0],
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
      "floor.deckThickness",
      "floor.beamWidth",
      "floor.beamHeight",
      "floor.gridOffset",
      "floor.postSize",
      "floor.postDrop",
      "floor.ringBeamWidth",
      "floor.ringBeamHeight",
    ],
    explodeOffset: [0, 2.8, 0],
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
    explodeOffset: [0, 3.4, 0],
  },
  walls: {
    id: "walls",
    label: { vi: "Vách", en: "Walls" },
    description: {
      vi: "Vách gỗ nhẹ bao quanh gian thờ, để hở cho ánh sáng và gió.",
      en: "Light wooden walls enclose the shrine, left open to light and air.",
    },
    paramKeys: ["pavilion.side", "pavilion.columns"],
    explodeOffset: [0, 4.0, 0],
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
      vi: "Hệ rui kèo mái hồi: hai dốc dài, hai đầu hồi lộ hồi có ván diềm và ván lá đề, hai mái hồi phụ thấp hơn.",
      en: "The hip-and-gable roof frame: two long slopes, two open gable ends with bargeboards and a carved medallion, and two lower hip skirts.",
    },
    paramKeys: ["roof.slopes", "roof.eaveSide", "roof.height"],
    extraParamKeys: [
      "roof.ridgeLength",
      "roof.gableCount",
      "roof.gableBaseWidth",
      "roof.gableHeight",
      "roof.gableBaseHeight",
      "roof.gableMedallionWidth",
    ],
    explodeOffset: [0, 5.2, 0],
  },
  roofTiles: {
    id: "roofTiles",
    label: { vi: "Ngói", en: "Roof tiles" },
    description: {
      vi: "Ngói ta là ngói vảy/ngói mũi hài phẳng xếp lớp như vảy cá theo hàng ngang song song diềm mái.",
      en: "Traditional ngoi ta as flat overlapping scale tiles (ngoi vay / ngoi mui hai) laid in horizontal courses parallel to the eaves.",
    },
    paramKeys: ["roof.slopes", "roof.eaveSide", "roof.height"],
    extraParamKeys: ["roof.tileModuleWidth"],
    explodeOffset: [0, 5.8, 0],
  },
  dauDao: {
    id: "dauDao",
    label: { vi: "Đầu đao", en: "Upturned roof corners" },
    description: {
      vi: "Bốn góc mái uốn cong vút lên, đắp vữa trắng hình đầu rồng có đuôi cuộn.",
      en: "Four corners sweep upward in white plaster, moulded as dragon heads with curled tails.",
    },
    paramKeys: ["roof.cornerCount", "roof.cornerLift"],
    extraParamKeys: ["roof.cornerFinialHeight", "roof.cornerFinialReach"],
    explodeOffset: [0, 6.4, 0],
  },
  ridgeOrnament: {
    id: "ridgeOrnament",
    label: { vi: "Lưỡng long chầu nguyệt", en: "Ridge ornament" },
    description: {
      vi: "Hai rồng vữa trắng hướng đầu vào mặt nguyệt đỏ bốc lửa ở giữa nóc mái.",
      en: "Two white-plaster dragons face a reddish flaming moon disc at the centre of the ridge.",
    },
    paramKeys: ["ridge.ornamentHeight", "roof.ridgeLength"],
    extraParamKeys: ["ridge.ornamentLength", "ridge.moonDiameter"],
    explodeOffset: [0, 7.0, 0],
  },
};

// Bottom to top, covering all thirteen parts. The pond sinks slightly below
// the waterline while the other twelve parts lift vertically by their offset.
export const EXPLODE_ORDER: PartId[] = [
  "pond",
  "steps",
  "gate",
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
