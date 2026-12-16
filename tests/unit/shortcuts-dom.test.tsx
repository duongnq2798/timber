import { describe, expect, it } from "vitest";
import { isTypingTarget } from "@/lib/shortcuts";

describe("isTypingTarget", () => {
  it("treats text fields as typing targets", () => {
    const text = document.createElement("input");
    text.type = "text";
    const search = document.createElement("input");
    search.type = "search";
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    for (const element of [text, search, textarea, select, editable]) {
      expect(isTypingTarget(element), element.tagName).toBe(true);
    }
  });

  it("does not treat range, checkbox, radio or button inputs as typing", () => {
    for (const type of ["range", "checkbox", "radio", "button"]) {
      const input = document.createElement("input");
      input.type = type;
      expect(isTypingTarget(input), type).toBe(false);
    }
    const button = document.createElement("button");
    expect(isTypingTarget(button)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
