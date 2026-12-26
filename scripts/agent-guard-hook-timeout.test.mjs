import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

/**
 * 入口のフック（scripts/agent-guard-hook.mjs）が、終わらない子を待ち続けないこと。
 * 子の上限の 10 秒を実際に待つので、`agent-guard-hook.test.mjs` から分けた。同じファイルに置くと、
 * 入口の変異を 1 件流すたびに 10 秒を待つ（#856）。
 */

const HOOK = new URL("./agent-guard-hook.mjs", import.meta.url).pathname;

/** SIGTERM を無視し、孫（別のセッションに移った sleep と、同じグループの sleep）が出力の管を握ったままにする偽の gh を置いて起動する。 */
function runWithStubbornGh(t, command) {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "hook-stubborn-"));
  t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
  const tool = (name, body) => fs.writeFileSync(path.join(bin, name), `#!${process.execPath}\n${body}\n`, { mode: 0o755 });
  tool(
    "gh",
    `const { spawn } = require("node:child_process");
process.on("SIGTERM", () => {});
spawn("sleep", ["30"], { stdio: "inherit" });
spawn("sleep", ["30"], { stdio: "inherit", detached: true });
setInterval(() => {}, 1000);`,
  );
  tool("git", `const a = process.argv.slice(2); if (a[0] === 'rev-parse') process.stdout.write('docs/9-x\\n'); else process.stdout.write('');`);
  const started = performance.now();
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_name: "Bash", cwd: bin, tool_input: { command } }),
    encoding: "utf8",
    timeout: 40_000,
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
  });
  return { r, elapsed: performance.now() - started };
}

test("入口: 孫が出力の管を握ったままでも、子の上限（10 秒）の少し上で、確かめられなかったと知らせて終わる", (t) => {
  const { r, elapsed } = runWithStubbornGh(t, 'gh pr create --title "x（#9）"');
  assert.equal(r.status, 0, r.stderr);
  // 止めずに知らせる出力（permissionDecision が無く、知らせの文がある）
  const out = JSON.parse(r.stdout);
  assert.equal("permissionDecision" in out.hookSpecificOutput, false, "止めている（ask・deny）");
  assert.ok(out.systemMessage.length > 0);
  assert.equal(out.hookSpecificOutput.additionalContext, out.systemMessage);
  assert.ok(elapsed < 16_000, `終わるまでに ${elapsed} ms かかった（フックの時間切れを超えうる）`);
});
