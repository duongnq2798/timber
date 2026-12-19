import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getTimelineEvents } from "@/lib/data/timeline";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import { BLUEPRINT_SVG_PATH, InfoSheet } from "@/ui/InfoSheet";

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE });
});

afterEach(() => {
  cleanup();
});

describe("InfoSheet", () => {
  it("is closed by default", () => {
    render(<InfoSheet />);
    const trigger = screen.getByRole("button", { name: "About" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens a text sheet with the intro and the 1049 -> today events", () => {
    render(<InfoSheet />);
    fireEvent.click(screen.getByRole("button", { name: "About" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText(/One Pillar Pagoda \(Liên Hoa Đài\)/)).toBeTruthy();

    const events = getTimelineEvents();
    expect(events[0].year).toBe(1049);
    expect(events[events.length - 1].year).toBe(2026);
    expect(screen.getByText(/1049 · Founded/)).toBeTruthy();
    expect(screen.getByText(/2026 · Today/)).toBeTruthy();
  });

  it("shows the CAD blueprint with open and download links", () => {
    render(<InfoSheet />);
    fireEvent.click(screen.getByRole("button", { name: "About" }));
    expect(
      screen.getByRole("heading", { name: "CAD Blueprint" }),
    ).toBeTruthy();
    const preview = screen.getByAltText("CAD Blueprint");
    expect(preview.getAttribute("src")).toBe(BLUEPRINT_SVG_PATH);
    const links = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href") === BLUEPRINT_SVG_PATH);
    expect(links.length).toBeGreaterThanOrEqual(2);
    const download = screen.getByRole("link", { name: "Download .svg" });
    expect(download.getAttribute("download")).toBe("chua-mot-cot-blueprint.svg");
    const openLinks = screen.getAllByRole("link", { name: "Open .svg" });
    expect(openLinks.length).toBeGreaterThanOrEqual(2);
    expect(openLinks.every((link) => link.getAttribute("target") === "_blank")).toBe(true);
  });

  it.each([
    ["thap-rua", "tr-front"],
    ["khue-van-cac", "kvc-1"],
    ["chua-mot-cot", "cmc-2"],
  ] as const)("shows the real %s photo before the blueprint in both languages", (monumentId, id) => {
    for (const lang of ["vi", "en"] as const) {
      useTimber.setState({ monumentId, lang, infoOpen: true });
      const { unmount } = render(<InfoSheet />);
      const [photo, drawing] = screen.getAllByRole("img");
      expect(photo.getAttribute("src")).toBe(`/proofs/${id}.webp`);
      expect(photo.getAttribute("alt")).toBeTruthy();
      expect(photo.closest("figure")?.previousElementSibling?.tagName).toBe("P");
      expect(photo.closest("figure")?.querySelector("a")?.href).toContain("commons.wikimedia.org");
      expect(photo.closest("figure")?.querySelectorAll("a")[1]?.href).toContain("creativecommons.org/licenses/");
      expect(drawing.getAttribute("alt")).toBe("CAD Blueprint");
      expect(screen.getByRole("heading", { name: "CAD Blueprint" })).toBeTruthy();
      unmount();
    }
  });

  it("moves focus to the close button on open and restores it on close", async () => {
    render(<InfoSheet />);
    const trigger = screen.getByRole("button", { name: "About" });
    trigger.focus();
    fireEvent.click(trigger);
    const close = screen.getByRole("button", { name: "Close" });
    await waitFor(() => {
      expect(document.activeElement).toBe(close);
    });
    fireEvent.click(close);
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it("translates to Vietnamese and closes from the close button", () => {
    useTimber.setState({ lang: "vi" });
    render(<InfoSheet />);
    fireEvent.click(screen.getByRole("button", { name: "Thông tin" }));
    expect(screen.getByText(/Chùa Một Cột \(Liên Hoa Đài\)/)).toBeTruthy();
    expect(screen.getByText(/1049 · Khởi dựng/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(useTimber.getState().infoOpen).toBe(false);
  });
});
