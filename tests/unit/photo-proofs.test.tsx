import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { PartId } from "@/geometry/parts";
import {
  ARCHIVAL_PHOTO_PROOFS,
  getPhotoProofById,
  getPhotoProofsForMonument,
  getPhotoProofsForPart,
} from "@/lib/photoProofs";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import { Inspector } from "@/ui/Inspector";

const ROOT = path.resolve(import.meta.dirname, "../..");

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE, selectedPartId: "pillar" });
});

afterEach(() => {
  cleanup();
});

describe("archival photo proofs catalogue", () => {
  it("maps all three monuments with the eight verified Wikimedia plates", () => {
    expect(ARCHIVAL_PHOTO_PROOFS.map((proof) => proof.id)).toEqual([
      "cmc-3",
      "cmc-2",
      "cmc-1",
      "kvc-1",
      "tr-4",
      "tr-3",
      "tr-front",
      "tr-1",
    ]);
    expect(getPhotoProofsForMonument("chua-mot-cot").map((p) => p.id)).toEqual([
      "cmc-3",
      "cmc-2",
      "cmc-1",
    ]);
    expect(getPhotoProofsForMonument("khue-van-cac").map((p) => p.id)).toEqual([
      "kvc-1",
    ]);
    expect(getPhotoProofsForMonument("thap-rua").map((p) => p.id)).toEqual([
      "tr-4",
      "tr-3",
      "tr-front",
      "tr-1",
    ]);
  });

  it("ships every proof image under public/proofs and cites Commons with a license", () => {
    const ids = new Set<string>();
    for (const proof of ARCHIVAL_PHOTO_PROOFS) {
      expect(ids.has(proof.id), proof.id).toBe(false);
      ids.add(proof.id);
      expect(proof.imageUrl).toBe(`/proofs/${proof.id}.webp`);
      const file = path.join(ROOT, "public", proof.imageUrl.replace(/^\//, ""));
      expect(existsSync(file), proof.id).toBe(true);
      expect(proof.sourceUrl).toMatch(
        /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/,
      );
      expect(proof.license.length).toBeGreaterThan(0);
      expect(proof.credit.length).toBeGreaterThan(0);
      expect(proof.title.vi.length).toBeGreaterThan(0);
      expect(proof.title.en.length).toBeGreaterThan(0);
    }
    // No loose metadata JSON is left in public/proofs/.
    expect(existsSync(path.join(ROOT, "public/proofs/proofs-manifest.json"))).toBe(
      false,
    );
  });

  it("records the required credits, licenses and documented parts", () => {
    const cmc3 = getPhotoProofById("cmc-3");
    expect(cmc3).toMatchObject({
      license: "Public domain",
      isMonumentDefault: true,
    });
    expect(cmc3?.credit).toContain("André Salles");
    for (const part of [
      "steps",
      "pillar",
      "struts",
      "roofTiles",
      "ridgeOrnament",
      "dauDao",
      "gate",
    ]) {
      expect(cmc3?.partIds).toContain(part);
    }

    const kvc = getPhotoProofById("kvc-1");
    expect(kvc).toMatchObject({
      license: "CC BY-SA 3.0",
      sourceUrl:
        "https://commons.wikimedia.org/wiki/File:Hanoi_Temple_of_Literature_(cropped).jpg",
      isMonumentDefault: true,
    });
    expect(kvc?.partIds).toHaveLength(10);

    const tr4 = getPhotoProofById("tr-4");
    expect(tr4).toMatchObject({
      license: "CC BY-SA 2.0",
      sourceUrl:
        "https://commons.wikimedia.org/wiki/File:DGJ_1873B_-_Turtle_Tower,_Sword_Lake,_Hanoi_(3530561565).jpg",
      isMonumentDefault: true,
    });
    expect(getPhotoProofById("tr-3")?.license).toBe("CC BY-SA 2.0");
    expect(getPhotoProofById("tr-1")?.license).toBe("CC BY 2.0");
    expect(getPhotoProofById("cmc-2")?.license).toBe("CC BY 2.0");
    expect(getPhotoProofById("cmc-1")?.license).toBe("CC BY-SA 2.5");
  });

  it("matches evidence ids first, then documented parts, then the default plate", () => {
    // Evidence photo id wins ordering.
    const pillar = getPhotoProofsForPart("chua-mot-cot", "pillar", ["cmc-2"]);
    expect(pillar.map((p) => p.id)).toEqual(["cmc-2", "cmc-3"]);

    // Two documented plates for the pond, capped at two distinct proofs.
    expect(
      getPhotoProofsForPart("chua-mot-cot", "pond").map((p) => p.id),
    ).toEqual(["cmc-2", "cmc-1"]);

    // A part with one documented plate plus the default fills both slots.
    expect(
      getPhotoProofsForPart("chua-mot-cot", "roofFrame").map((p) => p.id),
    ).toEqual(["cmc-1", "cmc-3"]);

    // Unknown part falls back to the monument default.
    expect(
      getPhotoProofsForPart("chua-mot-cot", "no-such-part").map((p) => p.id),
    ).toEqual(["cmc-3"]);

    // Every Khuê Văn Các part resolves to its single archival plate.
    for (const partId of [
      "plinth",
      "pillars",
      "sunWindows",
      "upperRoof",
      "roofOrnaments",
    ]) {
      expect(
        getPhotoProofsForPart("khue-van-cac", partId).map((p) => p.id),
        partId,
      ).toEqual(["kvc-1"]);
    }

    // Tháp Rùa parts match their close-up elevation first.
    expect(
      getPhotoProofsForPart("thap-rua", "tier1Arcade").map((p) => p.id),
    ).toEqual(["tr-4", "tr-3"]);
    expect(getPhotoProofsForPart("thap-rua", "lakeWater").map((p) => p.id)).toEqual(
      ["tr-3", "tr-1"],
    );

    // Unknown monument returns nothing.
    expect(getPhotoProofsForPart("ngo-mon", "gate")).toEqual([]);
  });
});

describe("Inspector archival visual proof section", () => {
  it("renders the museum-framed plate with caption, credit, license and Wikimedia link", () => {
    render(<Inspector />);
    expect(screen.getByText("Archival visual proof")).toBeTruthy();
    const image = screen.getByAltText("One Pillar Pagoda, Hà Nội (April 1896)");
    expect(image.getAttribute("src")).toBe("/proofs/cmc-3.webp");
    expect(image.getAttribute("loading")).toBe("lazy");
    expect(screen.getByText("André Salles · Apr 1896")).toBeTruthy();
    expect(screen.getByText("Public domain")).toBeTruthy();
    const links = screen.getAllByRole("link", { name: "Wikimedia ↗" });
    expect(links[0].getAttribute("href")).toBe(
      "https://commons.wikimedia.org/wiki/File:One_Pillar_Pagoda,_Hanoi_(April_1896)_Firmin-Andr%C3%A9_Salles.jpg",
    );
    // The pillar also has the 2004 oblique plate, so two proofs render.
    expect(
      screen.getByAltText("One Pillar Pagoda, oblique view (2004)"),
    ).toBeTruthy();
    expect(links).toHaveLength(2);
  });

  it("switches the proof section to Vietnamese", () => {
    useTimber.setState({ lang: "vi" });
    render(<Inspector />);
    expect(screen.getByText("Tư liệu ảnh gốc đối chiếu")).toBeTruthy();
    expect(
      screen.getByAltText("Chùa Một Cột, Hà Nội (tháng 4/1896)"),
    ).toBeTruthy();
    expect(screen.getByText("CC BY-SA 2.5")).toBeTruthy();
  });

  it("renders the Khuê Văn Các archival plate on its parts", () => {
    useTimber.setState({
      ...INITIAL_TIMBER_STATE,
      monumentId: "khue-van-cac",
      selectedPartId: "pillars" as PartId,
    });
    render(<Inspector />);
    const image = screen.getByAltText(
      "Khuê Văn Các, Temple of Literature",
    );
    expect(image.getAttribute("src")).toBe("/proofs/kvc-1.webp");
    expect(screen.getByText("Chuoibk · 2006")).toBeTruthy();
    expect(screen.getByText("CC BY-SA 3.0")).toBeTruthy();
  });
});
