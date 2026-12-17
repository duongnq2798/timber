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

describe("FinishToggle", () => {
  it("renders a radiogroup with both Vietnamese labels and defaults to Mộc bản", () => {
    render(<FinishToggle />);
    const group = screen.getByRole("radiogroup", { name: "Chất liệu" });
    expect(group).toBeTruthy();
    const wooden = screen.getByRole("radio", { name: "Mộc bản" });
    const heritage = screen.getByRole("radio", { name: "Hoàn thiện" });
    expect(wooden.getAttribute("aria-checked")).toBe("true");
    expect(heritage.getAttribute("aria-checked")).toBe("false");
  });

  it("renders both English labels when lang is en", () => {
    useTimber.setState({ lang: "en" });
    render(<FinishToggle />);
    expect(screen.getByRole("radiogroup", { name: "Finish" })).toBeTruthy();
    expect(
      screen.getByRole("radio", { name: "Wooden" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      screen.getByRole("radio", { name: "Heritage" }).getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("switches to heritage via the store and flips aria-checked", () => {
    render(<FinishToggle />);
    fireEvent.click(screen.getByRole("radio", { name: "Hoàn thiện" }));
    expect(useTimber.getState().finish).toBe("heritage");
    expect(
      screen.getByRole("radio", { name: "Hoàn thiện" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      screen.getByRole("radio", { name: "Mộc bản" }).getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("switches back to wooden", () => {
    useTimber.setState({ finish: "heritage" });
    render(<FinishToggle />);
    fireEvent.click(screen.getByRole("radio", { name: "Mộc bản" }));
    expect(useTimber.getState().finish).toBe("wooden");
    expect(
      screen.getByRole("radio", { name: "Mộc bản" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      screen.getByRole("radio", { name: "Hoàn thiện" }).getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("keeps both options on a single toggle row with no disabled state", () => {
    render(<FinishToggle />);
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(2);
    for (const radio of radios) {
      expect((radio as HTMLButtonElement).disabled).toBe(false);
      expect(radio.getAttribute("type")).toBe("button");
    }
  });
});
