import { semanticMaterialOp } from "../semantic";
import { thapRuaDimensions, type ThapRuaData } from "./data";
import { HERITAGE_FINIAL_DETAIL, apexFinialMembers } from "./parts/roof";

/**
 * Higher-detail heritage sculpt of `roofFinials` (heritage finish only): the
 * central bulbous lotus-pearl gourd apex seated on the ridge cap, exported as
 * one `limestone` GLB in model space. The four corner dragons are the Meshy
 * ceramic-mosaic GLB instances placed on the hip ridges by the detail layer.
 */
export function roofFinialsHeritageScript(data: ThapRuaData): string {
  const d = thapRuaDimensions(data);
  const members = apexFinialMembers(d, HERITAGE_FINIAL_DETAIL);
  return [
    'units("m")',
    "roofFinials = union([",
    ...members.map((member) => `  ${member},`),
    "])",
    semanticMaterialOp("limestone"),
    "",
  ].join("\n");
}
