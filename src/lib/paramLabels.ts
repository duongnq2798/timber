import type { Bilingual, ParamKey } from "@/lib/data/schema";

/** Human labels for each cited parameter, in both languages. */
export const PARAM_LABELS: Record<ParamKey, Bilingual> = {
  "pillar.diameter": { vi: "Đường kính cột", en: "Pillar diameter" },
  "pillar.height": { vi: "Chiều cao cột", en: "Pillar height" },
  "pillar.blocks": { vi: "Số khối đá", en: "Stone blocks" },
  "pavilion.side": { vi: "Cạnh gian thờ", en: "Pavilion side" },
  "pavilion.floorToEave": {
    vi: "Cao sàn tới diềm mái",
    en: "Floor to eave",
  },
  "pavilion.columns": { vi: "Số cột", en: "Columns" },
  "struts.count": { vi: "Số cánh gỗ", en: "Struts" },
  "struts.rootDrop": { vi: "Độ hạ chân cánh gỗ", en: "Strut root drop" },
  "floor.zoneHeight": { vi: "Cao khung sàn", en: "Floor frame height" },
  "floor.side": { vi: "Cạnh khung sàn", en: "Floor frame side" },
  "roof.slopes": { vi: "Số mái", en: "Roof slopes" },
  "roof.cornerCount": { vi: "Số góc mái", en: "Roof corners" },
  "roof.eaveSide": { vi: "Rộng mái hiên", en: "Eave width" },
  "roof.height": { vi: "Chiều cao mái", en: "Roof height" },
  "roof.cornerLift": { vi: "Độ vút góc mái", en: "Corner lift" },
  "roof.ridgeLength": { vi: "Dài nóc mái", en: "Ridge length" },
  "ridge.ornamentHeight": {
    vi: "Cao trang trí nóc",
    en: "Ridge ornament height",
  },
  "steps.count": { vi: "Số bậc", en: "Steps" },
  "steps.width": { vi: "Rộng bậc", en: "Step width" },
  "pond.side": { vi: "Cạnh hồ", en: "Pond side" },
  "pond.bankHeight": { vi: "Cao bờ hồ", en: "Pond bank height" },
};

/** "4 m", "1.2 m"; counts are shown bare because "count" is not a unit. */
export function formatParamValue(value: number, unit: "m" | "count"): string {
  return unit === "m" ? `${value} m` : `${value}`;
}
