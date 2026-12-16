import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getSource } from "@/lib/data/load";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import { Inspector } from "@/ui/Inspector";

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE, selectedPartId: "pillar" });
});

afterEach(() => {
  cleanup();
});

describe("Inspector card", () => {
  it("shows the part name in VI and EN, tier, role, parameters and [Fxx] links", () => {
    render(<Inspector />);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Cột đá" })).toBeTruthy();
    expect(screen.getByText("Stone pillar")).toBeTruthy();
    expect(screen.getAllByText("Có nguồn").length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Hai khối đá tròn ghép lại/),
    ).toBeTruthy();

    // Parameter rows marked sourced.
    expect(screen.getByText("4 m")).toBeTruthy();
    expect(screen.getAllByText("Có nguồn").length).toBeGreaterThan(1);

    // [Fxx] citation link resolves through data/sources.json.
    const citations = screen.getAllByRole("link", { name: "[F15]" });
    expect(citations[0].getAttribute("href")).toBe(getSource("nhandan-2010").url);
  });

  it("shows a single-source note on a sourced parameter", () => {
    useTimber.setState({ selectedPartId: "pond" });
    render(<Inspector />);
    expect(screen.getByText(/Một nguồn/)).toBeTruthy();
    expect(screen.getAllByText("Có nguồn").length).toBeGreaterThan(0);
  });

  it("marks estimated parameters as estimated with their note", () => {
    useTimber.setState({ selectedPartId: "floorFrame" });
    render(<Inspector />);
    expect(screen.getAllByText("Ước lượng").length).toBeGreaterThan(1);
    expect(screen.getAllByText(/Ước tính từ ảnh năm 1896/).length).toBeGreaterThan(0);
  });

  it("switches to English and closes via the close button", () => {
    useTimber.setState({ lang: "en" });
    render(<Inspector />);
    expect(screen.getByRole("heading", { name: "Stone pillar" })).toBeTruthy();
    expect(screen.getByText("Cột đá")).toBeTruthy();
    expect(screen.getAllByText("Sourced").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(useTimber.getState().selectedPartId).toBeNull();
  });

  it("moves focus into the card on open and restores it on close", async () => {
    useTimber.setState({ selectedPartId: null });
    render(
      <>
        <button
          type="button"
          onClick={() => useTimber.getState().selectPart("pillar")}
        >
          Open
        </button>
        <Inspector />
      </>,
    );
    const trigger = screen.getByRole("button", { name: "Open" });
    trigger.focus();
    fireEvent.click(trigger);

    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { name: "Cột đá" }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it("renders nothing without a selected part", () => {
    useTimber.setState({ selectedPartId: null });
    render(<Inspector />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
