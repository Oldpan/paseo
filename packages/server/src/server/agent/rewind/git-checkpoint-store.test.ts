import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { RewindNotAppliedError } from "../agent-sdk-types.js";
import {
  buildCheckpointRefName,
  CHECKPOINT_REF_NAMESPACE,
  GitCheckpointStore,
  sanitizeCheckpointRefSegment,
} from "./git-checkpoint-store.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function createTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

const TEST_GIT_ENV = {
  GIT_AUTHOR_NAME: "Test User",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test User",
  GIT_COMMITTER_EMAIL: "test@example.com",
};

async function git(cwd: string, args: string[]): Promise<string> {
  const result = await runGitCommand(args, { cwd, envOverlay: TEST_GIT_ENV });
  return result.stdout.trim();
}

async function createGitRepo(options: { initialCommit?: boolean } = {}): Promise<string> {
  const repoDir = await createTempDir("paseo-git-checkpoint-repo-");
  await git(repoDir, ["init"]);
  if (options.initialCommit !== false) {
    await writeFile(join(repoDir, ".gitignore"), "node_modules/\n.env\n*.log\n");
    await writeFile(join(repoDir, "tracked.txt"), "initial tracked\n");
    await writeFile(join(repoDir, "keep-me.txt"), "original keep\n");
    await git(repoDir, ["add", "-A"]);
    await git(repoDir, ["-c", "commit.gpgsign=false", "commit", "-m", "initial commit"]);
  }
  return repoDir;
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await lstat(filePath);
    return true;
  } catch {
    return false;
  }
}

describe("GitCheckpointStore ref sanitization", () => {
  test("sanitizes unsafe ref segments without escaping namespace or violating git ref format", async () => {
    const repoDir = await createGitRepo();
    const trickyInputs = [
      "",
      ".",
      "..",
      "@",
      "../../heads/main",
      "agent/with/slashes",
      "foo.lock",
      "a..b",
      "msg@{0}",
      "space and ~^:?*[\\]",
      "x".repeat(150),
    ];

    const sanitized = new Set<string>();
    for (const raw of trickyInputs) {
      const seg = sanitizeCheckpointRefSegment(raw);
      expect(seg).toMatch(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);
      sanitized.add(seg);

      const refName = buildCheckpointRefName(raw, raw);
      expect(refName.startsWith(`${CHECKPOINT_REF_NAMESPACE}/`)).toBe(true);
      expect(refName.split("/")).toHaveLength(5);

      const check = await runGitCommand(["check-ref-format", refName], {
        cwd: repoDir,
        acceptExitCodes: [0, 1],
      });
      expect(check.exitCode).toBe(0);
    }

    expect(sanitized.size).toBe(trickyInputs.length);
    expect(sanitizeCheckpointRefSegment("agent-123_abc")).toBe("agent-123_abc");
  });
});

describe("GitCheckpointStore", () => {
  test("silently skips non-git directories on capture and rejects restore cleanly", async () => {
    const nonGitDir = await createTempDir("paseo-non-git-");
    await writeFile(join(nonGitDir, "hello.txt"), "world\n");
    const store = new GitCheckpointStore();

    expect(await store.isGitWorktree(nonGitDir)).toBe(false);
    expect(await store.resolveRepoRoot(nonGitDir)).toBeNull();
    expect(
      await store.captureBeforeTurn({ agentId: "agent-1", messageId: "msg-1", cwd: nonGitDir }),
    ).toEqual({ captured: false, reason: "not_git_worktree" });

    await expect(
      store.restore({ agentId: "agent-1", messageId: "msg-1", cwd: nonGitDir }),
    ).rejects.toBeInstanceOf(RewindNotAppliedError);

    await expect(store.cleanupAgent("agent-1", nonGitDir)).resolves.toBeUndefined();
  });

  test("restores tracked edits, deleted files, and untracked files while preserving ignored files and git state", async () => {
    const repoDir = await createGitRepo();
    const store = new GitCheckpointStore();

    // Ignored files before the turn.
    await mkdir(join(repoDir, "node_modules/pkg"), { recursive: true });
    await writeFile(join(repoDir, "node_modules/pkg/index.js"), "module.exports = 1;\n");
    await writeFile(join(repoDir, ".env"), "API_KEY=before\n");
    // Non-ignored untracked file that existed before the turn (including spaces & unicode).
    await writeFile(join(repoDir, "pre-existing.txt"), "before turn\n");
    await writeFile(join(repoDir, "测试 file.txt"), "unicode before\n");
    // File that will be replaced by an empty directory during the turn.
    await writeFile(join(repoDir, "empty-dir-swap"), "regular file\n");
    // Staged change in user's real .git/index (must never be touched).
    await writeFile(join(repoDir, "tracked.txt"), "staged in real index\n");
    await git(repoDir, ["add", "tracked.txt"]);
    // Further unstaged edit in working tree.
    await writeFile(join(repoDir, "tracked.txt"), "working tree before turn\n");
    // Type-swap fixtures.
    await mkdir(join(repoDir, "was-dir"), { recursive: true });
    await writeFile(join(repoDir, "was-dir/child.txt"), "inside dir\n");
    await writeFile(join(repoDir, "was-file"), "plain file\n");

    const headBefore = await git(repoDir, ["rev-parse", "HEAD"]);
    const branchesBefore = await git(repoDir, ["branch", "--list"]);
    const logBefore = await git(repoDir, ["log", "--oneline"]);
    const stagedBefore = await git(repoDir, ["diff", "--cached"]);

    const capture = await store.captureBeforeTurn({
      agentId: "agent-1",
      messageId: "msg-1",
      cwd: repoDir,
    });
    expect(capture).toMatchObject({
      captured: true,
      refName: "refs/paseo/checkpoints/agent-1/msg-1",
    });

    // Real index, HEAD, branches, and log must be completely unchanged after capture.
    expect(await git(repoDir, ["rev-parse", "HEAD"])).toBe(headBefore);
    expect(await git(repoDir, ["branch", "--list"])).toBe(branchesBefore);
    expect(await git(repoDir, ["log", "--oneline"])).toBe(logBefore);
    expect(await git(repoDir, ["diff", "--cached"])).toBe(stagedBefore);

    // Simulate an agent turn making destructive changes.
    await writeFile(join(repoDir, "tracked.txt"), "agent overwrote tracked\n");
    await rm(join(repoDir, "keep-me.txt"));
    await writeFile(join(repoDir, "pre-existing.txt"), "agent modified pre-existing\n");
    await writeFile(join(repoDir, "测试 file.txt"), "unicode mutated\n");
    await writeFile(join(repoDir, "新建 file.txt"), "new unicode file\n");
    await rm(join(repoDir, "empty-dir-swap"));
    await mkdir(join(repoDir, "empty-dir-swap"));
    await writeFile(join(repoDir, "new-file.txt"), "created by agent\n");
    await mkdir(join(repoDir, "new-dir/nested"), { recursive: true });
    await writeFile(join(repoDir, "new-dir/nested/deep.txt"), "deep new file\n");
    // Ignored file inside a newly created directory must survive directory pruning.
    await mkdir(join(repoDir, "mixed-dir"), { recursive: true });
    await writeFile(join(repoDir, "mixed-dir/added.txt"), "remove me\n");
    await writeFile(join(repoDir, "mixed-dir/keep.log"), "ignored log\n");
    // Ignored files modified/added during the turn.
    await writeFile(join(repoDir, ".env"), "API_KEY=after\n");
    await writeFile(join(repoDir, "node_modules/pkg/extra.js"), "module.exports = 2;\n");
    // Agent deletes .gitignore during the turn — ignored files must still survive restore!
    await rm(join(repoDir, ".gitignore"));
    // Swap file <-> directory types.
    await rm(join(repoDir, "was-dir"), { recursive: true, force: true });
    await writeFile(join(repoDir, "was-dir"), "now a file\n");
    await rm(join(repoDir, "was-file"));
    await mkdir(join(repoDir, "was-file"), { recursive: true });
    await writeFile(join(repoDir, "was-file/inside.txt"), "now a dir\n");

    const restored = await store.restore({
      agentId: "agent-1",
      messageId: "msg-1",
      cwd: repoDir,
    });
    expect(restored.removedFiles).toEqual(
      expect.arrayContaining([
        "new-file.txt",
        "new-dir/nested/deep.txt",
        "mixed-dir/added.txt",
        "was-dir",
        "was-file/inside.txt",
      ]),
    );

    // Restored files match exact pre-turn working tree state.
    expect(await readFile(join(repoDir, "tracked.txt"), "utf8")).toBe("working tree before turn\n");
    expect(await readFile(join(repoDir, "keep-me.txt"), "utf8")).toBe("original keep\n");
    expect(await readFile(join(repoDir, "pre-existing.txt"), "utf8")).toBe("before turn\n");
    expect(await readFile(join(repoDir, "测试 file.txt"), "utf8")).toBe("unicode before\n");
    expect(await pathExists(join(repoDir, "新建 file.txt"))).toBe(false);
    expect(await readFile(join(repoDir, "empty-dir-swap"), "utf8")).toBe("regular file\n");
    expect(await readFile(join(repoDir, ".gitignore"), "utf8")).toBe(
      "node_modules/\n.env\n*.log\n",
    );
    expect(await readFile(join(repoDir, "was-dir/child.txt"), "utf8")).toBe("inside dir\n");
    expect(await readFile(join(repoDir, "was-file"), "utf8")).toBe("plain file\n");

    // Newly created non-ignored files and empty directories are removed.
    expect(await pathExists(join(repoDir, "new-file.txt"))).toBe(false);
    expect(await pathExists(join(repoDir, "new-dir"))).toBe(false);
    expect(await pathExists(join(repoDir, "mixed-dir/added.txt"))).toBe(false);

    // Ignored files and .git are strictly preserved.
    expect(await readFile(join(repoDir, "node_modules/pkg/index.js"), "utf8")).toBe(
      "module.exports = 1;\n",
    );
    expect(await readFile(join(repoDir, "node_modules/pkg/extra.js"), "utf8")).toBe(
      "module.exports = 2;\n",
    );
    expect(await readFile(join(repoDir, ".env"), "utf8")).toBe("API_KEY=after\n");
    expect(await readFile(join(repoDir, "mixed-dir/keep.log"), "utf8")).toBe("ignored log\n");
    expect(await pathExists(join(repoDir, ".git"))).toBe(true);

    // HEAD, branches, commit history, and real staged index remain untouched.
    expect(await git(repoDir, ["rev-parse", "HEAD"])).toBe(headBefore);
    expect(await git(repoDir, ["branch", "--list"])).toBe(branchesBefore);
    expect(await git(repoDir, ["log", "--oneline"])).toBe(logBefore);
    expect(await git(repoDir, ["diff", "--cached"])).toBe(stagedBefore);
  });

  test("handles unborn repositories with zero commits and empty worktrees safely", async () => {
    const repoDir = await createGitRepo({ initialCommit: false });
    const store = new GitCheckpointStore();

    // Capture completely empty unborn worktree.
    const emptyCapture = await store.captureBeforeTurn({
      agentId: "agent-unborn",
      messageId: "msg-empty",
      cwd: repoDir,
    });
    expect(emptyCapture).toMatchObject({ captured: true });

    await writeFile(join(repoDir, "first.txt"), "hello\n");
    const nonEmptyCapture = await store.captureBeforeTurn({
      agentId: "agent-unborn",
      messageId: "msg-1",
      cwd: repoDir,
    });
    expect(nonEmptyCapture).toMatchObject({ captured: true });

    await writeFile(join(repoDir, "first.txt"), "changed\n");
    await writeFile(join(repoDir, "second.txt"), "extra\n");

    await store.restore({ agentId: "agent-unborn", messageId: "msg-1", cwd: repoDir });
    expect(await readFile(join(repoDir, "first.txt"), "utf8")).toBe("hello\n");
    expect(await pathExists(join(repoDir, "second.txt"))).toBe(false);

    // Restore back to completely empty snapshot.
    await store.restore({ agentId: "agent-unborn", messageId: "msg-empty", cwd: repoDir });
    expect(await pathExists(join(repoDir, "first.txt"))).toBe(false);
    expect(await pathExists(join(repoDir, ".git"))).toBe(true);
  });

  test("works from a subdirectory and inside a linked git worktree", async () => {
    const mainRepo = await createGitRepo();
    const subDir = join(mainRepo, "packages/app");
    await mkdir(subDir, { recursive: true });
    await writeFile(join(subDir, "index.ts"), "export const v = 1;\n");

    const store = new GitCheckpointStore();
    await store.captureBeforeTurn({ agentId: "agent-sub", messageId: "m1", cwd: subDir });
    await writeFile(join(subDir, "index.ts"), "export const v = 2;\n");
    await writeFile(join(mainRepo, "tracked.txt"), "edited root\n");

    await store.restore({ agentId: "agent-sub", messageId: "m1", cwd: subDir });
    expect(await readFile(join(subDir, "index.ts"), "utf8")).toBe("export const v = 1;\n");
    expect(await readFile(join(mainRepo, "tracked.txt"), "utf8")).toBe("initial tracked\n");

    // Linked git worktree (.git is a file, not a directory).
    const wtBase = await createTempDir("paseo-git-wt-");
    const wtDir = join(wtBase, "linked");
    await git(mainRepo, ["worktree", "add", "-b", "wt-branch", wtDir]);

    await store.captureBeforeTurn({ agentId: "agent-wt", messageId: "m1", cwd: wtDir });
    await writeFile(join(wtDir, "tracked.txt"), "wt edit\n");
    await writeFile(join(wtDir, "wt-new.txt"), "temp\n");

    await store.restore({ agentId: "agent-wt", messageId: "m1", cwd: wtDir });
    expect(await readFile(join(wtDir, "tracked.txt"), "utf8")).toBe("initial tracked\n");
    expect(await pathExists(join(wtDir, "wt-new.txt"))).toBe(false);
    expect((await lstat(join(wtDir, ".git"))).isFile()).toBe(true);
  });

  test("prunes oldest checkpoints beyond maxCheckpointsPerAgent deterministically", async () => {
    const repoDir = await createGitRepo();
    const store = new GitCheckpointStore({ maxCheckpointsPerAgent: 3 });

    for (let i = 1; i <= 5; i += 1) {
      await writeFile(join(repoDir, "tracked.txt"), `version ${i}\n`);
      await store.captureBeforeTurn({
        agentId: "agent-prune",
        messageId: `msg-${i}`,
        cwd: repoDir,
      });
    }

    const refs = await store.listCheckpoints("agent-prune", repoDir);
    expect(refs).toEqual([
      "refs/paseo/checkpoints/agent-prune/msg-5",
      "refs/paseo/checkpoints/agent-prune/msg-4",
      "refs/paseo/checkpoints/agent-prune/msg-3",
    ]);

    expect(
      await store.hasCheckpoint({ agentId: "agent-prune", messageId: "msg-1", cwd: repoDir }),
    ).toBe(false);
    expect(
      await store.hasCheckpoint({ agentId: "agent-prune", messageId: "msg-5", cwd: repoDir }),
    ).toBe(true);
  });

  test("cleanupAgent removes only the target agent's refs even across fresh store instances", async () => {
    const repoDir = await createGitRepo();
    const store = new GitCheckpointStore();

    await store.captureBeforeTurn({ agentId: "agent-1", messageId: "m1", cwd: repoDir });
    await store.captureBeforeTurn({ agentId: "agent-1", messageId: "m2", cwd: repoDir });
    await store.captureBeforeTurn({ agentId: "agent-10", messageId: "m1", cwd: repoDir });

    // Clean up via a fresh store instance (simulating daemon restart) passing cwd.
    const restartedStore = new GitCheckpointStore();
    await restartedStore.cleanupAgent("agent-1", repoDir);

    expect(await restartedStore.listCheckpoints("agent-1", repoDir)).toEqual([]);
    expect(await restartedStore.listCheckpoints("agent-10", repoDir)).toEqual([
      "refs/paseo/checkpoints/agent-10/m1",
    ]);

    // Clean up agent-10 using in-memory tracked repoRoot without passing cwd.
    await store.cleanupAgent("agent-10");
    expect(await store.listCheckpoints("agent-10", repoDir)).toEqual([]);
  });

  test("throws RewindNotAppliedError when checkpoint ref does not exist", async () => {
    const repoDir = await createGitRepo();
    const store = new GitCheckpointStore();

    await expect(
      store.restore({ agentId: "agent-missing", messageId: "msg-404", cwd: repoDir }),
    ).rejects.toThrow("No file checkpoint found for this message");
  });
});
