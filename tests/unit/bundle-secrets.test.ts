import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const NEXT_DIR = path.join(process.cwd(), ".next");
const STATIC_DIR = path.join(NEXT_DIR, "static");
const SECRET = "test-secret-123";
// Fireworks keys carry the `fw_` prefix; any such token in a client bundle is
// a leak even when it is not the sentinel used for this build.
const FIREWORKS_KEY = /fw_[A-Za-z0-9]{8,}/;

/**
 * The key is read only on the server, so nothing the browser downloads may
 * mention it. CI builds with `NEXUS_API_KEY=test-secret-123` before running
 * this suite; a local run needs the same build. Outside CI a missing build is
 * skipped, but in CI it is a failure: a skipped scan would hide a regression.
 */
describe("client bundle", () => {
  it("does not leak the Nexus key", (context) => {
    if (!existsSync(NEXT_DIR)) {
      if (process.env.CI) {
        expect.fail(
          "no .next build found; CI must run NEXUS_API_KEY=test-secret-123 npm run build before npm test",
        );
      }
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
      if (
        contents.includes(SECRET) ||
        contents.includes("NEXUS_API_KEY") ||
        FIREWORKS_KEY.test(contents)
      ) {
        offenders.push(path.relative(NEXT_DIR, file));
      }
    }

    expect(offenders).toEqual([]);
  });
});
