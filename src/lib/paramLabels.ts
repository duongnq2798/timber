import type { Bilingual, ParamKey } from "@/lib/data/schema";

/** Human labels for each cited parameter, in both languages. */
export const PARAM_LABELS: Record<ParamKey, Bilingual> = {
  "pillar.diameter": { vi: "Đường kính cột", en: "Pillar diameter" },
  "pillar.height": { vi: "Chiều cao cột", en: "Pillar height" },
  "pillar.blocks": { vi: "Số khối đá", en: "Stone blocks" },
  "pillar.plinthHeight": { vi: "Cao chân cột", en: "Plinth height" },
  "pillar.plinthProjection": { vi: "Độ vươn chân cột", en: "Plinth projection" },
  "pillar.capitalHeight": { vi: "Cao đầu cột", en: "Capital height" },
  "pillar.capitalProjection": {
    vi: "Độ vươn đầu cột",
    en: "Capital projection",
  },
  "pavilion.side": { vi: "Cạnh gian thờ", en: "Pavilion side" },
  "pavilion.columnInset": { vi: "Độ thụt cột", en: "Column inset" },
  "pavilion.floorToEave": {
    vi: "Cao sàn tới diềm mái",
    en: "Floor to eave",
  },
  "pavilion.columns": { vi: "Số cột", en: "Columns" },
  "struts.count": { vi: "Số cánh gỗ", en: "Struts" },
  "struts.rootDrop": { vi: "Độ hạ chân cánh gỗ", en: "Strut root drop" },
  "struts.radius": { vi: "Bán kính cánh gỗ", en: "Strut radius" },
  "struts.seatDepth": { vi: "Độ cắm chân cánh gỗ", en: "Strut seat depth" },
  "struts.bowOut": { vi: "Độ cong ra của cánh gỗ", en: "Strut outward bow" },
  "struts.bowRise": { vi: "Độ cong lên của cánh gỗ", en: "Strut upward bow" },
  "floor.zoneHeight": { vi: "Cao khung sàn", en: "Floor frame height" },
  "floor.deckThickness": { vi: "Dày sàn gỗ", en: "Deck thickness" },
  "floor.beamWidth": { vi: "Rộng dầm sàn", en: "Frame beam width" },
  "floor.beamHeight": { vi: "Cao dầm sàn", en: "Frame beam height" },
  "floor.gridOffset": { vi: "Lệch lưới dầm chữ #", en: "Tie-beam grid offset" },
  "floor.postSize": { vi: "Cạnh cột treo", en: "Hanging post size" },
  "floor.postDrop": { vi: "Cao cột treo", en: "Hanging post drop" },
  "floor.ringBeamWidth": { vi: "Rộng dầm vòng", en: "Ring beam width" },
  "floor.ringBeamHeight": { vi: "Cao dầm vòng", en: "Ring beam height" },
  "roof.slopes": { vi: "Số mái", en: "Roof slopes" },
  "roof.cornerCount": { vi: "Số góc mái", en: "Roof corners" },
  "roof.eaveSide": { vi: "Rộng mái hiên", en: "Eave width" },
  "roof.height": { vi: "Chiều cao mái", en: "Roof height" },
  "roof.cornerLift": { vi: "Độ vút góc mái", en: "Corner lift" },
  "roof.ridgeLength": { vi: "Dài nóc mái", en: "Ridge length" },
  "roof.gableCount": { vi: "Số đầu hồi", en: "Gable ends" },
  "roof.gableBaseWidth": {
    vi: "Rộng chân đầu hồi",
    en: "Gable base width",
  },
  "roof.gableHeight": { vi: "Cao đầu hồi", en: "Gable height" },
  "roof.gableBaseHeight": {
    vi: "Cao chân đầu hồi so với diềm mái",
    en: "Gable base above eave",
  },
  "roof.gableMedallionWidth": {
    vi: "Rộng ván lá đề",
    en: "Gable medallion width",
  },
  "roof.cornerFinialHeight": {
    vi: "Cao đầu đao",
    en: "Corner finial height",
  },
  "roof.cornerFinialReach": {
    vi: "Độ vươn đầu đao",
    en: "Corner finial reach",
  },
  "roof.tileModuleWidth": {
    vi: "Bề rộng viên ngói",
    en: "Tile module width",
  },
  "ridge.ornamentHeight": {
    vi: "Cao trang trí nóc",
    en: "Ridge ornament height",
  },
  "ridge.ornamentLength": {
    vi: "Dài trang trí nóc",
    en: "Ridge ornament length",
  },
  "ridge.moonDiameter": {
    vi: "Đường kính mặt nguyệt",
    en: "Moon disc diameter",
  },
  "steps.count": { vi: "Số bậc", en: "Steps" },
  "steps.width": { vi: "Rộng bậc", en: "Step width" },
  "gate.width": { vi: "Rộng cổng gỗ", en: "Gate width" },
  "gate.height": { vi: "Cao cổng gỗ", en: "Gate height" },
  "gate.leafCount": { vi: "Số cánh cổng", en: "Gate leaves" },
  "pond.side": { vi: "Cạnh hồ", en: "Pond side" },
  "pond.bankHeight": { vi: "Cao bờ hồ", en: "Pond bank height" },
};

/** "4 m", "1.2 m"; counts are shown bare because "count" is not a unit. */
export function formatParamValue(value: number, unit: "m" | "count"): string {
  return unit === "m" ? `${value} m` : `${value}`;
}
