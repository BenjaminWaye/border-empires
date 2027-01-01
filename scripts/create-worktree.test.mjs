import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import test from "node:test";

const source = () => readFileSync(fileURLToPath(new URL("./create-worktree.sh", import.meta.url)), "utf8");

test("create-worktree uses the remote feature branch as its default start point", () => {
  assert.match(source(), /start_point="\$\{2:-origin\/develop\}"/);
});

test("create-worktree cleans up merged worktrees before adding a new one", () => {
  const src = source();
  const gcAt = src.indexOf("scripts/worktree-gc.sh\" --quiet");
  const addAt = src.indexOf("worktree add");
  assert.ok(gcAt > 0, "create-worktree must call worktree-gc");
  assert.ok(gcAt < addAt, "worktree-gc must run before the new worktree exists");
  assert.match(src, /BE_WORKTREE_GC:-1/);
});
