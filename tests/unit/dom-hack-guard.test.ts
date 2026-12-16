import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const SRC = path.resolve(process.cwd(), "src");

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...sourceFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(entry)) {
      files.push(full);
    }
  }
  return files;
}

const FORBIDDEN: Array<{ name: string; pattern: RegExp }> = [
  { name: "document.querySelector", pattern: /document\.querySelector/ },
  { name: "querySelectorAll", pattern: /querySelectorAll/ },
  { name: ".click()", pattern: /\.click\(\)/ },
  { name: "<style injection", pattern: /<style/ },
];

describe("no DOM hacks", () => {
  const files = sourceFiles(SRC);

  for (const { name, pattern } of FORBIDDEN) {
    it(`src/ contains no ${name}`, () => {
      const offenders: string[] = [];
      for (const file of files) {
        const content = readFileSync(file, "utf8");
        if (pattern.test(content)) {
          offenders.push(path.relative(SRC, file));
        }
      }
      expect(offenders).toEqual([]);
    });
  }
});

describe("single store", () => {
  it("src/ contains exactly one Zustand store, in src/lib/store.ts", () => {
    const files = sourceFiles(SRC);
    const zustandImports = files.filter((file) =>
      /from\s+["']zustand["']/.test(readFileSync(file, "utf8")),
    );
    expect(zustandImports.map((file) => path.relative(SRC, file))).toEqual([
      "lib/store.ts",
    ]);
  });
});
