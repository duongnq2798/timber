import type { Bilingual } from "@/lib/data/schema";
import { listMonuments } from "@/lib/monument";

export type RegionId = "bac" | "trung" | "nam";
export type RegionFilterId = "all" | RegionId;
export type AtlasStatus = "live" | "planned";

export type AtlasMonument = {
  id: string;
  index: string;
  slug: string;
  name: Bilingual;
  location: Bilingual;
  year: number;
  region: RegionId;
  status: AtlasStatus;
  description: Bilingual;
  illustration: string;
  /** Dot position in the Vietnam map's 520 x 640 viewBox. */
  mapX: number;
  mapY: number;
  partCount: number | null;
};

type AtlasEntry = Omit<AtlasMonument, "status" | "partCount">;

export const VIETNAM_MAP_WIDTH = 520;
export const VIETNAM_MAP_HEIGHT = 640;

export const REGION_FILTERS: readonly {
  id: RegionFilterId;
  label: Bilingual;
}[] = [
  { id: "all", label: { vi: "Tất cả", en: "All" } },
  { id: "bac", label: { vi: "Bắc Bộ", en: "North" } },
  { id: "trung", label: { vi: "Trung Bộ", en: "Central" } },
  { id: "nam", label: { vi: "Nam Bộ", en: "South" } },
];

/** The six heritage monuments of the atlas, in museum catalogue order. */
export const ATLAS_ENTRIES: readonly AtlasEntry[] = [
  {
    id: "chua-mot-cot",
    index: "01",
    slug: "chua-mot-cot",
    name: { vi: "Chùa Một Cột", en: "One Pillar Pagoda" },
    location: { vi: "Hà Nội", en: "Hà Nội" },
    year: 1049,
    region: "bac",
    description: {
      vi: "Ngôi chùa gỗ trên một cột đá giữa hồ Linh Chiểu, biểu tượng của Hà Nội.",
      en: "A wooden shrine on a single stone pillar in Linh Chiểu Pond, a symbol of Hà Nội.",
    },
    illustration: "chua-mot-cot",
    mapX: 160,
    mapY: 116,
  },
  {
    id: "khue-van-cac",
    index: "02",
    slug: "khue-van-cac",
    name: { vi: "Khuê Văn Các", en: "Khue Van Cac" },
    location: { vi: "Hà Nội", en: "Hà Nội" },
    year: 1805,
    region: "bac",
    description: {
      vi: "Gác văn vuông tám mái tại Văn Miếu – Quốc Tử Giám, Hà Nội.",
      en: "A square eight-roof pavilion at the Temple of Literature, Hà Nội.",
    },
    illustration: "khue-van-cac",
    mapX: 188,
    mapY: 96,
  },
  {
    id: "thap-rua",
    index: "03",
    slug: "thap-rua",
    name: { vi: "Tháp Rùa", en: "Turtle Tower" },
    location: { vi: "Hà Nội", en: "Hà Nội" },
    year: 1886,
    region: "bac",
    description: {
      vi: "Tháp cổ ba tầng giữa hồ Hoàn Kiếm, Hà Nội.",
      en: "A three-tier tower on an islet in Hoàn Kiếm Lake, Hà Nội.",
    },
    illustration: "thap-rua",
    mapX: 176,
    mapY: 132,
  },
  {
    id: "ngo-mon",
    index: "04",
    slug: "ngo-mon",
    name: { vi: "Ngọ Môn", en: "Ngo Mon Gate" },
    location: { vi: "Huế", en: "Huế" },
    year: 1833,
    region: "trung",
    description: {
      vi: "Cổng chính năm lối vào Hoàng thành Huế.",
      en: "The five-passage main gate of the Huế Imperial Citadel.",
    },
    illustration: "ngo-mon",
    mapX: 246,
    mapY: 292,
  },
  {
    id: "chua-cau",
    index: "05",
    slug: "chua-cau",
    name: { vi: "Chùa Cầu", en: "Japanese Covered Bridge" },
    location: { vi: "Hội An", en: "Hội An" },
    year: 1593,
    region: "trung",
    description: {
      vi: "Cây cầu gỗ mái ngói có chùa nhỏ ở Hội An.",
      en: "A roofed wooden bridge with a small shrine in Hội An.",
    },
    illustration: "chua-cau",
    mapX: 274,
    mapY: 320,
  },
  {
    id: "chua-giac-lam",
    index: "06",
    slug: "chua-giac-lam",
    name: { vi: "Chùa Giác Lâm", en: "Giac Lam Pagoda" },
    location: { vi: "TP. HCM", en: "Ho Chi Minh City" },
    year: 1744,
    region: "nam",
    description: {
      vi: "Ngôi chùa cổ nhất Sài Gòn – Gia Định.",
      en: "The oldest pagoda in Sài Gòn – Gia Định.",
    },
    illustration: "chua-giac-lam",
    mapX: 206,
    mapY: 520,
  },
];

/** Attach live/planned status from the set of registered monument ids. */
export function resolveAtlasMonuments(
  registeredIds: ReadonlySet<string>,
): AtlasMonument[] {
  const registry = listMonuments();
  return ATLAS_ENTRIES.map((entry) => {
    const registered = registeredIds.has(entry.id);
    const registeredEntry = registry.find((monument) => monument.id === entry.id);
    return {
      ...entry,
      status: registered ? "live" : "planned",
      partCount: registered ? (registeredEntry?.partIds.length ?? null) : null,
    };
  });
}

/** The atlas catalogue with status derived from data/monuments.json. */
export function getAtlasMonuments(): AtlasMonument[] {
  return resolveAtlasMonuments(
    new Set(listMonuments().map((monument) => monument.id)),
  );
}

export function filterAtlasMonuments(
  monuments: readonly AtlasMonument[],
  region: RegionFilterId,
): AtlasMonument[] {
  if (region === "all") {
    return [...monuments];
  }
  return monuments.filter((monument) => monument.region === region);
}
