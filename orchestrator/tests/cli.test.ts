import { describe, expect, it, vi } from "vitest";
import { main, parseVlmReviewCliArgs } from "../src/cli";

describe("parseVlmReviewCliArgs", () => {
  it("parses the monument and default flags", () => {
    expect(parseVlmReviewCliArgs(["khue-van-cac"])).toEqual({
      monument: "khue-van-cac",
      dryRun: false,
      json: false,
      strictViews: false,
      componentAudit: true,
    });
  });

  it("parses every flag in any order", () => {
    expect(
      parseVlmReviewCliArgs([
        "--dry-run",
        "khue-van-cac",
        "--json",
        "--strict-views",
        "--no-component-audit",
        "--out",
        "reports/vlm.json",
      ]),
    ).toEqual({
      monument: "khue-van-cac",
      dryRun: true,
      json: true,
      strictViews: true,
      componentAudit: false,
      outPath: "reports/vlm.json",
    });
  });

  it("accepts --out=<path>", () => {
    expect(parseVlmReviewCliArgs(["khue-van-cac", "--out=out.json"]).outPath).toBe("out.json");
  });

  it("rejects unknown flags, missing values and duplicate monuments", () => {
    expect(() => parseVlmReviewCliArgs(["--bogus"])).toThrow(/Unknown vlm-review option/);
    expect(() => parseVlmReviewCliArgs(["khue-van-cac", "--out"])).toThrow(
      /Option --out requires a value/,
    );
    expect(() => parseVlmReviewCliArgs(["khue-van-cac", "chua-mot-cot"])).toThrow(
      /Unexpected argument/,
    );
    expect(() => parseVlmReviewCliArgs([])).toThrow(/Usage: tsx src\/cli.ts vlm-review/);
  });
});

describe("cli help", () => {
  it("documents vlm-review as Fireworks Nexus Vision with no Gemini key", async () => {
    const chunks: string[] = [];
    const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      chunks.push(String(chunk));
      return true;
    });
    try {
      const code = await main(["--help"]);
      expect(code).toBe(0);
    } finally {
      spy.mockRestore();
    }
    const output = chunks.join("");
    expect(output).toContain("vlm-review <monument>");
    expect(output).toContain("Fireworks Nexus Vision");
    expect(output).toContain("no Gemini key needed");
  });
});
