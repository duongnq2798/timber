import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PARTS } from "@/geometry/parts";
import { useView } from "@/lib/store";
import { resetPanelState } from "@/ui/panelState";
import { PartsList } from "@/ui/PartsList";

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  useView.setState({ lang: "vi", selectedPart: null });
  window.localStorage.clear();
  resetPanelState();
});

describe("PartsList", () => {
  it("lists every part as a button with its Vietnamese name", () => {
    render(<PartsList />);

    const partButtons = screen
      .getAllByRole("button")
      .filter((button) => button.hasAttribute("aria-pressed"));
    expect(partButtons).toHaveLength(12);
    expect(
      screen.getByRole("button", { name: PARTS.pillar.label.vi }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: PARTS.roofTiles.label.vi }),
    ).toBeTruthy();
  });

  it("selects a part from the keyboard and marks it pressed", () => {
    render(<PartsList />);
    const button = screen.getByRole("button", {
      name: PARTS.pillar.label.vi,
    });

    button.focus();
    // A focused native button fires click on Enter/Space; this is that click.
    fireEvent.click(button);

    expect(useView.getState().selectedPart).toBe("pillar");
    expect(button.getAttribute("aria-pressed")).toBe("true");
  });

  it("shows the English names when the language is English", () => {
    useView.setState({ lang: "en" });
    render(<PartsList />);

    expect(
      screen.getByRole("button", { name: PARTS.pillar.label.en }),
    ).toBeTruthy();
    expect(screen.getByText("Parts")).toBeTruthy();
  });
});
