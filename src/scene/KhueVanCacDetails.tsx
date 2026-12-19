"use client";

import type { JSX } from "react";
import {
  KVC_DETAILS_MONUMENT_ID,
  KVC_DETAIL_HOSTS,
  type KvcDetailGroup,
} from "@/geometry/kvcDetails";
import { useTimber, type ViewMode } from "@/lib/store";
import { ManifestDetailLayer, detailGroupVisible } from "./ManifestDetailLayer";

/**
 * Whether one Khuê Văn Các detail group shows: always in overview, never in
 * explode (its host part lifts away), and in build once the host part has
 * landed. Kept as the Khuê Văn Các-named entry point over the generic
 * `detailGroupVisible` used by the manifest detail layer.
 */
export function kvcDetailVisible(
  group: KvcDetailGroup,
  mode: ViewMode,
  buildProgress: number,
): boolean {
  return detailGroupVisible(
    KVC_DETAILS_MONUMENT_ID,
    KVC_DETAIL_HOSTS[group],
    mode,
    buildProgress,
  );
}

/**
 * Stage 6.5 component details of Khuê Văn Các (carved pillar reliefs, hoành
 * phi, câu đối, pierced gallery frieze, hanging lantern, đầu đao finials).
 * Delegates to the declarative `ManifestDetailLayer`, whose registered
 * `KVC_DETAIL_SPEC` reuses the calibrated `kvcDetails.ts` transforms.
 */
export function KhueVanCacDetails(): JSX.Element | null {
  const monumentId = useTimber((state) => state.monumentId);
  if (monumentId !== KVC_DETAILS_MONUMENT_ID) {
    return null;
  }
  return <ManifestDetailLayer monumentId={KVC_DETAILS_MONUMENT_ID} />;
}
