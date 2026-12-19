import { semanticMaterialOp } from "../semantic";
import { thapRuaDimensions, type ThapRuaData } from "./data";
import { HERITAGE_FINIAL_DETAIL, roofFinialGroups } from "./parts/roof";

/**
 * Higher-detail heritage sculpt of `roofFinials` (heritage finish only):
 * the four sculpted dragon corner finials and the central bulbous lotus-pearl
 * apex from the shared generator, exported as one `limestone` GLB in model
 * space. UVs are added by the downstream compaction/UV pass, not in Sculta.
 */
export function roofFinialsHeritageScript(data: ThapRuaData): string {
  const d = thapRuaDimensions(data);
  const groups = roofFinialGroups(d, HERITAGE_FINIAL_DETAIL);
  return [
    'units("m")',
    "roofFinials = union([",
    ...groups.map((group) => `  ${group},`),
    "])",
    semanticMaterialOp("limestone"),
    "",
  ].join("\n");
}
