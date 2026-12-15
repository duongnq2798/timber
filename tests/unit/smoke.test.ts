import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

describe("project scaffold", () => {
  it("declares Node 24 as the minimum engine", () => {
    expect(require("../../package.json").engines.node).toBe(">=24");
  });
});
