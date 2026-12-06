import { createHash } from "node:crypto";
import { copyFile, lstat, mkdtemp, rm, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { Logger } from "pino";
import { runGitCommand, type RunGitCommand } from "../../../utils/run-git-command.js";
import { RewindNotAppliedError } from "../agent-sdk-types.js";

export const CHECKPOINT_REF_NAMESPACE = "refs/paseo/checkpoints";
export const DEFAULT_MAX_CHECKPOINTS_PER_AGENT = 30;
const DEFAULT_WORKTREE_CACHE_TTL_MS = 5_000;
const SAFE_REF_SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/;
const CHECKPOINT_GIT_IDENTITY_NAME = "Paseo Checkpoint";
const CHECKPOINT_GIT_IDENTITY_EMAIL = "checkpoint@paseo.local";

export interface GitCheckpointStoreOptions {
  maxCheckpointsPerAgent?: number;
  runGitCommand?: RunGitCommand;
  logger?: Pick<Logger, "debug" | "warn">;
  worktreeCacheTtlMs?: number;
}

export interface GitCheckpointTarget {
  agentId: string;
  messageId: string;
  cwd: string;
}

export interface GitCheckpointCapturedResult {
  captured: true;
  refName: string;
  commitSha: string;
  treeSha: string;
  repoRoot: string;
}

export interface GitCheckpointSkippedResult {
  captured: false;
  reason: "not_git_worktree";
}

export type GitCheckpointCaptureResult = GitCheckpointCapturedResult | GitCheckpointSkippedResult;

export interface GitCheckpointRestoreResult {
  refName: string;
  treeSha: string;
  repoRoot: string;
  removedFiles: string[];
}

interface RepoRootCacheEntry {
  repoRoot: string | null;
  expiresAt: number;
}

export function sanitizeCheckpointRefSegment(raw: string): string {
  if (SAFE_REF_SEGMENT_PATTERN.test(raw)) {
    return raw;
  }
  const slug = raw
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/^[^A-Za-z0-9]+/, "")
    .replace(/_+$/, "")
    .slice(0, 40);
  const hash = createHash("sha256").update(raw).digest("hex").slice(0, 16);
  const prefix = slug.length > 0 ? slug : "seg";
  return `${prefix}-${hash}`;
}

export function buildAgentCheckpointRefPrefix(agentId: string): string {
  return `${CHECKPOINT_REF_NAMESPACE}/${sanitizeCheckpointRefSegment(agentId)}/`;
}

export function buildCheckpointRefName(agentId: string, messageId: string): string {
  return `${buildAgentCheckpointRefPrefix(agentId)}${sanitizeCheckpointRefSegment(messageId)}`;
}

function splitNullDelimited(output: string): string[] {
  if (output.length === 0) {
    return [];
  }
  return output.split("\0").filter((entry) => entry.length > 0);
}

function isSafeWorktreeRelativePath(relPath: string): boolean {
  if (relPath.length === 0 || relPath.endsWith("/") || isAbsolute(relPath)) {
    return false;
  }
  const normalized = relPath.replace(/\\/g, "/");
  if (normalized === ".git" || normalized.startsWith(".git/")) {
    return false;
  }
  const segments = normalized.split("/");
  return !segments.some((segment) => segment === "" || segment === "." || segment === "..");
}

function isStrictlyInsideDirectory(rootDir: string, candidatePath: string): boolean {
  const rel = relative(rootDir, candidatePath);
  return rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel);
}

function isErrnoCode(error: unknown, codes: readonly string[]): boolean {
  if (!(error instanceof Error) || !("code" in error)) {
    return false;
  }
  const { code } = error;
  return typeof code === "string" && codes.includes(code);
}

async function pruneEmptyParentDirectories(startDir: string, stopAtRoot: string): Promise<void> {
  let current = startDir;
  while (isStrictlyInsideDirectory(stopAtRoot, current)) {
    try {
      await rmdir(current);
    } catch (error) {
      if (isErrnoCode(error, ["ENOENT", "ENOTEMPTY", "EEXIST", "EACCES", "EPERM"])) {
        return;
      }
      throw error;
    }
    const parent = dirname(current);
    if (parent === current) {
      return;
    }
    current = parent;
  }
}

export class GitCheckpointStore {
  private readonly maxCheckpointsPerAgent: number;
  private readonly runGit: RunGitCommand;
  private readonly logger?: Pick<Logger, "debug" | "warn">;
  private readonly worktreeCacheTtlMs: number;
  private readonly repoRootCache = new Map<string, RepoRootCacheEntry>();
  private readonly agentRepoRoots = new Map<string, Set<string>>();
  private lastCommitTimestampSec = 0;

  constructor(options: GitCheckpointStoreOptions = {}) {
    this.maxCheckpointsPerAgent = Math.max(
      1,
      options.maxCheckpointsPerAgent ?? DEFAULT_MAX_CHECKPOINTS_PER_AGENT,
    );
    this.runGit = options.runGitCommand ?? runGitCommand;
    this.logger = options.logger;
    this.worktreeCacheTtlMs = options.worktreeCacheTtlMs ?? DEFAULT_WORKTREE_CACHE_TTL_MS;
  }

  async resolveRepoRoot(
    cwd: string,
    options: { bypassCache?: boolean } = {},
  ): Promise<string | null> {
    const cacheKey = resolve(cwd);
    const now = Date.now();
    if (!options.bypassCache && this.worktreeCacheTtlMs > 0) {
      const cached = this.repoRootCache.get(cacheKey);
      if (cached && cached.expiresAt > now) {
        return cached.repoRoot;
      }
    }

    const repoRoot = await this.probeRepoRoot(cwd);
    if (this.worktreeCacheTtlMs > 0) {
      this.repoRootCache.set(cacheKey, {
        repoRoot,
        expiresAt: now + this.worktreeCacheTtlMs,
      });
    }
    return repoRoot;
  }

  async isGitWorktree(cwd: string, options: { bypassCache?: boolean } = {}): Promise<boolean> {
    return (await this.resolveRepoRoot(cwd, options)) !== null;
  }

  async hasCheckpoint(target: GitCheckpointTarget): Promise<boolean> {
    const repoRoot = await this.resolveRepoRoot(target.cwd, { bypassCache: true });
    if (!repoRoot) {
      return false;
    }
    const refName = buildCheckpointRefName(target.agentId, target.messageId);
    const treeSha = await this.resolveRefTreeSha(repoRoot, refName);
    return treeSha !== null;
  }

  async listCheckpoints(agentId: string, cwd: string): Promise<string[]> {
    const repoRoot = await this.resolveRepoRoot(cwd, { bypassCache: true });
    if (!repoRoot) {
      return [];
    }
    return this.listCheckpointsAtRepoRoot(agentId, repoRoot);
  }

  async captureBeforeTurn(target: GitCheckpointTarget): Promise<GitCheckpointCaptureResult> {
    const repoRoot = await this.resolveRepoRoot(target.cwd, { bypassCache: true });
    if (!repoRoot) {
      return { captured: false, reason: "not_git_worktree" };
    }

    const refName = buildCheckpointRefName(target.agentId, target.messageId);
    const tempDir = await mkdtemp(join(tmpdir(), "paseo-git-checkpoint-"));
    const tempIndexPath = join(tempDir, "index");

    let treeSha: string;
    let commitSha: string;
    try {
      await this.seedTempIndexFromRepoIndex(repoRoot, tempIndexPath);
      const indexEnv = { GIT_INDEX_FILE: tempIndexPath };
      await this.runGit(["add", "-A"], { cwd: repoRoot, envOverlay: indexEnv });
      const writeTree = await this.runGit(["write-tree"], { cwd: repoRoot, envOverlay: indexEnv });
      treeSha = writeTree.stdout.trim();
      const parentSha = await this.resolveHeadCommitSha(repoRoot);
      const gitDate = this.nextMonotonicGitDate();
      const commitArgs = [
        "-c",
        "commit.gpgsign=false",
        "commit-tree",
        treeSha,
        ...(parentSha ? ["-p", parentSha] : []),
        "-m",
        `paseo checkpoint ${target.agentId}/${target.messageId}`,
      ];
      const commitTree = await this.runGit(commitArgs, {
        cwd: repoRoot,
        envOverlay: {
          GIT_AUTHOR_NAME: CHECKPOINT_GIT_IDENTITY_NAME,
          GIT_AUTHOR_EMAIL: CHECKPOINT_GIT_IDENTITY_EMAIL,
          GIT_AUTHOR_DATE: gitDate,
          GIT_COMMITTER_NAME: CHECKPOINT_GIT_IDENTITY_NAME,
          GIT_COMMITTER_EMAIL: CHECKPOINT_GIT_IDENTITY_EMAIL,
          GIT_COMMITTER_DATE: gitDate,
        },
      });
      commitSha = commitTree.stdout.trim();
      await this.runGit(["update-ref", refName, commitSha], { cwd: repoRoot });
    } finally {
      await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    }

    this.rememberAgentRepoRoot(target.agentId, repoRoot);
    await this.pruneAgentCheckpoints(target.agentId, repoRoot, refName);
    return { captured: true, refName, commitSha, treeSha, repoRoot };
  }

  async restore(target: GitCheckpointTarget): Promise<GitCheckpointRestoreResult> {
    const repoRoot = await this.resolveRepoRoot(target.cwd, { bypassCache: true });
    if (!repoRoot) {
      throw new RewindNotAppliedError("Workspace is not a Git repository");
    }

    const refName = buildCheckpointRefName(target.agentId, target.messageId);
    const treeSha = await this.resolveRefTreeSha(repoRoot, refName);
    if (!treeSha) {
      throw new RewindNotAppliedError("No file checkpoint found for this message");
    }

    const treeList = await this.runGit(["ls-tree", "-r", "-z", "--name-only", treeSha], {
      cwd: repoRoot,
    });
    const snapshotFiles = new Set(splitNullDelimited(treeList.stdout));

    const tempDir = await mkdtemp(join(tmpdir(), "paseo-git-restore-"));
    const snapshotIndexPath = join(tempDir, "index");
    const indexEnv = { GIT_INDEX_FILE: snapshotIndexPath };
    const removedFiles: string[] = [];

    try {
      if (snapshotFiles.size > 0) {
        await this.runGit(["read-tree", treeSha], { cwd: repoRoot, envOverlay: indexEnv });
        await this.restoreSnapshotGitignoreFiles(repoRoot, snapshotFiles, indexEnv);
      }

      const currentFilesOutput = await this.runGit(
        ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        { cwd: repoRoot },
      );
      const currentFiles = splitNullDelimited(currentFilesOutput.stdout);

      for (const relPath of currentFiles) {
        if (snapshotFiles.has(relPath) || !isSafeWorktreeRelativePath(relPath)) {
          continue;
        }
        const absPath = resolve(repoRoot, relPath);
        if (!isStrictlyInsideDirectory(repoRoot, absPath)) {
          continue;
        }
        const entryStat = await lstat(absPath).catch(() => null);
        if (!entryStat || entryStat.isDirectory()) {
          continue;
        }
        await unlink(absPath).catch((error) => {
          if (!isErrnoCode(error, ["ENOENT"])) {
            throw error;
          }
        });
        removedFiles.push(relPath);
        await pruneEmptyParentDirectories(dirname(absPath), repoRoot);
      }

      if (snapshotFiles.size > 0) {
        await this.checkoutSnapshotIndex(repoRoot, snapshotFiles, indexEnv);
      }
    } finally {
      await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    }

    return { refName, treeSha, repoRoot, removedFiles };
  }

  async cleanupAgent(agentId: string, cwd?: string): Promise<void> {
    const roots = new Set<string>(this.agentRepoRoots.get(agentId) ?? []);
    this.agentRepoRoots.delete(agentId);

    if (cwd) {
      const resolvedRoot = await this.resolveRepoRoot(cwd, { bypassCache: true });
      if (resolvedRoot) {
        roots.add(resolvedRoot);
      }
    }

    for (const repoRoot of roots) {
      try {
        const refs = await this.listCheckpointsAtRepoRoot(agentId, repoRoot);
        await this.deleteRefs(repoRoot, refs);
      } catch (error) {
        this.logger?.warn(
          { err: error, agentId, repoRoot },
          "Failed to clean up Git checkpoint refs for agent",
        );
      }
    }
  }

  private async probeRepoRoot(cwd: string): Promise<string | null> {
    try {
      const result = await this.runGit(["rev-parse", "--is-inside-work-tree", "--show-toplevel"], {
        cwd,
        acceptExitCodes: [0, 128],
      });
      if (result.exitCode !== 0) {
        return null;
      }
      const lines = result.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      if (lines[0] !== "true" || !lines[1]) {
        return null;
      }
      return lines[1];
    } catch {
      return null;
    }
  }

  private async seedTempIndexFromRepoIndex(repoRoot: string, tempIndexPath: string): Promise<void> {
    const indexPathResult = await this.runGit(["rev-parse", "--git-path", "index"], {
      cwd: repoRoot,
    });
    const rawIndexPath = indexPathResult.stdout.trim();
    if (!rawIndexPath) {
      return;
    }
    const realIndexPath = resolve(repoRoot, rawIndexPath);
    try {
      await copyFile(realIndexPath, tempIndexPath);
    } catch (error) {
      if (!isErrnoCode(error, ["ENOENT"])) {
        throw error;
      }
    }
  }

  private async resolveHeadCommitSha(repoRoot: string): Promise<string | null> {
    const result = await this.runGit(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"], {
      cwd: repoRoot,
      acceptExitCodes: [0, 1, 128],
    });
    if (result.exitCode !== 0) {
      return null;
    }
    const sha = result.stdout.trim();
    return sha.length > 0 ? sha : null;
  }

  private async resolveRefTreeSha(repoRoot: string, refName: string): Promise<string | null> {
    const result = await this.runGit(["rev-parse", "--verify", "--quiet", `${refName}^{tree}`], {
      cwd: repoRoot,
      acceptExitCodes: [0, 1, 128],
    });
    if (result.exitCode !== 0) {
      return null;
    }
    const sha = result.stdout.trim();
    return sha.length > 0 ? sha : null;
  }

  private nextMonotonicGitDate(): string {
    const nowSec = Math.floor(Date.now() / 1000);
    const commitSec = Math.max(nowSec, this.lastCommitTimestampSec + 1);
    this.lastCommitTimestampSec = commitSec;
    return `${commitSec} +0000`;
  }

  private rememberAgentRepoRoot(agentId: string, repoRoot: string): void {
    let roots = this.agentRepoRoots.get(agentId);
    if (!roots) {
      roots = new Set();
      this.agentRepoRoots.set(agentId, roots);
    }
    roots.add(repoRoot);
  }

  private async listCheckpointsAtRepoRoot(agentId: string, repoRoot: string): Promise<string[]> {
    const prefix = buildAgentCheckpointRefPrefix(agentId);
    const result = await this.runGit(
      ["for-each-ref", "--sort=-committerdate", "--format=%(refname)", prefix],
      { cwd: repoRoot },
    );
    return result.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith(prefix));
  }

  private async deleteRefs(repoRoot: string, refs: readonly string[]): Promise<void> {
    if (refs.length === 0) {
      return;
    }
    const input = `${refs.map((ref) => `delete ${ref}`).join("\n")}\n`;
    await this.runGit(["update-ref", "--stdin"], { cwd: repoRoot, input });
  }

  private async pruneAgentCheckpoints(
    agentId: string,
    repoRoot: string,
    preserveRefName: string,
  ): Promise<void> {
    try {
      const refs = await this.listCheckpointsAtRepoRoot(agentId, repoRoot);
      if (refs.length <= this.maxCheckpointsPerAgent) {
        return;
      }
      const refsToDelete = refs
        .slice(this.maxCheckpointsPerAgent)
        .filter((ref) => ref !== preserveRefName);
      await this.deleteRefs(repoRoot, refsToDelete);
    } catch (error) {
      this.logger?.warn(
        { err: error, agentId, repoRoot },
        "Failed to prune excess Git checkpoints",
      );
    }
  }

  private async checkoutSnapshotIndex(
    repoRoot: string,
    snapshotFiles: ReadonlySet<string>,
    indexEnv: Record<string, string>,
  ): Promise<void> {
    try {
      await this.runGit(["checkout-index", "-a", "-f"], { cwd: repoRoot, envOverlay: indexEnv });
    } catch (error) {
      // An empty directory at a snapshot file path isn't listed by `git ls-files`; clear any
      // empty directory blocking a snapshot file and retry once.
      let clearedBlockingDir = false;
      for (const relPath of snapshotFiles) {
        if (!isSafeWorktreeRelativePath(relPath)) {
          continue;
        }
        const absPath = resolve(repoRoot, relPath);
        if (!isStrictlyInsideDirectory(repoRoot, absPath)) {
          continue;
        }
        const entryStat = await lstat(absPath).catch(() => null);
        if (!entryStat?.isDirectory()) {
          continue;
        }
        try {
          await rmdir(absPath);
          clearedBlockingDir = true;
        } catch {
          // Non-empty directory (e.g. contains ignored files): let git surface the real error.
        }
      }
      if (!clearedBlockingDir) {
        throw error;
      }
      await this.runGit(["checkout-index", "-a", "-f"], { cwd: repoRoot, envOverlay: indexEnv });
    }
  }

  /**
   * Restores `.gitignore` files from the snapshot before scanning untracked files so that an
   * agent turn deleting or editing `.gitignore` cannot cause ignored paths like `node_modules`
   * to look untracked and be deleted during restore.
   */
  private async restoreSnapshotGitignoreFiles(
    repoRoot: string,
    snapshotFiles: ReadonlySet<string>,
    indexEnv: Record<string, string>,
  ): Promise<void> {
    const gitignorePaths: string[] = [];
    for (const relPath of snapshotFiles) {
      if (relPath !== ".gitignore" && !relPath.endsWith("/.gitignore")) {
        continue;
      }
      const absPath = resolve(repoRoot, relPath);
      const existing = await lstat(absPath).catch(() => null);
      if (existing?.isDirectory()) {
        continue;
      }
      gitignorePaths.push(relPath);
    }
    if (gitignorePaths.length === 0) {
      return;
    }
    try {
      await this.runGit(["checkout-index", "-f", "--", ...gitignorePaths], {
        cwd: repoRoot,
        envOverlay: indexEnv,
      });
    } catch (error) {
      this.logger?.debug(
        { err: error, repoRoot },
        "Skipped pre-restore of snapshot .gitignore files before file conflict cleanup",
      );
    }
  }
}
