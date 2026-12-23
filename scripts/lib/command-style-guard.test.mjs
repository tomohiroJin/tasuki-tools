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

test("ヒアストリング（<<<）の本文は次の 1 語だけで、後ろのコマンドも読む", () => {
  assert.deepEqual(kinds("bash <<<'echo hi'\nfor f in a b; do echo $f; done"), ["stdin-script", "for-loop"]);
  assert.deepEqual(kinds("node /x/a.mjs <<< 'data' && node -e 'console.log(1)'"), ["inline-code"]);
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

/** deny（stdin-script か読めない heredoc）になるか。 */
const denied = (command) => decideCommandStyleOutput(raw(command))?.hookSpecificOutput.permissionDecision === "deny";

test("セキュリティレビュー 1: 包む語（timeout・nice・if・sudo -u・stdbuf・time・!）の後ろのインタプリタも deny", () => {
  for (const command of [
    "timeout 60 python3 - <<'EOF'\nx\nEOF",
    "nice bash <<'EOF'\nx\nEOF",
    "nice -n 5 bash <<'EOF'\nx\nEOF",
    "if python3 - <<'EOF'\nx\nEOF\nthen echo ok; fi",
    "sudo -u root python3 <<'EOF'\nx\nEOF",
    "stdbuf -o0 python3 - <<'EOF'\nx\nEOF",
    "time python3 - <<'EOF'\nx\nEOF",
    "! node <<'EOF'\nx\nEOF",
    "nohup node <<'EOF'\nx\nEOF",
  ]) {
    assert.ok(denied(command), command);
  }
});

test("セキュリティレビュー 2: 引用符・注釈の中の << で終端を探さない。終端の行が無くても、演算子の行は読む", () => {
  for (const command of [
    "echo '<<X'\npython3 - <<'EOF'\nx\nEOF",
    "# <<X\npython3 - <<'EOF'\nx\nEOF",
    "echo \"a <<X\" && python3 - <<'EOF'\nx\nEOF",
    "echo a # <<X\nnode <<'EOF'\nx\nEOF",
    "python3 - <<'EOF'\nprint(1)",
  ]) {
    assert.ok(denied(command), command);
  }
});

test("読めない heredoc（終端の行が無い・終端の語に展開がある・語が無い）は deny にしない（fail open。docs/adr/0037 の 2026-12-24 の追記）", () => {
  for (const command of ["cat <<'EOF'\nx", "cat > /tmp/a <<'EOF'\nx\nEOF\nEXTRA <<'Y'\nz", "cat <<$T\nx\n$T", "cat <<"]) {
    assert.equal(denied(command), false, command);
  }
});

test("セキュリティレビュー 3: fd の番号つきの heredoc・ヒアストリング（0<<・0<<<）も deny", () => {
  for (const command of ["python3 0<<'EOF'\nx\nEOF", "bash 0<<<'echo hi'", "node 0<< EOF\nx\nEOF"]) {
    assert.ok(denied(command), command);
  }
});

test("セキュリティレビュー 4: 終端の語の文法（空白入りの引用・. を含む語・語の途中の \\ と引用）を読む", () => {
  for (const command of [
    "python3 - <<'E O F'\nx\nE O F",
    "python3 - <<EOF.py\nx\nEOF.py",
    "python3 - <<E\\OF\nx\nEOF",
    "python3 - <<\"EOF\"x\nx\nEOFx",
    "python3 - << 'EOF'\nx\nEOF",
  ]) {
    assert.ok(denied(command), command);
  }
  // 読める終端の語なら、本文の行は読まない（本文の python3 - は deny にしない）
  assert.equal(decideCommandStyleOutput(raw("git commit -m \"$(cat <<'E O F'\npython3 - <<'X'\nE O F\n)\"")), null);
  assert.equal(decideCommandStyleOutput(raw("git commit -m \"$(cat <<EOF.md\nfor a in b; do c; done\nEOF.md\n)\"")), null);
});

test("セキュリティレビュー 5: 標準入力の別名（/dev/stdin・/dev/fd/0・/proc/self/fd/0）は - と同じに deny", () => {
  for (const command of ["python3 /dev/stdin <<'EOF'\nx\nEOF", "node /dev/fd/0 <<'EOF'\nx\nEOF", "bash /proc/self/fd/0 <<'EOF'\nx\nEOF"]) {
    assert.ok(denied(command), command);
  }
});

test("知らない選択肢は値を取らないとして読み、後ろのスクリプトのファイルにデータを渡す形は deny にしない（fail open。セキュリティレビュー 6 は塞がない）", () => {
  for (const command of ["node --some-new-flag /x/a.mjs <<'EOF'\ndata\nEOF", "python3 -Z /x/a.py <<'EOF'\ndata\nEOF"]) {
    assert.equal(denied(command), false, command);
  }
});

test("セキュリティレビューの直しの後も、通すと決めた形は通す（引数の $(cat <<'EOF' …)・引用符の中の <<・算術の <<・既知の選択肢とスクリプトのファイル）", () => {
  for (const command of [
    "git commit -m \"$(cat <<'EOF'\nfeat: x 'q' \"dq\" <<X\n\n- y\nEOF\n)\"",
    "gh pr create --title t --body \"$(cat <<'EOF'\n## 概要\n# 見出し <<Y\nEOF\n)\"",
    "git add a && git commit -m \"$(cat <<'EOF'\nx\nEOF\n)\"",
    "echo \"1 << 2\"",
    "grep -n '<<EOF' docs/a.md",
    "echo a # 注釈の中の <<X は演算子でない",
    "echo $'a\\'<<X'",
    "echo $((1<<2))",
    "node --no-warnings /x/a.mjs <<'EOF'\ndata\nEOF",
    "node --input-type=module /x/a.mjs",
    "python3 -I -u /x/a.py <<'EOF'\ndata\nEOF",
    "bash -e /x/a.sh <<< 'data'",
  ]) {
    assert.equal(decideCommandStyleOutput(raw(command)), null, command);
  }
});

test("シェルの道具でない・読めない入力は null（読めない入力は本番デプロイの判定が ask に倒す）", () => {
  assert.equal(decideCommandStyleOutput(raw("python3 - <<'EOF'\nx\nEOF", "Write")), null);
  assert.equal(decideCommandStyleOutput("{not json"), null);
  assert.equal(decideCommandStyleOutput(JSON.stringify({ tool_name: "Bash", tool_input: {} })), null);
});
