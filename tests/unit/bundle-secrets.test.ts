import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const NEXT_DIR = path.join(process.cwd(), ".next");
const STATIC_DIR = path.join(NEXT_DIR, "static");
const SECRET = "test-secret-123";

/**
 * The key is read only on the server, so nothing the browser downloads may
 * mention it. Run `NEXUS_API_KEY=test-secret-123 npm run build` first; without
 * a build there is nothing to scan.
 */
describe("client bundle", () => {
  it("does not leak the Nexus key", (context) => {
    if (!existsSync(NEXT_DIR)) {
      context.skip(
        "no .next build found; run NEXUS_API_KEY=test-secret-123 npm run build first",
      );
      return;
    }

    expect(existsSync(STATIC_DIR)).toBe(true);

    const offenders: string[] = [];
    for (const entry of readdirSync(STATIC_DIR, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!entry.isFile()) {
        continue;
      }
      const file = path.join(entry.parentPath, entry.name);
      const contents = readFileSync(file, "utf8");
      if (contents.includes(SECRET) || contents.includes("NEXUS_API_KEY")) {
        offenders.push(path.relative(NEXT_DIR, file));
      }
    }

    expect(offenders).toEqual([]);
  });
});
