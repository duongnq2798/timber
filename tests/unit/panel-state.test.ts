import { describe, expect, it } from "vitest";
import {
  COLLAPSE_BREAKPOINT,
  defaultCollapsed,
  parseCollapsed,
  serializeCollapsed,
} from "@/ui/panelState";

describe("panel collapse defaults", () => {
  it("collapses parts and guide below the breakpoint and keeps the timeline open", () => {
    expect(defaultCollapsed(COLLAPSE_BREAKPOINT - 1)).toEqual({
      parts: true,
      timeline: false,
      guide: true,
    });
    expect(defaultCollapsed(COLLAPSE_BREAKPOINT)).toEqual({
      parts: false,
      timeline: false,
      guide: false,
    });
    expect(defaultCollapsed(1280)).toEqual({
      parts: false,
      timeline: false,
      guide: false,
    });
  });
});

describe("panel collapse storage", () => {
  it("round-trips a full state", () => {
    const state = { parts: true, timeline: false, guide: true };
    expect(parseCollapsed(serializeCollapsed(state))).toEqual(state);
  });

  it("rejects null, junk and non-boolean values", () => {
    expect(parseCollapsed(null)).toBeNull();
    expect(parseCollapsed("nope")).toBeNull();
    expect(parseCollapsed("null")).toBeNull();
    expect(parseCollapsed("{}")).toBeNull();
    expect(parseCollapsed('{"parts":"yes"}')).toBeNull();
  });

  it("fills missing panels as open", () => {
    expect(parseCollapsed('{"parts":true}')).toEqual({
      parts: true,
      timeline: false,
      guide: false,
    });
  });
});
