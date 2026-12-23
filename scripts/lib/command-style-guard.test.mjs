import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyCommandStyle, decideCommandStyleOutput } from "./command-style-guard.mjs";

/**
 * 書き方の判定（#835・docs/adr/0037 の 2026-12-24 の追記）の自己テスト。
 * deny（標準入力からスクリプトをインタプリタに渡す）・知らせる（heredoc でファイルを書く・for・`python3 -c`・`node -e`）・
 * 通す（`$(cat <<'EOF' …)` を引数にする・`while ps -p`・ファイルに置いたスクリプト）の境を守る。
 */

const raw = (command, tool_name = "Bash") => JSON.stringify({ tool_name, tool_input: { command } });
const kinds = (command) => classifyCommandStyle(command).map((h) => h.kind);

test("deny: heredoc の本文をインタプリタにコードとして流す形（python3 -・python3・node・node -・bash・sh ほか）", () => {
  for (const command of [
    "python3 - <<'EOF'\nprint(1)\nEOF",
    "python3 <<'EOF'\nprint(1)\nEOF",
    "python <<EOF\nprint(1)\nEOF",
    "python3.12 - <<\"PY\"\nprint(1)\nPY",
    "node <<'EOF'\nconsole.log(1)\nEOF",
    "node - <<'EOF'\nconsole.log(1)\nEOF",
    "bash <<'EOF'\necho hi\nEOF",
    "sh <<-EOF\n\techo hi\n\tEOF",
    "bash -s <<'EOF'\necho hi\nEOF",
    "zsh <<'EOF'\necho hi\nEOF",
    "perl <<'EOF'\nprint 1;\nEOF",
    "ruby <<'EOF'\nputs 1\nEOF",
    "bun <<'EOF'\nconsole.log(1)\nEOF",
    "cd /tmp && python3 - <<'EOF'\nprint(1)\nEOF",
    "PATH=/x:$PATH node <<'EOF'\nconsole.log(1)\nEOF",
    "env FOO=1 python3 - <<'EOF'\nprint(1)\nEOF",
    "python3 -I - <<'EOF'\nprint(1)\nEOF",
    "node --input-type=module <<'EOF'\nconsole.log(1)\nEOF",
  ]) {
    assert.deepEqual(kinds(command), ["stdin-script"], command);
  }
});

test("deny: ヒアストリング（<<<）の本文をインタプリタにコードとして流す形", () => {
  for (const command of ["python3 <<< 'print(1)'", "bash <<<\"echo hi\"", "node - <<< 'console.log(1)'", "sh <<< x"]) {
    assert.deepEqual(kinds(command), ["stdin-script"], command);
  }
});

test("deny の出力は permissionDecision: deny で、理由に書き直し方（Write・Edit・node <パス>・python3 -I <パス>）がある", () => {
  const out = decideCommandStyleOutput(raw("python3 - <<'EOF'\nprint(1)\nEOF"));
  assert.equal(out.hookSpecificOutput.permissionDecision, "deny");
  const reason = out.hookSpecificOutput.permissionDecisionReason;
  assert.match(reason, /Write/);
  assert.match(reason, /Edit/);
  assert.match(reason, /node <パス>/);
  assert.match(reason, /python3 -I <パス>/);
  assert.match(reason, /AGENTS\.md/);
});

test("知らせる: heredoc でファイルを書く形（cat > / >> <パス> <<…・tee）", () => {
  for (const command of [
    "cat > /tmp/x.txt <<'EOF'\nhello\nEOF",
    "cat >> scripts/lib/a.test.mjs <<'EOF'\ntest('x', () => {});\nEOF",
    "cat <<'EOF' > /tmp/x.txt\nhello\nEOF",
    "cat <<EOF >> a.txt\nhello\nEOF",
    "tee /tmp/x.txt <<'EOF'\nhello\nEOF",
    "tee -a /tmp/x.txt > /dev/null <<'EOF'\nhello\nEOF",
    "mkdir -p /tmp/a && cat > /tmp/a/x <<'EOF'\nhello\nEOF",
  ]) {
    assert.deepEqual(kinds(command), ["heredoc-file"], command);
  }
});

test("知らせる: for … in …; do のループ", () => {
  for (const command of [
    "for f in a.patch b.patch; do git apply --check $f; done",
    "for f in *.patch\ndo\n  echo $f\ndone",
    "echo start && for i in 1 2; do echo $i; done",
  ]) {
    assert.deepEqual(kinds(command), ["for-loop"], command);
  }
});

test("知らせる: python3 -c・node -e（--eval・-p・--print・束ねた -Ic も）", () => {
  for (const command of [
    "python3 -c 'print(1)'",
    "python -Ic 'print(1)'",
    "python3 -I -c 'print(1)'",
    "node -e 'console.log(1)'",
    "node --eval 'console.log(1)'",
    "node --eval='console.log(1)'",
    "node -p '1+1'",
    "node --print '1+1'",
    "PATH=/x:$PATH node -e 'console.log(1)'",
  ]) {
    assert.deepEqual(kinds(command), ["inline-code"], command);
  }
});

test("知らせるの出力は permissionDecision を持たず、additionalContext（モデルに届く）と systemMessage に決まりと書き直し方を書く", () => {
  for (const command of ["cat > /tmp/x <<'EOF'\nx\nEOF", "for f in a b; do echo $f; done", "node -e 'console.log(1)'"]) {
    const out = decideCommandStyleOutput(raw(command));
    assert.notEqual(out, null, command);
    assert.equal("permissionDecision" in out.hookSpecificOutput, false, command);
    const text = out.hookSpecificOutput.additionalContext;
    assert.ok(text.length > 0, command);
    assert.equal(out.systemMessage, text, command);
    assert.match(text, /AGENTS\.md「コマンドの書き方」/, command);
    assert.match(text, /止めずに知らせ/, command);
    assert.doesNotMatch(out.infoLines, /止めずに知らせ/, command);
  }
  assert.match(decideCommandStyleOutput(raw("cat > /tmp/x <<'EOF'\nx\nEOF")).systemMessage, /Write・Edit/);
  assert.match(decideCommandStyleOutput(raw("for f in a b; do echo $f; done")).systemMessage, /1 つずつ/);
  assert.match(decideCommandStyleOutput(raw("node -e 'console.log(1)'")).systemMessage, /node <パス>/);
});

test("通す: $(cat <<'EOF' … EOF) を引数にする形（git commit -m・gh pr create --body）", () => {
  for (const command of [
    "git commit -m \"$(cat <<'EOF'\nfeat: x\n\n- y\nEOF\n)\"",
    "gh pr create --title t --body \"$(cat <<'EOF'\n## 概要\nfor x in y; do z; done\nEOF\n)\"",
    "git add a && git commit -m \"$(cat <<'EOF'\nx\nEOF\n)\"",
  ]) {
    assert.deepEqual(kinds(command), [], command);
    assert.equal(decideCommandStyleOutput(raw(command)), null, command);
  }
});

test("通す: while ps -p <PID> の待ち・ファイルに置いたスクリプト・データを標準入力で渡す形", () => {
  for (const command of [
    "while ps -p 1234 > /dev/null; do sleep 10; done",
    "node /home/x/scripts/a.mjs",
    "python3 -I /home/x/a.py",
    "node scripts/a.mjs <<'EOF'\ndata\nEOF",
    "python3 -m json.tool <<'EOF'\n{}\nEOF",
    "bash scripts/x.sh <<< 'data'",
    "gh pr create --body-file - <<'EOF'\nbody\nEOF",
    "echo 'python3 - <<EOF' && grep -n 'for f in' a.md",
    "git log --oneline -3",
    "echo for each",
  ]) {
    assert.deepEqual(kinds(command), [], command);
    assert.equal(decideCommandStyleOutput(raw(command)), null, command);
  }
});

test("deny と知らせるが同じコマンドにあれば deny を返し、知らせの行を理由に足す", () => {
  const out = decideCommandStyleOutput(raw("for f in a b; do echo $f; done\npython3 - <<'EOF'\nprint(1)\nEOF"));
  assert.equal(out.hookSpecificOutput.permissionDecision, "deny");
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /for/);
});

test("シェルの道具でない・読めない入力は null（読めない入力は本番デプロイの判定が ask に倒す）", () => {
  assert.equal(decideCommandStyleOutput(raw("python3 - <<'EOF'\nx\nEOF", "Write")), null);
  assert.equal(decideCommandStyleOutput("{not json"), null);
  assert.equal(decideCommandStyleOutput(JSON.stringify({ tool_name: "Bash", tool_input: {} })), null);
});
