import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PARTS } from "@/geometry/parts";
import { STRINGS } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { Dock } from "@/ui/Dock";
import { resetPanelState } from "@/ui/panelState";
import {
  DOCK,
  dockLayout,
  panelCoverage,
  rectsIntersect,
  type DockLayout,
  type Rect,
} from "@/ui/dockLayout";

function regions(layout: DockLayout): Rect[] {
  return [layout.left, layout.right, layout.timeline, layout.sheet].filter(
    (rect): rect is Rect => rect !== null,
  );
}

describe("dockLayout", () => {
  it("places the desktop regions without overlap", () => {
    for (const [width, height] of [
      [1280, 800],
      [1024, 768],
    ] as const) {
      for (const guideOpen of [false, true]) {
        const layout = dockLayout(width, height, guideOpen);
        const rects = regions(layout);
        expect(rects).toHaveLength(3);
        for (let i = 0; i < rects.length; i += 1) {
          for (let j = i + 1; j < rects.length; j += 1) {
            expect(rectsIntersect(rects[i], rects[j])).toBe(false);
          }
        }
      }
    }
  });

  it("keeps the desktop side panels within a quarter of the viewport", () => {
    for (const [width, height] of [
      [1280, 800],
      [1024, 768],
    ] as const) {
      for (const guideOpen of [false, true]) {
        const layout = dockLayout(width, height, guideOpen);
        expect(panelCoverage(layout, width, height)).toBeLessThanOrEqual(0.25);
      }
    }
  });

  it("keeps all default desktop chrome within a quarter of the viewport", () => {
    for (const [width, height] of [
      [1280, 800],
      [1024, 768],
    ] as const) {
      const layout = dockLayout(width, height, false);
      const covered = regions(layout).reduce(
        (sum, rect) => sum + rect.width * rect.height,
        0,
      );
      expect(covered / (width * height)).toBeLessThanOrEqual(0.25);
    }
  });

  it("switches to a single bottom sheet on mobile", () => {
    const width = 390;
    const height = 844;
    const layout = dockLayout(width, height);

    expect(layout.mode).toBe("mobile");
    expect(layout.left).toBeNull();
    expect(layout.right).toBeNull();
    expect(layout.timeline).toBeNull();
    expect(layout.sheet).not.toBeNull();
    const sheet = layout.sheet!;
    expect(sheet.width).toBe(width);
    expect(sheet.y + sheet.height).toBe(height);
    expect(sheet.height).toBeLessThanOrEqual(DOCK.sheetMaxHeight);
  });

  it("grows the guide card when it is open, without touching the timeline", () => {
    const closed = dockLayout(1280, 800, false);
    const open = dockLayout(1280, 800, true);

    expect(open.right!.height).toBeGreaterThan(closed.right!.height);
    expect(rectsIntersect(open.right!, open.timeline!)).toBe(false);
  });

  it("keeps the parts rail clear of the title block on a short window", () => {
    for (const guideOpen of [false, true]) {
      const layout = dockLayout(857, 436, guideOpen);
      expect(layout.left!.y).toBeGreaterThanOrEqual(DOCK.headerClearance);
      expect(layout.left!.y + layout.left!.height).toBeLessThanOrEqual(
        layout.timeline!.y,
      );
      expect(rectsIntersect(layout.left!, layout.timeline!)).toBe(false);
    }
  });
});

describe("Dock", () => {
  const originalWidth = window.innerWidth;
  const originalHeight = window.innerHeight;

  function setViewport(width: number, height: number): void {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: width,
    });
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      value: height,
    });
  }

  beforeEach(() => {
    useView.setState({
      lang: "vi",
      selectedPart: null,
      exploded: false,
    });
    window.localStorage.clear();
    resetPanelState();
    setViewport(1280, 800);
  });

  afterEach(() => {
    cleanup();
    setViewport(originalWidth, originalHeight);
  });

  it("renders the desktop rail, timeline and guide card", () => {
    render(<Dock />);

    expect(document.querySelector('[data-dock-region="left"]')).not.toBeNull();
    expect(
      document.querySelector('[data-dock-region="timeline"]'),
    ).not.toBeNull();
    expect(document.querySelector('[data-dock-region="right"]')).not.toBeNull();
    expect(document.querySelector('[data-dock-region="sheet"]')).toBeNull();
  });

  it("opens the guide by default on desktop and collapses it to a pill", () => {
    render(<Dock />);

    // At 1280 px every panel starts open.
    expect(
      screen.getByLabelText(STRINGS["guide.placeholder"].vi),
    ).toBeTruthy();

    const right = document.querySelector(
      '[data-dock-region="right"]',
    ) as HTMLElement;
    fireEvent.click(
      within(right).getByRole("button", {
        name: STRINGS["panel.collapse"].vi,
      }),
    );
    expect(screen.queryByLabelText(STRINGS["guide.placeholder"].vi)).toBeNull();

    // The pill expands the guide again.
    fireEvent.click(
      screen.getByRole("button", { name: STRINGS["guide.title"].vi }),
    );
    expect(
      screen.getByLabelText(STRINGS["guide.placeholder"].vi),
    ).toBeTruthy();
  });

  it("replaces the guide card with the info panel when a part is selected", () => {
    useView.setState({ selectedPart: "pillar" });
    render(<Dock />);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(PARTS.pillar.label.vi)).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: STRINGS["guide.title"].vi }),
    ).toBeNull();

    // The card grows from its collapsed header to hold the info panel.
    const right = document.querySelector(
      '[data-dock-region="right"]',
    ) as HTMLElement;
    expect(Number.parseFloat(right.style.height)).toBeGreaterThan(
      DOCK.collapsedGuideHeight,
    );
  });

  it("renders a tabbed bottom sheet on mobile", () => {
    setViewport(390, 844);
    render(<Dock />);

    expect(document.querySelector('[data-dock-region="sheet"]')).not.toBeNull();
    expect(document.querySelector('[data-dock-region="left"]')).toBeNull();
    expect(screen.getByRole("tablist")).toBeTruthy();
    expect(screen.getAllByRole("tab")).toHaveLength(3);

    // Below 1024 px the parts panel starts collapsed: a pill, not the chips.
    expect(
      screen.queryByRole("button", { name: PARTS.pillar.label.vi }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: STRINGS["parts.label"].vi }),
    );
    expect(
      screen.getByRole("button", { name: PARTS.pillar.label.vi }),
    ).toBeTruthy();

    // The timeline stays open.
    fireEvent.click(
      screen.getByRole("tab", { name: STRINGS["timeline.label"].vi }),
    );
    expect(screen.getByRole("slider")).toBeTruthy();

    // The guide also starts collapsed and expands from its pill.
    fireEvent.click(
      screen.getByRole("tab", { name: STRINGS["dock.guideTab"].vi }),
    );
    expect(screen.queryByLabelText(STRINGS["guide.placeholder"].vi)).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: STRINGS["guide.title"].vi }),
    );
    expect(
      screen.getByLabelText(STRINGS["guide.placeholder"].vi),
    ).toBeTruthy();
  });
});
