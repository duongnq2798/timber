import type { Bilingual } from "@/lib/data/schema";
import { listMonuments } from "@/lib/monument";
import {
  VIETNAM_MAP_HEIGHT,
  VIETNAM_MAP_WIDTH,
  projectVietnamLonLat,
} from "@/lib/vietnamGeo";

export type RegionId = "bac" | "trung" | "nam";
export type RegionFilterId = "all" | RegionId;
export type AtlasStatus = "live" | "planned";

/** WGS-84 geographic coordinate of a monument. */
export type GeoPoint = { readonly lat: number; readonly lon: number };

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
  /** True WGS-84 location, projected onto the map at render time. */
  geo: GeoPoint;
  /** Dot position in the Vietnam map's 520 x 680 viewBox. */
  mapX: number;
  mapY: number;
  partCount: number | null;
};

export type AtlasEntry = Omit<AtlasMonument, "status" | "partCount">;
type AtlasSeed = Omit<AtlasEntry, "mapX" | "mapY">;

export { VIETNAM_MAP_WIDTH, VIETNAM_MAP_HEIGHT };

/** Monuments projected closer than this are treated as one urban cluster. */
const CLUSTER_THRESHOLD_PX = 14;
/** Distance each clustered dot sits from the cluster's true map anchor (<= 11 px). */
const CLUSTER_RADIUS_PX = 7.5;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Lay out atlas dots: exact LCC projection of each WGS-84 coordinate, with a
 * bounded radial offset only for monuments that would otherwise overlap.
 */
function layoutAtlasEntries(seeds: readonly AtlasSeed[]): AtlasEntry[] {
  const projected = seeds.map((seed) => projectVietnamLonLat(seed.geo.lon, seed.geo.lat));
  const parent = seeds.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    return root;
  };
  for (let i = 0; i < projected.length; i += 1) {
    for (let j = i + 1; j < projected.length; j += 1) {
      const distance = Math.hypot(
        projected[i].x - projected[j].x,
        projected[i].y - projected[j].y,
      );
      if (distance < CLUSTER_THRESHOLD_PX) {
        parent[find(i)] = find(j);
      }
    }
  }
  const groups = new Map<number, number[]>();
  seeds.forEach((_, index) => {
    const root = find(index);
    groups.set(root, [...(groups.get(root) ?? []), index]);
  });
  const positions = projected.map((point) => ({ x: point.x, y: point.y }));
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const anchorX =
      members.reduce((sum, index) => sum + projected[index].x, 0) / members.length;
    const anchorY =
      members.reduce((sum, index) => sum + projected[index].y, 0) / members.length;
    members.forEach((index, slot) => {
      const angle = -Math.PI / 2 + (slot * 2 * Math.PI) / members.length;
      positions[index] = {
        x: anchorX + Math.cos(angle) * CLUSTER_RADIUS_PX,
        y: anchorY + Math.sin(angle) * CLUSTER_RADIUS_PX,
      };
    });
  }
  return seeds.map((seed, index) => ({
    ...seed,
    mapX: round1(positions[index].x),
    mapY: round1(positions[index].y),
  }));
}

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
const ATLAS_SEEDS: readonly AtlasSeed[] = [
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
    geo: { lat: 21.0359, lon: 105.8336 },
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
    geo: { lat: 21.0285, lon: 105.8355 },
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
    geo: { lat: 21.0288, lon: 105.8523 },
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
    geo: { lat: 16.4674, lon: 107.579 },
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
    geo: { lat: 15.8772, lon: 108.326 },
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
      vi: "Ngôi chùa cổ nhất Thành phố Hồ Chí Minh.",
      en: "The oldest pagoda in Ho Chi Minh City.",
    },
    illustration: "chua-giac-lam",
    geo: { lat: 10.781, lon: 106.6462 },
  },
];

/** The six heritage monuments of the atlas with projected map positions. */
export const ATLAS_ENTRIES: readonly AtlasEntry[] = layoutAtlasEntries(ATLAS_SEEDS);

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
