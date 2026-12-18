import { chuaMotCotModel } from "./chua-mot-cot";
import { khueVanCacModel } from "./khue-van-cac/model";
import { thapRuaModel } from "./thap-rua/model";
import type { MonumentModel } from "./monument";

const MODELS: Record<string, () => MonumentModel> = {
  "chua-mot-cot": () => chuaMotCotModel(),
  "khue-van-cac": () => khueVanCacModel(),
  "thap-rua": () => thapRuaModel(),
};

/** Monument ids the model builder can generate. */
export const MONUMENT_IDS = Object.keys(MODELS);

/** Load the pipeline model of a monument; fail fast on an unknown id. */
export function loadMonumentModel(monument: string): MonumentModel {
  const factory = MODELS[monument];
  if (factory === undefined) {
    throw new Error(
      `Unknown monument "${monument}"; known monuments: ${MONUMENT_IDS.join(", ")}`,
    );
  }
  return factory();
}
