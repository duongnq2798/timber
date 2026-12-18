import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PARTS, type PartId } from "@/geometry/parts";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import { PartsDrawer } from "@/ui/PartsDrawer";

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE });
});

afterEach(() => {
  cleanup();
});

describe("PartsDrawer", () => {
  it("is closed by default and opens from Parts", () => {
    render(<PartsDrawer />);
    const trigger = screen.getByRole("button", { name: "Parts" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("region", { name: "Parts" })).toBeNull();

    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const region = screen.getByRole("region", { name: "Parts" });
    expect(region).toBeTruthy();
    for (const id of Object.keys(PARTS) as PartId[]) {
      expect(
        screen.getByRole("button", { name: PARTS[id].label.en }),
      ).toBeTruthy();
    }
  });

  it("shows the Vietnamese labels when lang is vi", () => {
    useTimber.setState({ lang: "vi" });
    render(<PartsDrawer />);
    const trigger = screen.getByRole("button", { name: "Bộ phận" });
    fireEvent.click(trigger);
    expect(screen.getByRole("region", { name: "Bộ phận" })).toBeTruthy();
    for (const id of Object.keys(PARTS) as PartId[]) {
      expect(
        screen.getByRole("button", { name: PARTS[id].label.vi }),
      ).toBeTruthy();
    }
  });

  it("selects a part and closes the drawer", () => {
    render(<PartsDrawer />);
    fireEvent.click(screen.getByRole("button", { name: "Parts" }));
    fireEvent.click(screen.getByRole("button", { name: "Stone pillar" }));
    expect(useTimberState().selectedPartId).toBe("pillar");
    expect(useTimber.getState().partsDrawerOpen).toBe(false);
  });

  it("closes from the close button and restores focus to the trigger", async () => {
    render(<PartsDrawer />);
    const trigger = screen.getByRole("button", { name: "Parts" });
    trigger.focus();
    fireEvent.click(trigger);
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: PARTS.pond.label.en }),
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "Close parts list" }));
    expect(useTimber.getState().partsDrawerOpen).toBe(false);
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it("returns focus to the trigger after selecting a part", async () => {
    render(<PartsDrawer />);
    const trigger = screen.getByRole("button", { name: "Parts" });
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Stone pillar" }));
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });
});

function useTimberState() {
  return useTimber.getState();
}
