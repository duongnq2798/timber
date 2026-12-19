import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { digest } from "../src/research/evidence.js";
import { checkScan, inspections } from "../src/detail/scan.js";
import { validateReview } from "../src/verify-monument.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const id = "thap-rua";
const work = inspections(root, id);
const dir = join(root, "data/research", id);
const receipts = JSON.parse(
  readFileSync(join(dir, "component-scan.json"), "utf8"),
);
describe("independent component scan", () => {
  it("uses one photo comparison per registry part, even without a decal", () => {
    expect(work).toHaveLength(10);
    const dragon = work.find((p) => p.partId === "roofFinials")!;
    expect(dragon.request.images.map((x) => x.label)).toEqual(
      expect.arrayContaining([
        "dragon0",
        "dragon1",
        "dragon2",
        "dragon3",
        "tr-crown",
      ]),
    );
    expect(dragon.request.prompt).toContain("silhouette_vs_closeup_photo");
    expect(dragon.request.prompt).not.toContain("PASS(9");
    expect(
      work.every(
        (x) =>
          x.request.images.filter((i) => i.kind === "reference").length >= 2,
      ),
    ).toBe(true);
  });
  it("cannot replace an image scan with grades alone or skip the final component", () => {
    expect(() =>
      checkScan(
        id,
        work,
        receipts.map((r: { record: unknown }) => r.record),
      ),
    ).toThrow();
    expect(() => checkScan(id, work, receipts.slice(0, -1))).toThrow();
  });
  it("rejects a changed image or changed grading instructions", () => {
    const old = structuredClone(receipts);
    old[0].hashes["render/hero"] = "0".repeat(64);
    expect(() => checkScan(id, work, old)).toThrow(/stale/);
    const changed = structuredClone(receipts);
    changed[0].promptHash = "0".repeat(64);
    expect(() => checkScan(id, work, changed)).toThrow(/stale/);
  });
  it("requires four different dragon captures and a matching asset revision", () => {
    const image = (s: string) => readFileSync(join(dir, "renders", s + ".jpg"));
    const shots = Object.fromEntries(
      [
        "hero",
        "shadow",
        "angle",
        "front",
        "side",
        "high",
        "roof",
        "dragon0",
        "dragon1",
        "dragon2",
        "dragon3",
      ].map((k) => [k, digest(image(k))]),
    );
    const review = {
      shots,
      digest: "0".repeat(64),
      reviewer: "test",
      renderer: "ANGLE Metal",
      parts: {
        roofFinials: {
          shot: "dragon0",
          photo: "tr-crown",
          observation:
            "Test record with sufficient observation length for the schema.",
          verdict: "accepted",
        },
      },
      limitations: "Test fixture, no approval intended.",
    };
    const run = (hash: string, img: typeof image) =>
      validateReview(review, hash, ["roofFinials"], ["tr-crown"], img);
    expect(() => run(review.digest, image)).not.toThrow();
    expect(() => run("1".repeat(64), image)).toThrow(/changed/);
    expect(() =>
      run(review.digest, (k) => image(k === "dragon1" ? "dragon0" : k)),
    ).toThrow(/capture/);
  });
});
