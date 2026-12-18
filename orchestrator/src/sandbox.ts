/**
 * Isolated sandbox creation, file snapshots and rollback for the Timber v3.0 orchestrator.
 *
 * Two sandbox modes are supported: a fast directory copy (default; used by tests and
 * dry runs) and a real git worktree (used when the run should produce a branch).
 * Sandboxes live under `<sandboxRoot>/<monument>/<runId>/sandbox` so rolling one back
 * never deletes the sibling `run-state.json`.
 */
import { execFile } from "node:child_process";
import {
  copyFile,
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  rm,
  stat,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** Sandbox backing strategy. */
export type SandboxMode = "copy" | "worktree";

/** Directory names never copied into a copy-mode sandbox. */
const EXCLUDED_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "coverage",
  ".turbo",
  "runs",
  ".cache",
]);

/** Options for {@link createSandbox}. */
export interface CreateSandboxOptions {
  monument: string;
  runId: string;
  sourceRoot: string;
  sandboxRoot: string;
  mode?: SandboxMode;
  branchName?: string;
  reuseBranch?: boolean;
}

/** Handle returned by {@link createSandbox}. */
export interface Sandbox {
  path: string;
  mode: SandboxMode;
  sourceRoot: string;
  monument: string;
  runId: string;
  branchName?: string;
}

/** One file's captured state. */
export interface FileSnapshotEntry {
  exists: boolean;
  contentBase64?: string;
}

/** Snapshot produced by {@link snapshotFiles} and consumed by {@link restoreSnapshot}. */
export interface Snapshot {
  createdAt: string;
  files: Record<string, FileSnapshotEntry>;
}

/** Options for {@link rollbackSandbox}. */
export interface RollbackOptions {
  mode?: SandboxMode;
  sourceRoot?: string;
  branchName?: string;
  deleteBranch?: boolean;
}

/** Outcome of {@link rollbackSandbox}. */
export interface RollbackResult {
  removed: boolean;
  mode: SandboxMode | "unknown";
  branchDeleted?: string;
}

/**
 * Compute the sandbox directory for one run.
 *
 * @param sandboxRoot - Root directory that holds every run sandbox (usually the runs root).
 * @param monument - Monument slug.
 * @param runId - Run identifier.
 * @returns Path to the sandbox directory.
 */
export function sandboxPathFor(sandboxRoot: string, monument: string, runId: string): string {
  return path.join(sandboxRoot, monument, runId, "sandbox");
}

/**
 * Create an isolated sandbox as a directory copy or a git worktree.
 *
 * @param options - Monument, run id, source root, sandbox root and mode.
 * @returns A handle describing the created sandbox.
 * @throws When the target path already exists or the copy/worktree command fails.
 */
export async function createSandbox(options: CreateSandboxOptions): Promise<Sandbox> {
  const mode = options.mode ?? "copy";
  const sourceRoot = path.resolve(options.sourceRoot);
  const sandboxPath = sandboxPathFor(options.sandboxRoot, options.monument, options.runId);
  if (await pathExists(sandboxPath)) {
    throw new Error(`Sandbox path already exists: ${sandboxPath}`);
  }
  await mkdir(path.dirname(sandboxPath), { recursive: true });
  if (mode === "copy") {
    await createCopySandbox(sourceRoot, sandboxPath);
    return {
      path: sandboxPath,
      mode,
      sourceRoot,
      monument: options.monument,
      runId: options.runId,
    };
  }
  const branchName = options.branchName ?? `orchestrator/${options.monument}/${options.runId}`;
  await createWorktreeSandbox(sourceRoot, sandboxPath, branchName, options.reuseBranch === true);
  return {
    path: sandboxPath,
    mode,
    sourceRoot,
    monument: options.monument,
    runId: options.runId,
    branchName,
  };
}

/**
 * Capture the current content of the given files before a mutation.
 *
 * Files that do not exist are recorded as `{ exists: false }` so a restore deletes
 * anything the mutation creates at that path.
 *
 * @param files - Absolute or relative file paths to snapshot.
 * @returns A snapshot keyed by resolved path.
 */
export async function snapshotFiles(files: string[]): Promise<Snapshot> {
  const entries: Record<string, FileSnapshotEntry> = {};
  for (const file of files) {
    const resolved = path.resolve(file);
    try {
      const content = await readFile(resolved);
      entries[resolved] = { exists: true, contentBase64: content.toString("base64") };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      entries[resolved] = { exists: false };
    }
  }
  return { createdAt: new Date().toISOString(), files: entries };
}

/**
 * Restore every file captured by {@link snapshotFiles}.
 *
 * Existing files are rewritten with their captured bytes; files that did not exist
 * when the snapshot was taken are removed if present.
 *
 * @param snapshot - Snapshot to restore.
 */
export async function restoreSnapshot(snapshot: Snapshot): Promise<void> {
  for (const [file, entry] of Object.entries(snapshot.files)) {
    if (entry.exists) {
      await mkdir(path.dirname(file), { recursive: true });
      const content = Buffer.from(entry.contentBase64 ?? "", "base64");
      await writeFile(file, content);
      continue;
    }
    try {
      await unlink(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}

/**
 * Remove a sandbox and its git worktree/branch so a failed run leaves no debris.
 *
 * Idempotent: a sandbox path that no longer exists returns `removed: false`.
 *
 * @param sandboxPath - Path of the sandbox directory.
 * @param options - Mode/sourceRoot/branch hints; auto-detected when omitted.
 * @returns Whether the sandbox was removed and which branch was deleted.
 */
export async function rollbackSandbox(
  sandboxPath: string,
  options: RollbackOptions = {},
): Promise<RollbackResult> {
  const resolved = path.resolve(sandboxPath);
  if (!(await pathExists(resolved))) {
    return { removed: false, mode: options.mode ?? "unknown" };
  }
  const mode = options.mode ?? (await detectMode(resolved));
  if (mode === "copy") {
    await rm(resolved, { recursive: true, force: true });
    return { removed: true, mode };
  }
  const sourceRoot = options.sourceRoot ?? (await detectSourceRoot(resolved));
  const branchName = options.branchName ?? (await detectBranch(resolved));
  await removeWorktree(resolved, sourceRoot);
  const deleted = await deleteBranchIfSafe(sourceRoot, branchName, options.deleteBranch !== false);
  return {
    removed: true,
    mode,
    ...(deleted === undefined ? {} : { branchDeleted: deleted }),
  };
}

/**
 * Copy the source tree entry by entry. `fs.cp` of the whole root refuses a destination
 * inside the source (the default `orchestrator/runs`), so the walk copies each file itself
 * and skips excluded paths, which include the runs root.
 */
async function createCopySandbox(sourceRoot: string, sandboxPath: string): Promise<void> {
  await mkdir(sandboxPath, { recursive: true });
  await copyDirectory(sourceRoot, sandboxPath, sourceRoot, path.resolve(sandboxPath));
}

async function copyDirectory(
  sourceDir: string,
  targetDir: string,
  sourceRoot: string,
  sandboxPath: string,
): Promise<void> {
  for (const entry of await readdir(sourceDir, { withFileTypes: true })) {
    const source = path.join(sourceDir, entry.name);
    const target = path.join(targetDir, entry.name);
    if (isExcluded(source, sourceRoot) || isInside(sandboxPath, source)) continue;
    if (entry.isDirectory()) {
      await mkdir(target, { recursive: true });
      await copyDirectory(source, target, sourceRoot, sandboxPath);
    } else if (entry.isSymbolicLink()) {
      await symlink(await readlink(source), target);
    } else {
      await copyFile(source, target);
    }
  }
}

function isInside(sandboxPath: string, source: string): boolean {
  const relative = path.relative(sandboxPath, path.resolve(source));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

async function createWorktreeSandbox(
  sourceRoot: string,
  sandboxPath: string,
  branchName: string,
  reuseBranch: boolean,
): Promise<void> {
  const args = reuseBranch
    ? ["-C", sourceRoot, "worktree", "add", sandboxPath, branchName]
    : ["-C", sourceRoot, "worktree", "add", "-b", branchName, sandboxPath, "HEAD"];
  try {
    await execFileAsync("git", args);
  } catch (error) {
    const stderr = extractStderr(error);
    throw new Error(
      `git worktree add failed for ${sandboxPath} (branch ${branchName}): ${stderr}`,
    );
  }
}

function isExcluded(source: string, sourceRoot: string): boolean {
  const relative = path.relative(sourceRoot, source);
  if (relative === "") return false;
  const segments = relative.split(path.sep);
  const base = segments[segments.length - 1] ?? "";
  if (segments.some((segment) => EXCLUDED_DIRS.has(segment))) return true;
  if (base === ".env" || (base.startsWith(".env.") && base !== ".env.example")) return true;
  return false;
}

async function detectMode(sandboxPath: string): Promise<SandboxMode> {
  try {
    const gitEntry = path.join(sandboxPath, ".git");
    const info = await lstat(gitEntry);
    return info.isFile() ? "worktree" : "copy";
  } catch {
    return "copy";
  }
}

async function detectSourceRoot(sandboxPath: string): Promise<string> {
  const { stdout } = await execFileAsync("git", [
    "-C",
    sandboxPath,
    "rev-parse",
    "--git-common-dir",
  ]);
  const commonDir = path.resolve(sandboxPath, stdout.trim());
  return path.dirname(commonDir);
}

async function detectBranch(sandboxPath: string): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync("git", [
      "-C",
      sandboxPath,
      "rev-parse",
      "--abbrev-ref",
      "HEAD",
    ]);
    const branch = stdout.trim();
    return branch === "HEAD" || branch === "" ? undefined : branch;
  } catch {
    return undefined;
  }
}

async function removeWorktree(sandboxPath: string, sourceRoot: string): Promise<void> {
  try {
    await execFileAsync("git", ["-C", sourceRoot, "worktree", "remove", "--force", sandboxPath]);
  } catch {
    await rm(sandboxPath, { recursive: true, force: true });
    await execFileAsync("git", ["-C", sourceRoot, "worktree", "prune"]).catch(() => undefined);
  }
}

async function deleteBranchIfSafe(
  sourceRoot: string,
  branchName: string | undefined,
  deleteBranch: boolean,
): Promise<string | undefined> {
  if (!deleteBranch || branchName === undefined) return undefined;
  if (branchName === "main" || branchName === "master" || branchName === "HEAD") return undefined;
  try {
    await execFileAsync("git", ["-C", sourceRoot, "branch", "-D", branchName]);
    return branchName;
  } catch {
    return undefined;
  }
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

function extractStderr(error: unknown): string {
  if (error !== null && typeof error === "object" && "stderr" in error) {
    const stderr = (error as { stderr?: unknown }).stderr;
    if (typeof stderr === "string" && stderr.trim() !== "") return stderr.trim();
  }
  return error instanceof Error ? error.message : String(error);
}
