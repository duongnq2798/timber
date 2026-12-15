import * as THREE from "three";

export type MaterialId =
  | "stone"
  | "limWood"
  | "redLacquer"
  | "terracotta"
  | "glazedGreenBrick"
  | "brick"
  | "plasteredBrick"
  | "water";

type MaterialSpec = {
  color: string;
  roughness: number;
  metalness?: number;
};

const SPECS: Record<MaterialId, MaterialSpec> = {
  stone: { color: "#8d8a82", roughness: 0.9 },
  limWood: { color: "#5a3a22", roughness: 0.8 },
  redLacquer: { color: "#8e2a1e", roughness: 0.5 },
  terracotta: { color: "#9c4a2f", roughness: 0.85 },
  glazedGreenBrick: { color: "#4f7a5a", roughness: 0.6 },
  brick: { color: "#8a4b36", roughness: 0.9 },
  // Weathered, lime-washed brick for the outdoor stair: lighter and greyer
  // than the structural `brick`, so the stair mass reads against the water.
  plasteredBrick: { color: "#b08a70", roughness: 0.95 },
  water: { color: "#2e4a4f", roughness: 0.15, metalness: 0.1 },
};

const cache = new Map<MaterialId, THREE.MeshStandardMaterial>();

export function material(id: MaterialId): THREE.MeshStandardMaterial {
  const cached = cache.get(id);
  if (cached !== undefined) {
    return cached;
  }
  const spec = SPECS[id];
  const created = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness ?? 0,
  });
  cache.set(id, created);
  return created;
}
