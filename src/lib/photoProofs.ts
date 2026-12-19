import type { Bilingual } from "@/lib/data/schema";

/**
 * Verified Wikimedia Commons archival photographs used as visual proof for
 * the monument parts. Every record cites its Commons file page and license,
 * and lists the parts the photograph best documents so the Inspector can
 * show the matching plate next to the part's paradata.
 */
export type ArchivalPhotoProof = {
  /** Short slug, also the Commons proof id (e.g. `cmc-3`). */
  id: string;
  monumentId: string;
  /** Public URL of the local WebP plate under `/proofs/`. */
  imageUrl: string;
  title: Bilingual;
  /** Photographer and date, e.g. `André Salles · Apr 1896`. */
  credit: string;
  /** License label, e.g. `Public domain`, `CC BY 2.0`, `CC BY-SA 2.0`. */
  license: string;
  sourceUrl: string;
  /** Parts this photograph best documents. */
  partIds: string[];
  /** Marks the monument's primary archival plate. */
  isMonumentDefault?: boolean;
  /** Present-day view chosen for the introduction, independent of the archival default. */
  isIntroPhoto?: boolean;
  cropped?: boolean;
  licenseUrl?: string;
};

const PROOFS: readonly ArchivalPhotoProof[] = [
  // ── Chùa Một Cột ────────────────────────────────────────────────────────
  {
    id: "cmc-3",
    monumentId: "chua-mot-cot",
    imageUrl: "/proofs/cmc-3.webp",
    title: {
      vi: "Chùa Một Cột, Hà Nội (tháng 4/1896)",
      en: "One Pillar Pagoda, Hà Nội (April 1896)",
    },
    credit: "André Salles · Apr 1896",
    license: "Public domain",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:One_Pillar_Pagoda,_Hanoi_(April_1896)_Firmin-Andr%C3%A9_Salles.jpg",
    partIds: [
      "steps",
      "pillar",
      "struts",
      "roofTiles",
      "ridgeOrnament",
      "dauDao",
      "gate",
    ],
    isMonumentDefault: true,
  },
  {
    id: "cmc-2",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    isIntroPhoto: true,
    monumentId: "chua-mot-cot",
    imageUrl: "/proofs/cmc-2.webp",
    title: {
      vi: "Chùa Một Cột nhìn chính diện (2013)",
      en: "One Pillar Pagoda, frontal view (2013)",
    },
    credit: "Staffan Scherz · 2013",
    license: "CC BY 2.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:One_Pillar_Pagoda_Hanoi.jpg",
    partIds: ["pond", "steps", "walls", "columns", "beams"],
  },
  {
    id: "cmc-1",
    monumentId: "chua-mot-cot",
    imageUrl: "/proofs/cmc-1.webp",
    title: {
      vi: "Chùa Một Cột nhìn xiên (2004)",
      en: "One Pillar Pagoda, oblique view (2004)",
    },
    credit: "Thomas Schoch · 2004",
    license: "CC BY-SA 2.5",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:One_Pillar_Pagoda_Hanoi_Vietnam.jpg",
    partIds: ["pillar", "struts", "floorFrame", "roofFrame", "pond"],
  },

  // ── Khuê Văn Các ────────────────────────────────────────────────────────
  {
    id: "kvc-1",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
    isIntroPhoto: true,
    monumentId: "khue-van-cac",
    imageUrl: "/proofs/kvc-1.webp",
    title: {
      vi: "Khuê Văn Các, Văn Miếu – Quốc Tử Giám",
      en: "Khuê Văn Các, Temple of Literature",
    },
    credit: "Chuoibk · 2006",
    license: "CC BY-SA 3.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Hanoi_Temple_of_Literature_(cropped).jpg",
    partIds: [
      "plinth",
      "pillars",
      "lowerBeams",
      "galleryFloor",
      "balustrade",
      "upperWalls",
      "sunWindows",
      "lowerRoof",
      "upperRoof",
      "roofOrnaments",
    ],
    isMonumentDefault: true,
  },

  // ── Tháp Rùa ────────────────────────────────────────────────────────────
  {
    id: "tr-4",
    monumentId: "thap-rua",
    imageUrl: "/proofs/tr-4.webp",
    title: {
      vi: "Tháp Rùa, hồ Hoàn Kiếm (2009)",
      en: "Turtle Tower, Hoàn Kiếm Lake (2009)",
    },
    credit: "Dennis G. Jarvis · 2009",
    license: "CC BY-SA 2.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:DGJ_1873B_-_Turtle_Tower,_Sword_Lake,_Hanoi_(3530561565).jpg",
    partIds: [
      "basePlinth",
      "tier1Arcade",
      "tier1Balustrade",
      "tier2Arcade",
      "tier2Balustrade",
      "tier3Chamber",
      "curvedRoof",
      "roofFinials",
    ],
    isMonumentDefault: true,
  },
  {
    id: "tr-3",
    monumentId: "thap-rua",
    imageUrl: "/proofs/tr-3.webp",
    title: {
      vi: "Tháp Rùa phản chiếu trên hồ Hoàn Kiếm (2012)",
      en: "Turtle Tower reflected in Hoàn Kiếm Lake (2012)",
    },
    credit: "calflier001 · 2012",
    license: "CC BY-SA 2.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:HA_NOI_HOAN_KIEN_LAKE_VIETNAM_FEB_2012_(7024690117).jpg",
    partIds: ["lakeWater", "turtleIslet", "tier1Arcade", "curvedRoof"],
  },
  {
    id: "tr-front",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    cropped: true,
    monumentId: "thap-rua",
    imageUrl: "/proofs/tr-front.webp",
    title: {
      vi: "Mặt trước Tháp Rùa trên gò giữa hồ Hoàn Kiếm",
      en: "Front view of Turtle Tower on the islet in Hoàn Kiếm Lake",
    },
    credit: "Richard Mortel",
    license: "CC BY 2.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Thap_Rua_(Tottoise)_Tower,_Hoan_Kiem_Lake,_Hanoi_(1)_(38442367376).jpg",
    partIds: ["basePlinth", "tier1Arcade", "tier2Arcade", "tier3Chamber", "roofFinials"],
    isIntroPhoto: true,
  },
  {
    id: "tr-1",
    monumentId: "thap-rua",
    imageUrl: "/proofs/tr-1.webp",
    title: {
      vi: "Hồ Hoàn Kiếm với Tháp Rùa (2005)",
      en: "Hoàn Kiếm Lake with Turtle Tower (2005)",
    },
    credit: "Alexis Lê-Quôc · 2005",
    license: "CC BY 2.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Balloons_over_Hoan_Kiem_lake.jpg",
    partIds: ["lakeWater", "turtleIslet"],
  },
];

/** Every archival proof, in display order. */
export const ARCHIVAL_PHOTO_PROOFS: readonly ArchivalPhotoProof[] = PROOFS;

/** Every archival proof of one monument. */
export function getPhotoProofsForMonument(
  monumentId: string,
): ArchivalPhotoProof[] {
  return PROOFS.filter((proof) => proof.monumentId === monumentId);
}

/** Look up one proof by id, or null when unknown. */
export function getPhotoProofById(id: string): ArchivalPhotoProof | null {
  return PROOFS.find((proof) => proof.id === id) ?? null;
}

/**
 * The up-to-two archival plates to show for one part: plates bound as
 * evidence first, then plates whose `partIds` list the part, then the
 * monument's default plate as fallback. Distinct proofs only, in that order.
 */
export function getPhotoProofsForPart(
  monumentId: string,
  partId: string,
  evidencePhotoIds: readonly string[] = [],
): ArchivalPhotoProof[] {
  const proofs = getPhotoProofsForMonument(monumentId);
  if (proofs.length === 0) {
    return [];
  }
  const evidence = new Set(evidencePhotoIds);
  const ordered: ArchivalPhotoProof[] = [];
  const seen = new Set<string>();
  const push = (proof: ArchivalPhotoProof) => {
    if (ordered.length >= 2 || seen.has(proof.id)) {
      return;
    }
    seen.add(proof.id);
    ordered.push(proof);
  };
  for (const proof of proofs) {
    if (evidence.has(proof.id)) {
      push(proof);
    }
  }
  for (const proof of proofs) {
    if (proof.partIds.includes(partId)) {
      push(proof);
    }
  }
  for (const proof of proofs) {
    if (proof.isMonumentDefault === true) {
      push(proof);
    }
  }
  return ordered;
}
