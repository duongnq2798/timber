import { execFile } from "node:child_process";
import { lstat, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createSandbox,
  restoreSnapshot,
  rollbackSandbox,
  sandboxPathFor,
  snapshotFiles,
} from "../src/sandbox.js";

const execFileAsync = promisify(execFile);

async function git(repo: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-C", repo, ...args]);
  return stdout.trim();
}

async function exists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

describe("sandbox", () => {
  let tmp: string;

  beforeEach(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "timber-v3-sandbox-"));
  });

  afterEach(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  describe("copy mode", () => {
    it("copies project files while excluding node_modules, .git, runs and .env", async () => {
      const source = path.join(tmp, "source");
      await mkdir(path.join(source, "src"), { recursive: true });
      await mkdir(path.join(source, "node_modules", "pkg"), { recursive: true });
      await mkdir(path.join(source, ".git"), { recursive: true });
      await mkdir(path.join(source, "orchestrator", "runs", "x"), { recursive: true });
      await writeFile(path.join(source, "src", "a.ts"), "export const a = 1;\n");
      await writeFile(path.join(source, ".env"), "SECRET=should-not-copy\n");
      await writeFile(path.join(source, ".env.example"), "SECRET=\n");
      await writeFile(path.join(source, "node_modules", "pkg", "index.js"), "x");
      await writeFile(path.join(source, ".git", "HEAD"), "ref: refs/heads/main\n");
      await writeFile(path.join(source, "orchestrator", "runs", "x", "state.json"), "{}");

      const sandboxRoot = path.join(tmp, "sandboxes");
      const sandbox = await createSandbox({
        monument: "chua-mot-cot",
        runId: "run-1",
        sourceRoot: source,
        sandboxRoot,
      });

      expect(sandbox.mode).toBe("copy");
      expect(sandbox.path).toBe(sandboxPathFor(sandboxRoot, "chua-mot-cot", "run-1"));
      expect(await readFile(path.join(sandbox.path, "src", "a.ts"), "utf8")).toBe(
        "export const a = 1;\n",
      );
      expect(await exists(path.join(sandbox.path, ".env.example"))).toBe(true);
      expect(await exists(path.join(sandbox.path, ".env"))).toBe(false);
      expect(await exists(path.join(sandbox.path, "node_modules"))).toBe(false);
      expect(await exists(path.join(sandbox.path, ".git"))).toBe(false);
      expect(await exists(path.join(sandbox.path, "orchestrator", "runs"))).toBe(false);
    });

    it("copies the source when the sandbox root sits inside it (orchestrator/runs)", async () => {
      const source = path.join(tmp, "source");
      await mkdir(path.join(source, "orchestrator", "src"), { recursive: true });
      await writeFile(path.join(source, "orchestrator", "src", "cli.ts"), "cli\n");
      await writeFile(path.join(source, "Makefile"), "all:\n");
      await symlink("Makefile", path.join(source, "Makefile.link"));
      const sandboxRoot = path.join(source, "orchestrator", "runs");

      const sandbox = await createSandbox({
        monument: "chua-mot-cot",
        runId: "run-nested",
        sourceRoot: source,
        sandboxRoot,
      });

      expect(await readFile(path.join(sandbox.path, "orchestrator", "src", "cli.ts"), "utf8")).toBe(
        "cli\n",
      );
      expect(await readFile(path.join(sandbox.path, "Makefile"), "utf8")).toBe("all:\n");
      expect((await lstat(path.join(sandbox.path, "Makefile.link"))).isSymbolicLink()).toBe(true);
      expect(await exists(path.join(sandbox.path, "orchestrator", "runs"))).toBe(false);
    });

    it("refuses to overwrite an existing sandbox path", async () => {
      const source = path.join(tmp, "source");
      await mkdir(source, { recursive: true });
      const options = {
        monument: "m",
        runId: "run-dup",
        sourceRoot: source,
        sandboxRoot: path.join(tmp, "sandboxes"),
      };
      await createSandbox(options);
      await expect(createSandbox(options)).rejects.toThrow(/already exists/);
    });

    it("rollback removes the sandbox directory and is idempotent", async () => {
      const source = path.join(tmp, "source");
      await mkdir(source, { recursive: true });
      await writeFile(path.join(source, "file.txt"), "hi");
      const sandbox = await createSandbox({
        monument: "m",
        runId: "run-rollback",
        sourceRoot: source,
        sandboxRoot: path.join(tmp, "sandboxes"),
      });
      const first = await rollbackSandbox(sandbox.path);
      expect(first).toEqual({ removed: true, mode: "copy" });
      expect(await exists(sandbox.path)).toBe(false);
      expect(await exists(path.join(source, "file.txt"))).toBe(true);
      const second = await rollbackSandbox(sandbox.path);
      expect(second.removed).toBe(false);
    });
  });

  describe("snapshots", () => {
    it("restores modified files and removes files that did not exist", async () => {
      const existing = path.join(tmp, "model.ts");
      const created = path.join(tmp, "nested", "new.ts");
      await writeFile(existing, "original");
      const snapshot = await snapshotFiles([existing, created]);
      expect(snapshot.files[path.resolve(existing)]).toMatchObject({ exists: true });
      expect(snapshot.files[path.resolve(created)]).toEqual({ exists: false });

      await writeFile(existing, "mutated");
      await mkdir(path.dirname(created), { recursive: true });
      await writeFile(created, "should vanish");

      await restoreSnapshot(snapshot);
      expect(await readFile(existing, "utf8")).toBe("original");
      expect(await exists(created)).toBe(false);
    });

    it("recreates a deleted file from its snapshot", async () => {
      const file = path.join(tmp, "deleted.ts");
      await writeFile(file, "keep me");
      const snapshot = await snapshotFiles([file]);
      await rm(file);
      await restoreSnapshot(snapshot);
      expect(await readFile(file, "utf8")).toBe("keep me");
    });
  });

  describe("worktree mode", () => {
    let repo: string;

    beforeEach(async () => {
      repo = path.join(tmp, "repo");
      await mkdir(repo, { recursive: true });
      await git(repo, "init", "-q", "-b", "main");
      await git(repo, "config", "user.email", "test@example.com");
      await git(repo, "config", "user.name", "Test");
      await writeFile(path.join(repo, "README.md"), "base\n");
      await git(repo, "add", ".");
      await git(repo, "commit", "-q", "-m", "init");
    });

    it("creates a worktree on a new branch and rolls back cleanly", async () => {
      const sandbox = await createSandbox({
        monument: "chua-mot-cot",
        runId: "run-wt",
        sourceRoot: repo,
        sandboxRoot: path.join(tmp, "sandboxes"),
        mode: "worktree",
      });
      expect(sandbox.mode).toBe("worktree");
      expect(sandbox.branchName).toBe("orchestrator/chua-mot-cot/run-wt");
      expect(await readFile(path.join(sandbox.path, "README.md"), "utf8")).toBe("base\n");
      const branch = await git(sandbox.path, "rev-parse", "--abbrev-ref", "HEAD");
      expect(branch).toBe("orchestrator/chua-mot-cot/run-wt");

      await writeFile(path.join(sandbox.path, "junk.txt"), "debris");
      const result = await rollbackSandbox(sandbox.path, {
        mode: "worktree",
        sourceRoot: repo,
        branchName: sandbox.branchName,
      });

      expect(result).toEqual({
        removed: true,
        mode: "worktree",
        branchDeleted: "orchestrator/chua-mot-cot/run-wt",
      });
      expect(await exists(sandbox.path)).toBe(false);
      const branches = await git(repo, "branch", "--list");
      expect(branches).toContain("main");
      expect(branches).not.toContain("orchestrator/chua-mot-cot/run-wt");
      const worktrees = await git(repo, "worktree", "list", "--porcelain");
      expect(worktrees).not.toContain(sandbox.path);
      expect(await readFile(path.join(repo, "README.md"), "utf8")).toBe("base\n");
    });

    it("auto-detects worktree mode, source root and branch on rollback", async () => {
      const sandbox = await createSandbox({
        monument: "m",
        runId: "run-auto",
        sourceRoot: repo,
        sandboxRoot: path.join(tmp, "sandboxes"),
        mode: "worktree",
      });
      const result = await rollbackSandbox(sandbox.path);
      expect(result).toEqual({
        removed: true,
        mode: "worktree",
        branchDeleted: "orchestrator/m/run-auto",
      });
      expect(await exists(sandbox.path)).toBe(false);
      expect(await git(repo, "branch", "--list")).not.toContain("orchestrator/m/run-auto");
    });

    it("never deletes main even when a rollback names it", async () => {
      const sandbox = await createSandbox({
        monument: "m",
        runId: "run-keep-main",
        sourceRoot: repo,
        sandboxRoot: path.join(tmp, "sandboxes"),
        mode: "worktree",
      });
      const result = await rollbackSandbox(sandbox.path, {
        mode: "worktree",
        sourceRoot: repo,
        branchName: "main",
      });
      expect(result.removed).toBe(true);
      expect(result.branchDeleted).toBeUndefined();
      expect(await git(repo, "branch", "--list")).toContain("main");
    });
  });
});
