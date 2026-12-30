import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import test from "node:test";

const script = fileURLToPath(new URL("./worktree-gc.sh", import.meta.url));

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
const gc = (cwd, ...args) =>
  execFileSync("bash", [script, "--no-fetch", "--base", "develop", "--min-age-hours", "0", ...args], { cwd, encoding: "utf8" });

const setup = () => {
  const root = mkdtempSync(join(tmpdir(), "worktree-gc-"));
  const repo = join(root, "repo");
  execFileSync("git", ["init", "-q", "-b", "develop", repo]);
  git(repo, "config", "user.email", "test@example.com");
  git(repo, "config", "user.name", "Test");
  writeFileSync(join(repo, "a.txt"), "a\n");
  git(repo, "add", ".");
  git(repo, "commit", "-qm", "init");

  const add = (name) => {
    const path = join(repo, ".codex-worktrees", name);
    git(repo, "worktree", "add", "-q", "-b", `agent/${name}`, path, "develop");
    return path;
  };

  const merged = add("merged");

  const dirty = add("merged-dirty");
  writeFileSync(join(dirty, "wip.txt"), "uncommitted\n");

  const unmerged = add("unmerged");
  writeFileSync(join(unmerged, "b.txt"), "b\n");
  git(unmerged, "add", ".");
  git(unmerged, "commit", "-qm", "unmerged work");

  const landed = add("landed");
  writeFileSync(join(landed, "c.txt"), "c\n");
  git(landed, "add", ".");
  git(landed, "commit", "-qm", "landed work");
  git(repo, "merge", "-q", "--no-ff", "agent/landed", "-m", "Merge agent/landed");

  return { root, repo, merged, dirty, unmerged, landed };
};

test("removes merged clean worktrees and their branches, keeps the rest", () => {
  const t = setup();
  try {
    const out = gc(t.repo);
    assert.equal(existsSync(t.merged), false);
    assert.equal(existsSync(t.landed), false);
    assert.equal(existsSync(t.dirty), true, "dirty worktree must be kept");
    assert.equal(existsSync(t.unmerged), true, "unmerged worktree must be kept");
    const branches = git(t.repo, "branch", "--format=%(refname:short)").split("\n");
    assert.ok(!branches.includes("agent/merged"));
    assert.ok(!branches.includes("agent/landed"));
    assert.ok(branches.includes("agent/merged-dirty"));
    assert.ok(branches.includes("agent/unmerged"));
    assert.ok(branches.includes("develop"));
    assert.match(out, /removed 2, kept 2, deleted 2 local branches/);
  } finally {
    rmSync(t.root, { recursive: true, force: true });
  }
});

test("--dry-run changes nothing", () => {
  const t = setup();
  try {
    const out = gc(t.repo, "--dry-run");
    assert.equal(existsSync(t.merged), true);
    assert.equal(existsSync(t.landed), true);
    assert.match(out, /would remove 2/);
  } finally {
    rmSync(t.root, { recursive: true, force: true });
  }
});

test("never removes the worktree it is run from", () => {
  const t = setup();
  try {
    const out = gc(t.merged);
    assert.equal(existsSync(t.merged), true);
    assert.equal(existsSync(t.landed), false);
    assert.match(out, /current worktree/);
  } finally {
    rmSync(t.root, { recursive: true, force: true });
  }
});

test("handles detached worktrees and keeps locked ones", () => {
  const t = setup();
  try {
    const detached = join(t.repo, ".codex-worktrees", "detached");
    git(t.repo, "worktree", "add", "-q", "--detach", detached, "develop");
    const lockedDetached = join(t.repo, ".codex-worktrees", "locked-detached");
    git(t.repo, "worktree", "add", "-q", "--detach", lockedDetached, "develop");
    git(t.repo, "worktree", "lock", lockedDetached);

    const out = gc(t.repo);
    assert.equal(existsSync(detached), false, "merged detached worktree is removed");
    assert.equal(existsSync(lockedDetached), true, "locked detached worktree must be kept");
    assert.match(out, /removed .*detached \(detached@[0-9a-f]{9}, merged/);
    assert.match(out, /keep .*locked-detached \(detached@[0-9a-f]{9}\): locked/);
  } finally {
    rmSync(t.root, { recursive: true, force: true });
  }
});

test("keeps worktrees younger than the minimum age by default", () => {
  const t = setup();
  try {
    const out = execFileSync("bash", [script, "--no-fetch", "--base", "develop"], { cwd: t.repo, encoding: "utf8" });
    assert.equal(existsSync(t.merged), true, "fresh worktree must survive the default age guard");
    assert.equal(existsSync(t.landed), true);
    assert.match(out, /merged \(agent\/merged\): created 0h ago/);
  } finally {
    rmSync(t.root, { recursive: true, force: true });
  }
});

test("a second concurrent run exits without touching anything", () => {
  const t = setup();
  try {
    const lock = join(git(t.repo, "rev-parse", "--path-format=absolute", "--git-common-dir"), "worktree-gc.lock");
    mkdirSync(lock);
    const out = gc(t.repo);
    assert.match(out, /another run is in progress/);
    assert.equal(existsSync(t.merged), true);
    rmdirSync(lock);
    gc(t.repo);
    assert.equal(existsSync(t.merged), false, "runs normally once the lock is gone");
  } finally {
    rmSync(t.root, { recursive: true, force: true });
  }
});

test("--keep-branches removes folders but keeps branches", () => {
  const t = setup();
  try {
    gc(t.repo, "--keep-branches");
    assert.equal(existsSync(t.merged), false);
    const branches = git(t.repo, "branch", "--format=%(refname:short)").split("\n");
    assert.ok(branches.includes("agent/merged"));
    assert.ok(branches.includes("agent/landed"));
  } finally {
    rmSync(t.root, { recursive: true, force: true });
  }
});

test("stays quiet with thousands of merged branches (no broken pipe)", () => {
  const t = setup();
  try {
    const head = git(t.repo, "rev-parse", "develop");
    const refs = Array.from({ length: 3000 }, (_, i) => `create refs/heads/bulk/b${i} ${head}\n`).join("");
    execFileSync("git", ["update-ref", "--stdin"], { cwd: t.repo, input: refs });
    const res = spawnSync("bash", [script, "--no-fetch", "--base", "develop", "--min-age-hours", "0", "--keep-branches"], {
      cwd: t.repo,
      encoding: "utf8",
    });
    assert.equal(res.status, 0);
    assert.doesNotMatch(res.stderr, /Broken pipe|write error/);
    assert.match(res.stdout, /removed 2, kept 2/);
  } finally {
    rmSync(t.root, { recursive: true, force: true });
  }
});

test("works with GNU stat, where stat -f prints filesystem info", () => {
  const t = setup();
  const bin = join(t.root, "bin");
  mkdirSync(bin);
  // Mimic GNU coreutils: -f succeeds with multi-line filesystem output, -c %Y prints the mtime.
  writeFileSync(
    join(bin, "stat"),
    '#!/bin/bash\nif [[ "$1" == "-f" ]]; then printf \'  File: "%s"\\n    ID: 0 Namelen: 255\\n\' "$3"; exit 0; fi\n' +
      'if [[ "$1" == "-c" ]]; then echo 1000000000; exit 0; fi\nexit 1\n',
    { mode: 0o755 },
  );
  try {
    const out = execFileSync("bash", [script, "--no-fetch", "--base", "develop", "--min-age-hours", "1"], {
      cwd: t.repo,
      encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    });
    assert.match(out, /removed 2, kept 2/);
  } finally {
    rmSync(t.root, { recursive: true, force: true });
  }
});
