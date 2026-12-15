import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Source } from "@/lib/data/schema";
import { getBuilding, getSource } from "@/lib/data/load";
import { PARTS } from "@/geometry/parts";
import { STRINGS } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { InfoPanel } from "@/ui/InfoPanel";

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  useView.setState({ lang: "vi", selectedPart: null });
});

/** Every source cited by a part, in first-cited order, without duplicates. */
function sourcesFor(partId: keyof typeof PARTS): Source[] {
  const building = getBuilding();
  const seen = new Set<string>();
  const sources: Source[] = [];
  for (const key of PARTS[partId].paramKeys) {
    for (const id of building.params[key].sourceIds) {
      if (!seen.has(id)) {
        seen.add(id);
        sources.push(getSource(id));
      }
    }
  }
  return sources;
}

describe("InfoPanel", () => {
  it("shows the Vietnamese label, measured values and sources for the pillar", () => {
    useView.setState({ lang: "vi", selectedPart: "pillar" });
    render(<InfoPanel />);

    expect(screen.getByText(PARTS.pillar.label.vi)).toBeTruthy();
    expect(screen.getByText("4 m")).toBeTruthy();
    expect(screen.getByText("1.2 m")).toBeTruthy();

    for (const source of sourcesFor("pillar")) {
      const links = screen.getAllByText(source.title);
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) {
        expect(link.closest("a")?.getAttribute("href")).toBe(source.url);
      }
    }
  });

  it("shows no estimate badge when every parameter is sourced", () => {
    useView.setState({ lang: "vi", selectedPart: "pillar" });
    render(<InfoPanel />);

    expect(screen.queryByText(STRINGS["info.estimated"].vi)).toBeNull();
  });

  it("marks estimated parameters with the badge and their note", () => {
    useView.setState({ lang: "vi", selectedPart: "roofTiles" });
    render(<InfoPanel />);

    expect(
      screen.getAllByText(STRINGS["info.estimated"].vi).length,
    ).toBeGreaterThan(0);
    const note = getBuilding().params["roof.height"].note;
    expect(note).toBeDefined();
    expect(screen.getAllByText(note!.vi).length).toBeGreaterThan(0);
  });

  it("switches label and badge to English", () => {
    useView.setState({ lang: "en", selectedPart: "pillar" });
    render(<InfoPanel />);

    expect(screen.getByText("Stone pillar")).toBeTruthy();
    expect(screen.getAllByText("4 m").length).toBeGreaterThan(0);
  });

  it("shows the English estimate badge for an estimated part", () => {
    useView.setState({ lang: "en", selectedPart: "roofTiles" });
    render(<InfoPanel />);

    expect(
      screen.getAllByText(STRINGS["info.estimated"].en).length,
    ).toBeGreaterThan(0);
  });

  it("clears the selection when the close button is pressed", () => {
    useView.setState({ lang: "vi", selectedPart: "pillar" });
    render(<InfoPanel />);

    fireEvent.click(
      screen.getByRole("button", { name: STRINGS["info.close"].vi }),
    );

    expect(useView.getState().selectedPart).toBeNull();
    expect(screen.queryByText(PARTS.pillar.label.vi)).toBeNull();
  });

  it("renders nothing when no part is selected", () => {
    useView.setState({ selectedPart: null });
    const { container } = render(<InfoPanel />);

    expect(container.innerHTML).toBe("");
  });
});
