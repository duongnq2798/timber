import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getSource } from "@/lib/data/load";
import { STRINGS } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { getEra } from "@/lib/timeline";
import { resetPanelState } from "@/ui/panelState";
import { Timeline } from "@/ui/Timeline";

beforeEach(() => {
  act(() => {
    useView.setState({ lang: "vi", eraId: "today", exploded: false });
  });
  window.localStorage.clear();
  resetPanelState();
});

afterEach(() => {
  cleanup();
});

describe("Timeline", () => {
  it("renders one stop for every era", () => {
    render(<Timeline />);
    const stops = screen
      .getAllByRole("button")
      .filter((button) => button.hasAttribute("aria-pressed"));
    expect(stops).toHaveLength(10);
  });

  it("moves one era per arrow key and stays put at the ends", () => {
    render(<Timeline />);
    const slider = screen.getByRole("slider");

    // Today is the last era, so moving right cannot go any further.
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(useView.getState().eraId).toBe("today");

    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(useView.getState().eraId).toBe("monument");
  });

  it("still moves with arrow keys after a stop is clicked", () => {
    render(<Timeline />);
    const stop = screen.getByRole("button", { name: /1955/ });

    fireEvent.click(stop);
    expect(useView.getState().eraId).toBe("rebuilt");

    // The key event is dispatched on the stop button; the handler on the
    // wrapping section catches the bubbled event even though focus is not on
    // the slider.
    fireEvent.keyDown(stop, { key: "ArrowRight" });
    expect(useView.getState().eraId).toBe("monument");
  });

  it("shows the founding caption, its form note and source links", () => {
    act(() => {
      useView.setState({ eraId: "founding" });
    });
    render(<Timeline />);

    const era = getEra("founding");
    expect(screen.getByText(era.caption.vi)).toBeTruthy();
    expect(
      screen.getByText(STRINGS["timeline.formUndocumented"].vi),
    ).toBeTruthy();

    for (const id of era.sourceIds) {
      const source = getSource(id);
      const link = screen.getByRole("link", { name: source.title });
      expect(link.getAttribute("href")).toBe(source.url);
    }
  });

  it("shows the 1954 date in the current language", () => {
    act(() => {
      useView.setState({ eraId: "destroyed", lang: "vi" });
    });
    const { rerender } = render(<Timeline />);
    expect(screen.getByText(/11 tháng 9 năm 1954/)).toBeTruthy();

    act(() => {
      useView.setState({ lang: "en" });
    });
    rerender(<Timeline />);
    expect(screen.getByText(/11 September 1954/)).toBeTruthy();
  });
});
