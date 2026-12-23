import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

/**
 * 入口のフック（scripts/agent-guard-hook.mjs）を実際に起動する自己テスト（#504）。
 * 配線（本番デプロイの判定の後に先行 PR の判定を呼ぶこと）は部品のテストでは守れない。
 * gh と git は PATH の先頭に置いた偽物で、ネットワークは叩かない。
 */

const HOOK = new URL("./agent-guard-hook.mjs", import.meta.url).pathname;

function run(t, command, { prs = "[]", branch = "docs/9-x", ghMarker = null, agentId = undefined } = {}) {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "hook-bin-"));
  t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
  const tool = (name, body) => fs.writeFileSync(path.join(bin, name), `#!${process.execPath}\n${body}\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, "pnpm-workspace.yaml"), 'packages:\n  - "apps/*"\n');
  fs.writeFileSync(path.join(bin, "package.json"), '{"name":"root"}');
  tool("gh", `${ghMarker ? `require("node:fs").writeFileSync(${JSON.stringify(ghMarker)}, "x");` : ""}process.stdout.write(${JSON.stringify(prs)});`);
  tool("git", `const a = process.argv.slice(2); if (a[0] === 'rev-parse') process.stdout.write(${JSON.stringify(`${branch}\n`)}); else if (a[0] === 'worktree') process.stdout.write('worktree ' + process.cwd() + '\\n'); else process.stdout.write('');`);
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_name: "Bash", cwd: bin, ...(agentId ? { agent_id: agentId } : {}), tool_input: { command } }),
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim() === "" ? null : JSON.parse(r.stdout);
}

/** 止めずに知らせる出力か（`permissionDecision` が無く、`systemMessage` と `additionalContext` がある。2026-12-20・#804: 先行 PR の確認は聞かない）。 */
function assertInformed(out) {
  assert.notEqual(out, null, "何も返らなかった");
  assert.equal("permissionDecision" in out.hookSpecificOutput, false, "止めている（ask・deny）");
  assert.ok(out.systemMessage.length > 0);
  assert.equal(out.hookSpecificOutput.additionalContext, out.systemMessage);
}

const pr = JSON.stringify([{ number: 501, title: "docs: 先行（#9）", body: "", state: "OPEN", headRefName: "x/501" }]);

test("入口: gh pr create で先行 PR があれば、止めずに知らせる（配線）", (t) => {
  const out = run(t, 'gh pr create --title "x（#9）"', { prs: pr });
  assertInformed(out);
  assert.match(out.systemMessage, /PR #501/);
});

test("入口: 先行が無ければ何も返さない・gh pr list は引かない", (t) => {
  assert.equal(run(t, "gh pr create --title x"), null);
  assert.equal(run(t, "gh pr list", { prs: pr }), null);
});

test("入口: 本番デプロイは従来どおり ask", (t) => {
  const out = run(t, "bash deploy/deploy.sh");
  assert.equal(out?.hookSpecificOutput.permissionDecision, "ask");
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /本番デプロイ/);
});

test("入口: --head の枝を自分の枝とし、その PR は先行に数えない", (t) => {
  const own = JSON.stringify([{ number: 501, title: "docs: 自分（#9）", body: "", state: "OPEN", headRefName: "docs/9-y" }]);
  assert.equal(run(t, "gh pr create --head docs/9-y", { prs: own, branch: "main" }), null);
  assertInformed(run(t, "gh pr create", { prs: own, branch: "docs/9-x" }));
});

test("入口: 本番デプロイに当たるコマンドでは先行 PR の確認（gh）を流さず、デプロイの ask をすぐ返す", (t) => {
  const marker = path.join(os.tmpdir(), `hook-gh-called-${process.pid}-${Date.now()}`);
  t.after(() => fs.rmSync(marker, { force: true }));
  const out = run(t, "bash deploy/deploy.sh && gh pr create", { prs: pr, ghMarker: marker });
  const reason = out.hookSpecificOutput.permissionDecisionReason;
  assert.match(reason, /本番デプロイ/);
  assert.match(reason, /先行 PR の確認は省きました/);
  assert.equal(fs.existsSync(marker), false, "gh が呼ばれた");
  const plain = run(t, "systemctl restart x", { ghMarker: marker });
  assert.doesNotMatch(plain.hookSpecificOutput.permissionDecisionReason, /省きました/);
});

test("入口: cd の先が登録外なら、そこでは何も流さずに、確認を省いたと知らせる", (t) => {
  const out = run(t, "cd /tmp && gh pr create --title 'x（#9）'", { prs: pr });
  assertInformed(out);
  assert.match(out.systemMessage, /worktree ではありません/);
});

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
  assertInformed(JSON.parse(r.stdout));
  assert.ok(elapsed < 16_000, `終わるまでに ${elapsed} ms かかった（フックの時間切れを超えうる）`);
});

/** 本物の git で作った作業ツリーの cwd と、偽の gh（先行 PR は無い）で入口を起動する（#578 の判定の配線）。 */
function runInRepo(t, input, { files = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hook-repo-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sh = (...a) => spawnSync("git", a, { cwd: dir, encoding: "utf8" });
  sh("init", "-q");
  sh("config", "user.email", "t@example.com");
  sh("config", "user.name", "t");
  for (const [name, body] of Object.entries({ "a.ts": "1", ...files })) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), body);
  }
  sh("add", ".");
  sh("commit", "-qm", "init");
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "hook-bin-"));
  t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
  fs.writeFileSync(path.join(bin, "gh"), `#!${process.execPath}\nprocess.stdout.write("[]");\n`, { mode: 0o755 });
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_name: "Bash", cwd: dir, ...input }),
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
  });
  assert.equal(r.status, 0, r.stderr);
  return { dir, out: r.stdout.trim() === "" ? null : JSON.parse(r.stdout), reason: r.stdout.trim() === "" ? "" : JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason };
}

test("入口: main への push は、サブエージェントでもまとめ役でも ask。main 以外への push は、どちらも通す（#578・2026-12-20 の #804 で一覧を絞った）", (t) => {
  for (const extra of [{ agent_id: "a1", agent_type: "general-purpose" }, {}]) {
    const main = runInRepo(t, { ...extra, tool_input: { command: "git push origin main" } });
    assert.equal(main.out?.hookSpecificOutput.permissionDecision, "ask");
    assert.match(main.reason, /main へのマージ/);
    assert.equal(runInRepo(t, { ...extra, tool_input: { command: "git push origin HEAD" } }).out, null);
  }
});

test("入口（PR #817 のレビュー）: push していないコミットを落とす・他人の枝の履歴を書き換える操作は、サブエージェントでもまとめ役でも ask。通常の push は通す", (t) => {
  for (const extra of [{ agent_id: "a1", agent_type: "general-purpose" }, {}]) {
    for (const command of ["git push --force-with-lease origin feature/x", "git push origin --delete feature/x", "git reset --hard origin/main", "gh api -X DELETE repos/o/r/git/refs/heads/x"]) {
      const r = runInRepo(t, { ...extra, tool_input: { command } });
      assert.equal(r.out?.hookSpecificOutput.permissionDecision, "ask", command);
      assert.match(r.reason, /履歴を失わせうる/, command);
    }
    assert.equal(runInRepo(t, { ...extra, tool_input: { command: "git push -u origin feature/x" } }).out, null);
  }
});

test("入口: 未コミットの変更を消す git は、変更があるときだけ ask（#578）", (t) => {
  assert.equal(runInRepo(t, { tool_input: { command: "git checkout -- a.ts" } }).out, null);
  assert.equal(runInRepo(t, { tool_input: { command: "git stash" } }).out, null);
  // 変更を作ってから同じコマンドを流す
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hook-dirty-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sh = (...a) => spawnSync("git", a, { cwd: dir, encoding: "utf8" });
  sh("init", "-q");
  sh("config", "user.email", "t@example.com");
  sh("config", "user.name", "t");
  fs.writeFileSync(path.join(dir, "a.ts"), "1");
  sh("add", ".");
  sh("commit", "-qm", "init");
  fs.writeFileSync(path.join(dir, "a.ts"), "2");
  for (const command of ["git checkout -- a.ts", "git restore a.ts", "git stash"]) {
    const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ tool_name: "Bash", cwd: dir, tool_input: { command } }), encoding: "utf8" });
    assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, "ask", command);
  }
  const staged = spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ tool_name: "Bash", cwd: dir, tool_input: { command: "git restore --staged a.ts" } }), encoding: "utf8" });
  assert.equal(staged.stdout.trim(), "");
});

test("入口: git -C <パス> の未コミットの変更は、cwd でなく -C の先で見る（#612）", (t) => {
  // cwd は変更の無い作業ツリー、-C の先は変更のある作業ツリー
  const dirty = fs.mkdtempSync(path.join(os.tmpdir(), "hook-c-dirty-"));
  t.after(() => fs.rmSync(dirty, { recursive: true, force: true }));
  const sh = (...a) => spawnSync("git", a, { cwd: dirty, encoding: "utf8" });
  sh("init", "-q");
  sh("config", "user.email", "t@example.com");
  sh("config", "user.name", "t");
  fs.writeFileSync(path.join(dirty, "a.ts"), "1");
  sh("add", ".");
  sh("commit", "-qm", "init");
  fs.writeFileSync(path.join(dirty, "a.ts"), "2");
  const toDirty = runInRepo(t, { tool_input: { command: `git -C ${dirty} checkout -- a.ts` } });
  assert.equal(toDirty.out?.hookSpecificOutput.permissionDecision, "ask");
  assert.match(toDirty.reason, /未コミットの変更があります/);
  assert.equal(runInRepo(t, { tool_input: { command: `git -C ${dirty} checkout -q --detach HEAD` } }).out, null);
  // 敵対的レビュー 1: -C の先をグロブで書くと、文字どおりには実在しない。a.ts を枝と取り違えて通さず、聞く（実際の git は展開した先の変更を消す）
  const globbed = runInRepo(t, { tool_input: { command: `git -C ${dirty.slice(0, -2)}* checkout a.ts` } });
  assert.equal(globbed.out?.hookSpecificOutput.permissionDecision, "deny");
  // 逆向き: cwd に変更があっても、-C の先がきれいなら通す
  const clean = runInRepo(t, { tool_input: { command: "git stash" } });
  assert.equal(clean.out, null);
  const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ tool_name: "Bash", cwd: dirty, tool_input: { command: `git -C ${clean.dir} stash` } }), encoding: "utf8" });
  assert.equal(r.stdout.trim(), "", r.stdout);
});

// 2026-12-16 の追記: 当たらない --filter・閉鎖キーワードは ask から止めずに知らせる形へ変えた（前はどちらも permissionDecision が "ask"）
test("入口: どのパッケージにも当たらない pnpm --filter は止めずに知らせ、当たれば何も出さない（#578・2026-12-16 の追記）", (t) => {
  const files = { "pnpm-workspace.yaml": 'packages:\n  - "apps/*"\n', "apps/sync/package.json": '{"name":"@s/sync"}' };
  const miss = runInRepo(t, { tool_input: { command: "pnpm --filter @s/tasuki-sync test" } }, { files }).out;
  assert.equal("permissionDecision" in miss.hookSpecificOutput, false);
  assert.match(miss.systemMessage, /--filter/);
  assert.equal(runInRepo(t, { tool_input: { command: "pnpm --filter @s/sync test" } }, { files }).out, null);
});

test("入口: gh pr create の本文・コミットの閉鎖キーワードは止めずに知らせる。単独の閉鎖は何も出さない（#578・2026-12-16 の追記）", (t) => {
  const bad = run(t, 'gh pr create --title "x（#9）" --body "説明に Fixes #5 と書いた"');
  assert.equal("permissionDecision" in bad.hookSpecificOutput, false);
  assert.match(bad.systemMessage, /閉鎖キーワード/);
  assert.equal(run(t, 'gh pr create --title "x（#9）" --body "Closes #5"'), null);
});

test("入口 I1: 未コミットの判定（deny）が出ても、gh pr create の先行 PR の知らせと閉鎖キーワードの知らせを捨てず、理由を全部まとめる", (t) => {
  const out = run(t, 'GIT_DIR=x git stash; gh pr create --title "x（#9）" --body "説明に Fixes #9 と書く"', { prs: pr });
  assert.equal(out?.hookSpecificOutput.permissionDecision, "deny");
  const reason = out.hookSpecificOutput.permissionDecisionReason;
  assert.match(reason, /未コミットの変更/);
  assert.match(reason, /PR #501/);
  assert.match(reason, /閉鎖キーワード/);
  // 直し方が理由に入る
  assert.match(reason, /1 呼び出しに 1 つ/);
});

test("入口 PR #790 の /code-review: OS を落とす操作があっても、未コミットの変更を消す判定の理由を捨てない（近道は本番デプロイだけ）", (t) => {
  const out = run(t, "reboot; git checkout -- src/a.ts");
  assert.equal(out?.hookSpecificOutput.permissionDecision, "deny");
  const reason = out.hookSpecificOutput.permissionDecisionReason;
  assert.match(reason, /OS を落としうる/);
  assert.match(reason, /未コミットの変更/);
});

test("入口 PR #790 の /code-review: OS を落とす操作があっても、gh pr create の先行 PR と閉鎖キーワードの理由を捨てない", (t) => {
  const out = run(t, 'reboot; gh pr create --title "x（#9）" --body "Fixes #9"', { prs: pr });
  assert.equal(out?.hookSpecificOutput.permissionDecision, "ask");
  const reason = out.hookSpecificOutput.permissionDecisionReason;
  assert.match(reason, /OS を落としうる/);
  assert.match(reason, /PR #501/);
  assert.match(reason, /閉鎖キーワード/);
});

test("入口 PR #790 の /code-review: main へのマージと OS を落とす操作の理由が両方出る（サブエージェントでも同じ）", (t) => {
  for (const agentId of [undefined, "a1"]) {
    const out = run(t, "git push origin main; kill -9 -1", { agentId });
    const reason = out.hookSpecificOutput.permissionDecisionReason;
    assert.match(reason, /main へのマージ/);
    assert.match(reason, /OS を落としうる/);
  }
});

test("入口 PR #790 の /code-review: 本番デプロイと kill -9 -1 が同じ command にあれば、すぐ返す ask に両方の理由を書く（先行 PR は流さない）", (t) => {
  const marker = path.join(os.tmpdir(), `hook-gh-${process.pid}-${Date.now()}`);
  t.after(() => fs.rmSync(marker, { force: true }));
  const out = run(t, "bash deploy/deploy.sh; kill -9 -1; gh pr create --title x", { prs: pr, ghMarker: marker });
  assert.equal(out?.hookSpecificOutput.permissionDecision, "ask");
  const reason = out.hookSpecificOutput.permissionDecisionReason;
  assert.match(reason, /本番デプロイ/);
  assert.match(reason, /OS を落としうる/);
  assert.equal(fs.existsSync(marker), false, "本番デプロイに当たったら先行 PR の確認（gh）は流さない");
});

test("入口 I1: pnpm --filter の判定が当たっても先行 PR の知らせを捨てない", (t) => {
  const out = run(t, 'pnpm --filter @nope/none test; gh pr create --title "x（#9）"', { prs: pr });
  assertInformed(out);
  assert.match(out.systemMessage, /--filter/);
  assert.match(out.systemMessage, /PR #501/);
});

test("入口 コードレビュー 3: main へのマージの ask が出ても、先行 PR・閉鎖キーワードの知らせを捨てない（近道は本番デプロイだけ）", (t) => {
  const out = run(t, 'git push origin main && gh pr create --title "x（#9）" --body "説明に fixes #5 と書く"', { prs: pr, agentId: "a1" });
  const reason = out.hookSpecificOutput.permissionDecisionReason;
  assert.match(reason, /main へのマージ/);
  assert.match(reason, /PR #501/);
  assert.match(reason, /閉鎖キーワード/);
});

test("入口（2026-12-20・#804）: サブエージェントのかつての ask（読む形・変更する形・kill 系・tmux・gh の書き込み・push）は、固定の一覧に無ければ通す", (t) => {
  for (const c of [
    "git branch newbr", "git -C ../wt branch --show-current", "pnpm test && git branch --show-current", "fuser 5173/tcp", "gh pr review 583 --comment -b x", "gh api repos/o/r/pulls/3",
    "git branch -D x", "fuser -k 5173/tcp", "gh pr review 583 --approve", "tmux kill-window -t dev",
    "kill -0 3251768", "while ps -p 3251768 > /dev/null; do sleep 10; done", "git -C ../wt status --porcelain && git -C ../wt log --oneline -1",
    "while kill -0 3251768 2>/dev/null; do sleep 10; done; echo exited", "kill -TERM 3251768", "git push", "git push origin HEAD",
  ]) assert.equal(run(t, c, { agentId: "a1" }), null, c);
});

test("入口（2026-12-20・#804）: 固定の一覧は、サブエージェントでも聞く（kill 1・kill -9 -1・main への push・gh pr merge）", (t) => {
  for (const c of ["kill 1", "kill -9 -1", "git push origin main", "gh pr merge 3 --squash"]) {
    assert.equal(run(t, c, { agentId: "a1" })?.hookSpecificOutput.permissionDecision, "ask", c);
  }
});

test("入口（2026-12-20・#804）: 確かめられない形の git（つないだ・変数・展開）は聞かずに deny にして、書き直し方を返す", (t) => {
  for (const c of ["cd ../wt && git reset --hard", "for f in a b; do git checkout -- $f; done"]) {
    const out = run(t, c, { agentId: "a1" });
    assert.equal(out?.hookSpecificOutput.permissionDecision, "deny", c);
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /1 呼び出しに 1 つ/, c);
  }
});


// ---- #622: 入口の配線。開いた PR・PR の無い枝では ask、マージ済み・閉じた PR だけなら通す ----

const prOf = (state) => JSON.stringify([{ number: 501, title: "docs: 先行（#9）", body: "", state, headRefName: "x/501" }]);

test("入口（#622）: マージ済み・閉じた PR だけなら ask にせず、行（PR の番号・状態）を見せる出力を返す", (t) => {
  for (const [state, label] of [["MERGED", "マージ済み"], ["CLOSED", "閉じた"]]) {
    const out = run(t, 'gh pr create --title "x（#9）"', { prs: prOf(state) });
    assert.notEqual(out, null, state);
    assert.equal("permissionDecision" in out.hookSpecificOutput, false, state);
    assert.match(out.systemMessage, new RegExp(`PR #501（${label}）`));
    assert.match(out.hookSpecificOutput.additionalContext, new RegExp(`PR #501（${label}）`));
  }
});

// 2026-12-16 の追記: 閉鎖キーワードが知らせになったので、マージ済みの知らせと同時でも止めない（前は ask）。知らせは両方とも残す
test("入口（#622・2026-12-16 の追記）: マージ済みの知らせと閉鎖キーワードの知らせが同時なら、止めずに両方を知らせる", (t) => {
  const out = run(t, 'gh pr create --title "x（#9）" --body "説明に Fixes #9 と書く"', { prs: prOf("MERGED") });
  assert.equal("permissionDecision" in out.hookSpecificOutput, false);
  assert.match(out.systemMessage, /閉鎖キーワード/);
  assert.match(out.systemMessage, /PR #501（マージ済み）/);
  assert.match(out.hookSpecificOutput.additionalContext, /閉鎖キーワード/);
});

test("入口（2026-12-20・#804）: 開いた先行 PR の知らせと閉鎖キーワードの知らせは、止めずに両方を知らせる", (t) => {
  const out = run(t, 'gh pr create --title "x（#9）" --body "説明に Fixes #9 と書く"', { prs: pr });
  assertInformed(out);
  assert.match(out.systemMessage, /PR #501/);
  assert.match(out.systemMessage, /閉鎖キーワード/);
});

test("入口（#622・#804）: 知らせと同時でも、止める判定（未コミットを消す git の deny・main へのマージ・本番デプロイ）は止めたまま残り、理由に「止めずに」を混ぜない", (t) => {
  const filterOnly = run(t, 'pnpm --filter @nope/none test && gh pr create --title "x（#9）"', { prs: prOf("MERGED") });
  assert.equal("permissionDecision" in filterOnly.hookSpecificOutput, false);
  assert.match(filterOnly.systemMessage, /--filter/);
  assert.match(filterOnly.systemMessage, /PR #501（マージ済み）/);
  const cases = [
    ['git checkout -- a.txt && gh pr create --title "x（#9）"', {}, "deny", /未コミット|変更/],
    ['gh pr merge 3 && gh pr create --title "x（#9）"', { agentId: "a1" }, "ask", /main へのマージ/],
    ['gh pr merge 3 && gh pr create --title "x（#9）"', {}, "ask", /main へのマージ/],
  ];
  for (const [command, opts, decision, expected] of cases) {
    const out = run(t, command, { prs: prOf("MERGED"), ...opts });
    assert.equal(out?.hookSpecificOutput.permissionDecision, decision, command);
    const reason = out.hookSpecificOutput.permissionDecisionReason;
    assert.match(reason, expected, command);
    assert.match(reason, /PR #501（マージ済み）/, command);
    assert.doesNotMatch(reason, /止めずに/, command);
  }
  const deploy = run(t, 'bash deploy/deploy.sh && gh pr create --title "x（#9）"', { prs: prOf("MERGED") });
  assert.equal(deploy?.hookSpecificOutput.permissionDecision, "ask");
  assert.doesNotMatch(deploy.hookSpecificOutput.permissionDecisionReason, /止めずに/);
});

test("入口（#622・#804）: 開いた PR とマージ済みが混ざれば、止めずに開いた PR を知らせる", (t) => {
  const mixed = JSON.stringify([
    { number: 501, title: "済（#9）", body: "", state: "MERGED", headRefName: "x/501" },
    { number: 502, title: "開（#9）", body: "", state: "OPEN", headRefName: "x/502" },
  ]);
  const out = run(t, 'gh pr create --title "x（#9）"', { prs: mixed });
  assertInformed(out);
  assert.match(out.systemMessage, /PR #502/);
});

/** 書き方の判定（#835）の deny の理由に出る文。既存の決定の理由に混ざっていないことを見る。 */
const STYLE_DENY = /インタプリタにコードとして流す形/;

test("入口（#835）: 標準入力の本文をインタプリタにコードとして流す形は deny で、書き直し方を返す（配線）", (t) => {
  for (const command of ["python3 - <<'EOF'\nprint(1)\nEOF", "node <<'EOF'\nconsole.log(1)\nEOF", "bash <<<'echo hi'"]) {
    const out = run(t, command);
    assert.equal(out?.hookSpecificOutput.permissionDecision, "deny", command);
    assert.match(out.hookSpecificOutput.permissionDecisionReason, STYLE_DENY, command);
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /python3 -I <パス>/, command);
  }
});

test("入口（#835）: heredoc でファイルを書く・for・python3 -c・node -e は止めずに知らせ、モデルに届く additionalContext に書く（配線）", (t) => {
  for (const command of ["cat > /tmp/x.txt <<'EOF'\nx\nEOF", "for f in a b; do git apply --check $f; done", "python3 -c 'print(1)'", "node -e 'console.log(1)'"]) {
    const out = run(t, command);
    assertInformed(out);
    assert.match(out.hookSpecificOutput.additionalContext, /AGENTS\.md「コマンドの書き方」/, command);
  }
});

test("入口（#835）: $(cat <<'EOF' …) を引数にする形と while ps -p の待ちは、知らせもしない", (t) => {
  for (const command of [
    "git commit -m \"$(cat <<'EOF'\nfeat: x\nEOF\n)\"",
    "gh pr create --title t --body \"$(cat <<'EOF'\n本文\nEOF\n)\"",
    "while ps -p 1234 > /dev/null; do sleep 10; done",
    "node /home/x/scripts/a.mjs",
  ]) {
    assert.equal(run(t, command), null, command);
  }
});

test("入口（#835）: 既存の判定（本番デプロイ・OS を落とす操作・main へのマージ・履歴・未コミットの変更）は今の形のまま優先し、deny や知らせに化けない", (t) => {
  const cases = [
    ["bash <<'EOF'\n./deploy/deploy.sh\nEOF", "ask", /本番デプロイ/],
    ["bash <<'EOF'\nreboot\nEOF", "ask", /OS を落としうる/],
    ["for b in x; do git push origin HEAD:main; done", "ask", /main へのマージ/],
    ["gh pr merge 3\npython3 - <<'EOF'\nprint(1)\nEOF", "ask", /main へのマージ/],
    ["git push -f origin x\nnode <<'EOF'\nconsole.log(1)\nEOF", "ask", /push していないコミット/],
    ["git checkout -- a.txt && python3 -c 'print(1)'", "deny", /未コミット|変更/],
  ];
  for (const [command, decision, expected] of cases) {
    const out = run(t, command);
    assert.equal(out?.hookSpecificOutput.permissionDecision, decision, command);
    const reason = out.hookSpecificOutput.permissionDecisionReason;
    assert.match(reason, expected, command);
    assert.doesNotMatch(reason, STYLE_DENY, command);
    assert.doesNotMatch(reason, /コマンドの書き方」の決まりから外れる/, command);
    assert.equal("additionalContext" in out.hookSpecificOutput, false, command);
  }
});

test("入口（#835）: 知らせ同士（pnpm --filter と書き方）は 1 つの知らせにまとめる", (t) => {
  const out = run(t, "for p in a; do pnpm --filter @nope/x test; done");
  assertInformed(out);
  assert.match(out.systemMessage, /--filter/);
  assert.match(out.systemMessage, /for のループ/);
});
