import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { STRINGS } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { ExplodeToggle } from "@/ui/ExplodeToggle";

const setState = useView.setState as unknown as (partial: object) => void;

function setBuild(build: { progress: number; playing: boolean } | undefined): void {
  setState({ lang: "vi", eraId: "today", exploded: false, build });
}

beforeEach(() => {
  setBuild(undefined);
});

afterEach(() => {
  cleanup();
});

describe("ExplodeToggle while building", () => {
  it("is enabled when the build is finished (or absent)", () => {
    render(<ExplodeToggle />);
    const button = screen.getByRole("button") as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.getAttribute("aria-disabled")).toBe("false");
    expect(button.getAttribute("title")).toBeNull();
  });

  it("is disabled and labelled while the assembly is playing", () => {
    setBuild({ progress: 0.4, playing: true });
    render(<ExplodeToggle />);

    const button = screen.getByRole("button") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("title")).toBe(STRINGS["explode.building"].vi);
  });

  it("stays disabled until progress reaches 1", () => {
    setBuild({ progress: 0.99, playing: false });
    render(<ExplodeToggle />);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("re-enables once progress is 1 and it is not playing", () => {
    setBuild({ progress: 1, playing: false });
    render(<ExplodeToggle />);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
});
