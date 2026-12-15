import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PARTS } from "@/geometry/parts";
import { STRINGS } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { Dock } from "@/ui/Dock";
import { FocusToggle } from "@/ui/FocusToggle";
import { resetInterfaceHidden } from "@/ui/interfaceState";
import {
  PANEL_STORAGE_KEY,
  resetPanelState,
  setPanelCollapsed,
} from "@/ui/panelState";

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

const regions = (): (Element | null)[] => [
  document.querySelector('[data-dock-region="left"]'),
  document.querySelector('[data-dock-region="timeline"]'),
  document.querySelector('[data-dock-region="right"]'),
  document.querySelector('[data-dock-region="sheet"]'),
];

/** The header toggle and the dock together, as the page renders them. */
function renderUi(): void {
  render(
    <>
      <FocusToggle />
      <Dock />
    </>,
  );
}

beforeEach(() => {
  useView.setState({ lang: "vi", selectedPart: null, exploded: false });
  window.localStorage.clear();
  resetPanelState();
  resetInterfaceHidden();
  setViewport(1280, 800);
});

afterEach(() => {
  cleanup();
});

describe("hide interface (H)", () => {
  it("hides every panel and restores them with H", () => {
    renderUi();
    expect(regions().some((region) => region !== null)).toBe(true);

    fireEvent.keyDown(window, { key: "h" });
    expect(regions().every((region) => region === null)).toBe(true);
    // The toggle itself stays available.
    expect(
      screen.getByRole("button", { name: STRINGS["interface.show"].vi }),
    ).toBeTruthy();

    fireEvent.keyDown(window, { key: "h" });
    expect(document.querySelector('[data-dock-region="left"]')).not.toBeNull();
  });

  it("ignores H while typing in the guide input", () => {
    setPanelCollapsed("guide", false);
    renderUi();
    const input = screen.getByLabelText(STRINGS["guide.placeholder"].vi);

    fireEvent.keyDown(input, { key: "h" });

    expect(document.querySelector('[data-dock-region="left"]')).not.toBeNull();
  });

  it("toggles from the header focus button", () => {
    renderUi();

    fireEvent.click(
      screen.getByRole("button", { name: STRINGS["interface.hide"].vi }),
    );
    expect(document.querySelector('[data-dock-region="left"]')).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: STRINGS["interface.show"].vi }),
    );
    expect(document.querySelector('[data-dock-region="left"]')).not.toBeNull();
  });
});

describe("panel collapse", () => {
  it("persists the parts state to localStorage", () => {
    setPanelCollapsed("parts", true);

    const stored = window.localStorage.getItem(PANEL_STORAGE_KEY);
    expect(stored).not.toBeNull();
    expect(JSON.parse(stored!)).toMatchObject({ parts: true });
  });

  it("collapses a panel to a pill and expands it on click", () => {
    setPanelCollapsed("parts", true);
    renderUi();

    expect(
      screen.queryByRole("button", { name: PARTS.pillar.label.vi }),
    ).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: STRINGS["parts.label"].vi }),
    );
    expect(
      screen.getByRole("button", { name: PARTS.pillar.label.vi }),
    ).toBeTruthy();
  });

  it("starts the guide collapsed even when storage said it was open", () => {
    window.localStorage.setItem(
      PANEL_STORAGE_KEY,
      JSON.stringify({ parts: false, timeline: false, guide: false }),
    );
    resetPanelState();
    renderUi();

    // The guide must never open by itself and cover the pagoda.
    expect(screen.queryByLabelText(STRINGS["guide.placeholder"].vi)).toBeNull();
    expect(
      screen.getByRole("button", { name: STRINGS["guide.title"].vi }),
    ).toBeTruthy();
  });

  it("starts parts and guide collapsed below 1024 px", () => {
    setViewport(390, 844);
    renderUi();

    // Mobile sheet shows the parts tab; the parts chips are collapsed away.
    expect(document.querySelector('[data-dock-region="sheet"]')).not.toBeNull();
    expect(
      screen.queryByRole("button", { name: PARTS.pillar.label.vi }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: STRINGS["parts.label"].vi }),
    ).toBeTruthy();
  });
});
