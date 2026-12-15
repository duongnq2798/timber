/**
 * Pure geometry for the UI dock. The dock is positioned with inline styles
 * derived from this module, so the layout can be tested without a browser's
 * layout engine: pass a viewport size and inspect the returned rectangles.
 */

export type Rect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type DockMode = "desktop" | "mobile";

export type DockLayout = {
  mode: DockMode;
  /** Desktop: parts rail on the left. */
  left: Rect | null;
  /** Desktop: guide card (or info panel) on the right. */
  right: Rect | null;
  /** Desktop: timeline bar across the free width. */
  timeline: Rect | null;
  /** Mobile: tabbed bottom sheet. */
  sheet: Rect | null;
};

export const DOCK = {
  margin: 16,
  gap: 12,
  /** Space kept clear at the top so no panel overlaps the title block. */
  headerClearance: 104,
  leftWidth: 184,
  leftHeight: 384,
  rightWidth: 300,
  rightTop: 72,
  collapsedGuideHeight: 44,
  openGuideHeight: 280,
  timelineHeight: 84,
  mobileBreakpoint: 768,
  sheetMaxHeight: 380,
  sheetRatio: 0.46,
} as const;

/** Do two rectangles share any area? Edges that only touch do not count. */
export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

/**
 * Lay out the dock for a viewport. Below `mobileBreakpoint` the dock becomes a
 * single bottom sheet; above it, the left rail, timeline and right card are
 * placed so that they never overlap.
 */
export function dockLayout(
  width: number,
  height: number,
  guideOpen = false,
): DockLayout {
  if (width < DOCK.mobileBreakpoint) {
    const sheetHeight = Math.min(
      DOCK.sheetMaxHeight,
      Math.round(height * DOCK.sheetRatio),
    );
    return {
      mode: "mobile",
      left: null,
      right: null,
      timeline: null,
      sheet: { x: 0, y: height - sheetHeight, width, height: sheetHeight },
    };
  }

  const timelineX = DOCK.margin + DOCK.leftWidth + DOCK.gap;
  const timeline: Rect = {
    x: timelineX,
    y: height - DOCK.margin - DOCK.timelineHeight,
    width: width - timelineX - DOCK.margin - DOCK.rightWidth - DOCK.gap,
    height: DOCK.timelineHeight,
  };

  // Keep the rail clear of the title block at the top and of the timeline at
  // the bottom; on short viewports it shrinks and scrolls (without a visible
  // scrollbar) rather than overlapping either.
  const leftTop = Math.max(
    DOCK.headerClearance,
    Math.round((height - DOCK.leftHeight) / 2),
  );
  const leftHeight = Math.max(
    DOCK.collapsedGuideHeight,
    Math.min(DOCK.leftHeight, timeline.y - DOCK.gap - leftTop),
  );
  const left: Rect = {
    x: DOCK.margin,
    y: leftTop,
    width: DOCK.leftWidth,
    height: leftHeight,
  };

  const rightX = width - DOCK.margin - DOCK.rightWidth;
  const rightBottom = timeline.y - DOCK.gap;
  const rightHeight = guideOpen
    ? Math.max(
        DOCK.collapsedGuideHeight,
        Math.min(DOCK.openGuideHeight, rightBottom - DOCK.rightTop),
      )
    : DOCK.collapsedGuideHeight;
  const right: Rect = {
    x: rightX,
    y: DOCK.rightTop,
    width: DOCK.rightWidth,
    height: rightHeight,
  };

  return { mode: "desktop", left, right, timeline, sheet: null };
}

/**
 * Fraction of the viewport covered by the desktop side panels (left rail plus
 * guide card). The timeline is a slim bar and is measured separately.
 */
export function panelCoverage(
  layout: DockLayout,
  width: number,
  height: number,
): number {
  const area = width * height;
  if (area <= 0) {
    return 0;
  }
  let covered = 0;
  if (layout.left !== null) {
    covered += layout.left.width * layout.left.height;
  }
  if (layout.right !== null) {
    covered += layout.right.width * layout.right.height;
  }
  return covered / area;
}
