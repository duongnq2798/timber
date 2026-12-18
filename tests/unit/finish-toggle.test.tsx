import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import { FinishToggle } from "@/ui/FinishToggle";

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE });
});

afterEach(() => {
  cleanup();
});

function checked(name: string): string | null {
  return screen.getByRole("radio", { name }).getAttribute("aria-checked");
}

describe("FinishToggle", () => {
  it("renders Woodblock | Materials | Finished in order and defaults to Woodblock", () => {
    render(<FinishToggle />);
    expect(screen.getByRole("radiogroup", { name: "Finish" })).toBeTruthy();
    const labels = screen.getAllByRole("radio").map((radio) => radio.textContent);
    expect(labels).toEqual(["Woodblock", "Materials", "Finished"]);
    expect(checked("Woodblock")).toBe("true");
    expect(checked("Materials")).toBe("false");
    expect(checked("Finished")).toBe("false");
  });

  it("renders the Vietnamese labels when lang is vi", () => {
    useTimber.setState({ lang: "vi" });
    render(<FinishToggle />);
    expect(screen.getByRole("radiogroup", { name: "Chất liệu" })).toBeTruthy();
    const labels = screen.getAllByRole("radio").map((radio) => radio.textContent);
    expect(labels).toEqual(["Mộc bản", "Vật liệu", "Hoàn thiện"]);
    expect(checked("Mộc bản")).toBe("true");
  });

  it("switches to materials via the store and flips aria-checked", () => {
    render(<FinishToggle />);
    fireEvent.click(screen.getByRole("radio", { name: "Materials" }));
    expect(useTimber.getState().finish).toBe("materials");
    expect(checked("Materials")).toBe("true");
    expect(checked("Woodblock")).toBe("false");
    expect(checked("Finished")).toBe("false");
  });

  it("switches to heritage via the store and flips aria-checked", () => {
    render(<FinishToggle />);
    fireEvent.click(screen.getByRole("radio", { name: "Finished" }));
    expect(useTimber.getState().finish).toBe("heritage");
    expect(checked("Finished")).toBe("true");
    expect(checked("Woodblock")).toBe("false");
  });

  it("switches back to wooden", () => {
    useTimber.setState({ finish: "heritage" });
    render(<FinishToggle />);
    fireEvent.click(screen.getByRole("radio", { name: "Woodblock" }));
    expect(useTimber.getState().finish).toBe("wooden");
    expect(checked("Woodblock")).toBe("true");
    expect(checked("Finished")).toBe("false");
  });

  it("keeps the three options on a single toggle row with no disabled state", () => {
    render(<FinishToggle />);
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    for (const radio of radios) {
      expect((radio as HTMLButtonElement).disabled).toBe(false);
      expect(radio.getAttribute("type")).toBe("button");
    }
  });
});
