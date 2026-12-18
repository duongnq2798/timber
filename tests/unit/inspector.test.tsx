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
  it("shows the part name in EN and VI, tier, role, parameters and [Fxx] links", () => {
    render(<Inspector />);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Stone pillar" })).toBeTruthy();
    expect(screen.getByText("Cột đá")).toBeTruthy();
    expect(screen.getAllByText("Sourced").length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Two round stone blocks joined as one/),
    ).toBeTruthy();

    // Parameter rows marked sourced.
    expect(screen.getByText("4 m")).toBeTruthy();
    expect(screen.getAllByText("Sourced").length).toBeGreaterThan(1);

    // [Fxx] citation link resolves through data/sources.json.
    const citations = screen.getAllByRole("link", { name: "[F15]" });
    expect(citations[0].getAttribute("href")).toBe(getSource("nhandan-2010").url);
  });

  it("shows a single-source note on a sourced parameter", () => {
    useTimber.setState({ selectedPartId: "pond" });
    render(<Inspector />);
    expect(screen.getByText(/Single source/)).toBeTruthy();
    expect(screen.getAllByText("Sourced").length).toBeGreaterThan(0);
  });

  it("marks estimated parameters as estimated with their note", () => {
    useTimber.setState({ selectedPartId: "floorFrame" });
    render(<Inspector />);
    expect(screen.getAllByText("Estimated").length).toBeGreaterThan(1);
    expect(
      screen.getAllByText(/Visual estimate from the 1896/).length,
    ).toBeGreaterThan(0);
  });

  it("switches to Vietnamese and closes via the close button", () => {
    useTimber.setState({ lang: "vi" });
    render(<Inspector />);
    expect(screen.getByRole("heading", { name: "Cột đá" })).toBeTruthy();
    expect(screen.getByText("Stone pillar")).toBeTruthy();
    expect(screen.getAllByText("Có nguồn").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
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
        screen.getByRole("heading", { name: "Stone pillar" }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it("renders the Reconstruction basis section with the tier and localized detail titles", () => {
    useTimber.setState({
      ...INITIAL_TIMBER_STATE,
      monumentId: "khue-van-cac",
      selectedPartId: "pillars" as never,
    });
    render(<Inspector />);

    expect(
      screen.getByRole("heading", { name: "Reconstruction basis" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/Carved stucco pillar relief panels/),
    ).toBeTruthy();
    expect(screen.queryByText(/Phù điêu chạm nổi trên bốn trụ/)).toBeNull();
    expect(screen.queryByText(/Extended Matrix/)).toBeNull();
    expect(screen.queryByText(/Confidence/)).toBeNull();
    expect(screen.queryByText(/Evidence photos/)).toBeNull();

    cleanup();
    useTimber.setState({ lang: "vi" });
    render(<Inspector />);
    expect(
      screen.getByRole("heading", { name: "Cơ sở phục dựng" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/Phù điêu chạm nổi trên bốn trụ/),
    ).toBeTruthy();
  });

  it("renders nothing without a selected part", () => {
    useTimber.setState({ selectedPartId: null });
    render(<Inspector />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Inspector reconstruction basis", () => {
  it("uses clear museum language for the heading in both languages", () => {
    useTimber.setState({ ...INITIAL_TIMBER_STATE, selectedPartId: "pillar", lang: "en" });
    render(<Inspector />);
    expect(screen.getByText("Reconstruction basis")).toBeTruthy();
    expect(screen.queryByText("Epistemic paradata")).toBeNull();
    cleanup();

    useTimber.setState({ ...INITIAL_TIMBER_STATE, selectedPartId: "pillar", lang: "vi" });
    render(<Inspector />);
    expect(screen.getByText("Cơ sở phục dựng")).toBeTruthy();
    expect(screen.queryByText("Paradata nhận thức")).toBeNull();
  });

  it("shows Stage 6.5 detail titles in the active language, never a mismatch", () => {
    useTimber.setState({
      ...INITIAL_TIMBER_STATE,
      monumentId: "khue-van-cac",
      selectedPartId: "pillars" as never,
      lang: "en",
    });
    render(<Inspector />);
    expect(screen.getByText(/Carved stucco pillar relief panels/)).toBeTruthy();
    expect(screen.queryByText(/Phù điêu chạm nổi/)).toBeNull();
    cleanup();

    useTimber.setState({
      ...INITIAL_TIMBER_STATE,
      monumentId: "khue-van-cac",
      selectedPartId: "pillars" as never,
      lang: "vi",
    });
    render(<Inspector />);
    expect(screen.getByText(/Phù điêu chạm nổi/)).toBeTruthy();
    expect(screen.queryByText(/Carved stucco pillar relief panels/)).toBeNull();
  });

  it("never prints raw internal evidence photo slugs", () => {
    useTimber.setState({
      ...INITIAL_TIMBER_STATE,
      monumentId: "khue-van-cac",
      selectedPartId: "pillars" as never,
      lang: "en",
    });
    render(<Inspector />);
    expect(screen.queryByText(/kvc-photo-pillar-relief-front/)).toBeNull();
    expect(screen.queryByText(/Evidence photos/)).toBeNull();
    expect(screen.queryByText(/Extended Matrix/)).toBeNull();
    expect(screen.queryByText(/US · D11/)).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
  });
});
