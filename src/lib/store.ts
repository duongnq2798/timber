import { create } from "zustand";
import type { PartId } from "@/geometry/parts";
import type { Lang } from "./data/schema";
import { DEFAULT_ERA_ID, getEra } from "./timeline";

export type ViewState = {
  lang: Lang;
  eraId: string;
  exploded: boolean;
  selectedPart: PartId | null;
  lighting: "day" | "dusk";
};

type ViewActions = {
  setLang(lang: Lang): void;
  setEra(id: string): void;
  toggleExploded(): void;
  selectPart(id: PartId | null): void;
  setLighting(lighting: "dusk" | "day"): void;
};

export const useView = create<ViewState & ViewActions>((set) => ({
  lang: "vi",
  eraId: DEFAULT_ERA_ID,
  exploded: false,
  selectedPart: null,
  lighting: "day",

  setLang: (lang) => set({ lang }),

  setEra: (id) => {
    // Throws on an unknown id before touching state, so a bad id is a no-op.
    getEra(id);
    set({ eraId: id, exploded: false, selectedPart: null });
  },

  toggleExploded: () => set((state) => ({ exploded: !state.exploded })),

  selectPart: (selectedPart) => set({ selectedPart }),

  setLighting: (lighting) => set({ lighting }),
}));
