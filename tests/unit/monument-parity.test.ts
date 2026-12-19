import { describe, expect, it } from "vitest";
import { citationsForParam } from "@/lib/citations";
import { getBuilding } from "@/lib/data/load";
import { getTimelineEvents } from "@/lib/data/timeline";
import { getFacts } from "@/lib/facts";
import { listMonuments } from "@/lib/monument";
import { getMonumentInfo } from "@/lib/monumentCopy";
import { getMonumentManifest } from "@/lib/monumentManifest";
import { getPhotoProofsForPart } from "@/lib/photoProofs";

describe("universal monument registry parity", () => {
  for (const monument of listMonuments()) {
    describe(monument.id, () => {
      it("loads building data and manifest", () => {
        const building = getBuilding(monument.id);
        expect(building.id).toBe(monument.id);
        expect(Object.keys(building.params).length).toBeGreaterThan(0);

        const manifest = getMonumentManifest(monument.id);
        expect(manifest.id).toBe(monument.id);
        expect(manifest.parts.length).toBeGreaterThan(0);
      });

      it("ships at least three timeline events", () => {
        const events = getTimelineEvents(monument.id);
        expect(events.length).toBeGreaterThanOrEqual(3);
      });

      it("ships bilingual About copy", () => {
        for (const lang of ["vi", "en"] as const) {
          const info = getMonumentInfo(monument.id, lang);
          expect(info.title.trim().length, `${lang} title`).toBeGreaterThan(0);
          expect(info.intro.trim().length, `${lang} intro`).toBeGreaterThan(0);
        }
      });

      it("ships at least five curated facts", () => {
        expect(getFacts(monument.id).length).toBeGreaterThanOrEqual(5);
      });

      it("resolves [Fxx] citations for at least one part parameter", () => {
        const manifest = getMonumentManifest(monument.id);
        let resolved = 0;
        for (const part of manifest.parts) {
          const keys = [...part.paramKeys, ...(part.extraParamKeys ?? [])];
          for (const key of keys) {
            resolved += citationsForParam(
              key as Parameters<typeof citationsForParam>[0],
              monument.id,
            ).length;
          }
        }
        expect(resolved).toBeGreaterThan(0);
      });

      it("resolves a photo proof for every part", () => {
        const manifest = getMonumentManifest(monument.id);
        for (const part of manifest.parts) {
          const proofs = getPhotoProofsForPart(
            monument.id,
            part.id,
            part.epistemicProvenance?.evidencePhotoIds,
          );
          expect(proofs.length, part.id).toBeGreaterThan(0);
        }
      });
    });
  }
});
