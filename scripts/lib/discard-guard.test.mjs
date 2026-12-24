/**
 * 脅威の範囲（docs/adr/0037）: この歯止めは**協力的なエージェントの事故を止めるもの**で、悪意への境界ではない
 * （docs/adr/0032 の限界と同じ。最後の壁は資格情報がエージェントの環境に無いこと）。誤って聞くのは許容し、協力的なエージェントが
 * 実際に書きうる形で誤って通すのを無くす。意図的な回避（sed の e・w コマンド、git の --upload-pack や -c で別のプログラムを走らせる形）は範囲外。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { decideDiscardOutput, defaultIsDirty } from "./discard-guard.mjs";

/**
 * 判定を `isDirty` の答え（yes / no / unknown）ごとに流し、`stopped`（止めたか。ask か deny）と、ask（変更がある・確かめられない）・deny（確かめられない形。直し方を返す）・通す（null）と、確かめた対象を返す。
 * exists は「実在するパス」の集合を与える。
 */
async function decide(command, { dirty = "no", existing = [], cwd = "/w", tool = "Bash", dirs = null } = {}) {
  const calls = [];
  const out = await decideDiscardOutput(JSON.stringify({ tool_name: tool, cwd, tool_input: { command } }), {
    exists: (p) => existing.includes(p),
    // -C の先のディレクトリが実在するか。既定は実在する（dirs を渡したら、その集合だけが実在する）
    dirExists: (d) => dirs === null || dirs.includes(d),
    isDirty: async (dir, target) => (calls.push({ dir, target }), dirty),
  });
  const decision = out?.hookSpecificOutput?.permissionDecision ?? null;
  return { stopped: decision === "ask" || decision === "deny", decision, reason: out?.hookSpecificOutput?.permissionDecisionReason ?? "", calls };
}

describe("確かめてよい単純な形: 変更があれば聞き、無ければ通す", () => {
  const cases = [
    ["git checkout -- a.ts", { kind: "paths", paths: ["a.ts"], scope: "worktree" }],
    ["git checkout -- a.ts b.ts", { kind: "paths", paths: ["a.ts", "b.ts"], scope: "worktree" }],
    ["git checkout HEAD -- a.ts", { kind: "paths", paths: ["a.ts"], scope: "worktree", withRev: true }],
    ["git checkout origin/main -- a.test.mjs", { kind: "paths", paths: ["a.test.mjs"], scope: "worktree", withRev: true }],
    ["git restore --source=HEAD~1 a.ts", { kind: "paths", paths: ["a.ts"], scope: "worktree", withRev: true }],
    ["git restore -sHEAD~1 a.ts", { kind: "paths", paths: ["a.ts"], scope: "worktree", withRev: true }],
    ["git restore -s HEAD~1 a.ts", { kind: "paths", paths: ["a.ts"], scope: "worktree", withRev: true }],
    ["git checkout -q -- a.ts", { kind: "paths", paths: ["a.ts"], scope: "worktree" }],
    ["git checkout .", { kind: "paths", paths: ["."], scope: "worktree" }, ["."]],
    ["git restore a.ts", { kind: "paths", paths: ["a.ts"], scope: "worktree" }],
    ["git restore -- a.ts", { kind: "paths", paths: ["a.ts"], scope: "worktree" }],
    ["git restore .", { kind: "paths", paths: ["."], scope: "worktree" }],
    // #836: --worktree/-W は既定の動き（作業ツリーを戻す）を明示するだけ。--staged と両方なら index も戻すので、ステージ済みも見る
    ["git restore --worktree a.ts", { kind: "paths", paths: ["a.ts"], scope: "worktree" }],
    ["git restore -W -- a.ts", { kind: "paths", paths: ["a.ts"], scope: "worktree" }],
    ["git restore --source origin/main --worktree -- apps/x/src", { kind: "paths", paths: ["apps/x/src"], scope: "worktree", withRev: true }],
    ["git restore --source=HEAD~1 -W a.ts", { kind: "paths", paths: ["a.ts"], scope: "worktree", withRev: true }],
    ["git restore --staged --worktree a.ts", { kind: "paths", paths: ["a.ts"], scope: "any" }],
    ["git restore -W -S -- a.ts", { kind: "paths", paths: ["a.ts"], scope: "any" }],
    ["git restore -SW a.ts", { kind: "paths", paths: ["a.ts"], scope: "any" }],
    ["git restore -WS a.ts", { kind: "paths", paths: ["a.ts"], scope: "any" }],
    ["git restore -s HEAD~1 --staged --worktree -- a.ts", { kind: "paths", paths: ["a.ts"], scope: "any", withRev: true }],
    ["git stash", { kind: "all", scope: "any" }],
    ["git stash push", { kind: "all", scope: "any" }],
    ["git stash push -m wip", { kind: "all", scope: "any" }],
    ["git stash -m list", { kind: "all", scope: "any" }],
    ["git stash save wip", { kind: "all", scope: "any" }],
    ["git stash -u", { kind: "all", scope: "any", untracked: true }],
    ["git stash push --include-untracked", { kind: "all", scope: "any", untracked: true }],
    ["git reset --hard", { kind: "all", scope: "any" }],
    ["git reset --hard origin/main", { kind: "all", scope: "any" }],
    // 2026-12-16 の追記: -q と、push の pathspec（そのパスの変更を見る）
    ["git stash -q", { kind: "all", scope: "any" }],
    ["git stash push -q -- a.ts", { kind: "paths", paths: ["a.ts"], scope: "any" }],
    ["git stash push -u -- a.ts b.ts", { kind: "paths", paths: ["a.ts", "b.ts"], scope: "any", untracked: true }],
  ];
  for (const [command, target, existing = []] of cases) {
    test(command, async () => {
      const yes = await decide(command, { dirty: "yes", existing });
      assert.equal(yes.stopped, true);
      assert.deepEqual(yes.calls, [{ dir: "/w", target }]);
      assert.equal((await decide(command, { dirty: "no", existing })).stopped, false);
      // 確かめ自体が失敗したら聞く
      const unknown = await decide(command, { dirty: "unknown", existing });
      assert.equal(unknown.stopped, true);
      assert.match(unknown.reason, /確かめられませんでした/);
    });
  }
});

describe("確かめなくてよい形（消さない・git 自身が上書きを拒む・許可リストの読むだけ）は、何も確かめずに通す", () => {
  for (const command of [
    "git checkout main", "git checkout -b feat/x", "git checkout -B feat/x origin/main", "git checkout -",
    "git restore --staged a.ts", "git restore -S -- a.ts", "git restore --staged .",
    "git stash list", "git stash show -p", "git stash pop", "git stash apply",
    "git reset", "git reset HEAD a.ts", "git reset --soft HEAD~1", "git reset --mixed", "git reset -q HEAD~1",
    "git clean -n", "git clean --dry-run -d", "git switch main", "git switch -c feat/x", "git switch -c feat/x origin/main",
    "git status", "git diff -- a.ts", "git log --oneline -- a.ts", "git add . && git commit -m 'restore the stash'",
    "grep 'git stash' docs/a.md", "rg -n 'git checkout --' docs", "echo git restore a.ts", "cat checkout.txt",
    "git commit -m \"$(cat <<'EOF'\nfix: restore the reset handling\nEOF\n)\"", "git add -A && git commit -m \"$(cat <<'EOF'\nfix: git stash と git reset --hard の説明\nEOF\n)\"",
    "gh pr create --title 'x' --body 'git stash と git reset --hard の説明'", "git log --grep='git clean' | head",
    "git branch -a", "git push origin fix/reset-handling", "git rebase origin/main -x 'echo restore'", "\\git status", "git worktree add ../wt -b fix/reset-x", "pnpm test", "ls",
    // #612: HEAD を切り離す・-q つきの枝の切り替えも、git 自身が上書きを拒む（-f・-m・--discard-changes が無い）
    "git checkout --detach", "git checkout --detach abc1234", "git checkout -q --detach origin/main", "git checkout --quiet --detach refactor/591-x",
    "git switch -q main", "git switch --quiet main", "git switch --detach abc1234", "git switch -d abc1234", "git switch -q --detach origin/main", "git switch -q -c feat/x origin/main",
    // 2026-12-16 の追記: 引数の無い checkout・-q つきの pop/apply・-C つきの読む形
    "git checkout", "git stash pop -q", "git stash apply --quiet", "git -C ../wt log --grep=stash", "git -C ../wt commit -q -m 'restore the reset'",
    "git -C ../wt status --porcelain && git -C ../wt log --oneline -1",
    // #836 のレビュー: 選択肢が -h・--help の 1 つだけなら使い方を出すだけで、何も消さない
    "git restore -h", "git restore --help", "git checkout -h", "git checkout --help", "git reset -h", "git reset --help",
    "git clean -h", "git clean --help", "git stash -h", "git stash --help", "git switch -h", "git switch --help",
    "git rm -h", "git read-tree -h", "git -C ../wt restore -h", "git status && git restore -h",
  ]) {
    test(command.split("\n")[0], async () => {
      const r = await decide(command, { dirty: "yes" });
      assert.equal(r.stopped, false, r.reason);
      assert.deepEqual(r.calls, []);
    });
  }
});

describe("単純でない形・消す操作そのものは、変更の有無にかかわらず止める（deny か ask。誤って止めるのは許容し、誤って通さない）", () => {
  const forms = [
    // 3 回の敵対的レビューで出たすり抜けの形
    "git checkout main a.ts", "git checkout a.ts b.ts", "git checkout --force main", "git checkout -f -- a.ts", "git checkout -b x -- a.ts",
    "git restore --pathspec-from-file=list.txt", "git restore --pathspec-from-file list.txt", "git restore -p a.ts", "git restore --patch a.ts",
    // 長い選択肢の省略形（--work）・値を取る -s を束ねた形は読み切れない（#836 で --worktree/-W・-SW/-WS は確かめる側へ移した）
    "git restore --stag --work a.ts", "git restore --work a.ts", "git restore -Ws HEAD a.ts", "git restore -SWp a.ts",
    // #836 のレビュー: -h・--help がほかの語と並ぶ形は、使い方を出すだけとは限らないので今までどおり止める
    "git restore -h a.ts", "git restore a.ts --help", "git checkout -h -- a.ts", "git clean -h -f", "git stash drop -h", "git switch -h -f main",
    "git stash drop", "git stash clear", "git stash branch x", "git stash --include-untr", "git stash push --", "git stash push -- ^a.ts",
    "git reset --har", "git reset --h", "git reset --merge", "git reset --keep", "git reset --hard HEAD~1 extra", "git clean -fd", "git clean -n -f", "git switch -f main", "git switch --discard-changes main", "git switch -C x",
    "cd ../other && git checkout -- a.ts", "pushd ../other; git restore a.ts", "cd /x; git stash", "git checkout -- a.ts; git stash", "git stash && git stash pop", "git checkout -- a.ts | cat",
    "GIT_DIR=/x/.git git checkout -- a.ts", "GIT_WORK_TREE=/x git restore a.ts", "GIT_INDEX_FILE=/tmp/i git stash", "GIT_CONFIG_GLOBAL=/x git stash", "GIT_CEILING_DIRECTORIES=/ git stash",
    "export GIT_DIR=/x/.git; git stash", "env GIT_DIR=/x git stash", "env -S 'git stash'", "sudo git stash", "command git stash", "time git stash", "/usr/bin/git stash",
    "git -c core.worktree=/x checkout -- a.ts", "git -c core.bare=true stash", "git --config-env core.worktree=W stash", "git -c include.path=/x stash",
    "git --git-dir=/x/.git stash", "git --work-tree=/x checkout -- a.ts", "git --no-pager stash",
    "sh -c 'cd x && git stash'", "bash -c \"git checkout -- a.ts\"", "eval 'git stash'", "ssh host git stash", "echo ok && sh -c 'git restore a.ts'",
    "find . -exec git checkout -- {} ;", "xargs git checkout --", "echo $(git stash)", "echo `git restore a.ts`", "git stash $(echo)", "git checkout -- $F",
    "watch git stash", "nohup git stash", "timeout 5 git stash", "sh <<EOF\ngit stash\nEOF",
    "git checkout -- a.ts\ngit stash",
    // ヒアドキュメントの終端の後ろに続く・閉じていない・gh api の書き込み
    "cat <<EOF > f\nbody\nEOF\ngit stash", "cat <<EOF\nunterminated\ngit stash", "echo \"a << b\"\ngit restore a.ts", "gh api -X PUT repos/o/r/pulls/3/merge && git stash",
    "git config x.y z && git stash",
    // 2026-12-16 の追記: 連鎖は、確かめが要る形・消す形が 1 つでもあれば止める（消さない形どうしの連鎖は、下の「字句で候補を決める」で通す）
    "cd ../wt && git rm -q -f a.ts", "cd ../wt && git mv -f a.ts b.ts", "mv a b && git stash -q -- a.ts && git stash pop",
    "for f in a b; do git checkout -- $f; done", "S=stash; git $S", "git -C ../wt status && git -C ../wt checkout --theirs -- a.ts",
    "cd ../wt && git checkout a.ts",
    // 5 回目: 引用符・コメントの中の << で続く行を隠す形
    "echo \"<<EOF\"\ngit stash\nEOF", "# <<EOF\ngit checkout -- .\nEOF", "echo '$(cat <<EOF'\ngit stash\nEOF", "# $(cat <<EOF\ngit stash\nEOF",
  ];
  for (const command of forms) {
    test(command.replaceAll("\n", "\\n"), async () => {
      const r = await decide(command, { dirty: "no" });
      assert.equal(r.stopped, true, "聞かずに通った");
    });
  }
  test("コードレビュー 1: シェルが展開する語（{a,b}・~）を含む pathspec は、展開前の文字のままでは確かめられないので聞く", async () => {
    for (const c of ["git checkout -- {a,b}.ts", "git restore {a,b}.ts", "git restore ~/x.ts", "git checkout HEAD -- {a..c}.ts", "git stash push -- {a,b}"]) {
      assert.equal((await decide(c, { dirty: "no" })).stopped, true, c);
    }
    // 展開されない形（HEAD~1・stash@{0}・* の glob は git 側の pathspec）は今までどおり確かめる
    assert.equal((await decide("git reset --hard HEAD~1", { dirty: "no" })).stopped, false);
    assert.equal((await decide("git checkout -- 'src/*.ts'", { dirty: "yes" })).calls.length, 1);
  });

  test("コードレビュー 5: 未コミットの変更を消しうるほかの git（rm -f・mv -f・checkout-index -f・read-tree --reset・submodule --force・worktree remove -f）は聞く。-f の無い形は通す", async () => {
    for (const c of ["git rm -f a.ts", "git rm --force a.ts", "git rm -rf dir", "git mv -f a b", "git checkout-index -f -a", "git read-tree --reset -u HEAD", "git submodule update --force", "git submodule deinit -f x", "git worktree remove -f ../x", "git worktree remove --force ../x"]) {
      assert.equal((await decide(c, { dirty: "no" })).stopped, true, c);
    }
    for (const c of ["git rm a.ts", "git rm --cached a.ts", "git mv a b", "git checkout-index a", "git worktree remove ../x", "git worktree add ../x", "git worktree list", "git submodule status", "git submodule update --init"]) {
      assert.equal((await decide(c, { dirty: "yes" })).stopped, false, c);
    }
  });

  test("敵対的レビュー（#612・main からの穴）: checkout のグロブを含む 1 語は、文字どおりに実在しなくても枝とみなさず、パスとして変更を確かめる", async () => {
    // 再レビュー: `:` で始まる魔法の pathspec（`:/a.ts`・`:(icase)A.TS`）も同じ（文字どおりには実在しないが、git はパスとして取り出す）
    // 引用符で包んだ `:(icase)A.TS` も 1 語の魔法の pathspec として変更を確かめる
    const icase = await decide("git checkout ':(icase)A.TS'", { dirty: "yes" });
    assert.equal(icase.stopped, true);
    assert.deepEqual(icase.calls, [{ dir: "/w", target: { kind: "paths", paths: [":(icase)A.TS"], scope: "worktree" } }]);
    assert.equal((await decide("git checkout ':(icase)A.TS'", { dirty: "no" })).stopped, false);
    for (const w of ["a.t*", "a.t?", "[a].ts", "src/*", ":/a.ts", ":!b.ts"]) {
      const r = await decide(`git checkout ${w}`, { dirty: "yes" });
      assert.equal(r.stopped, true, w);
      assert.deepEqual(r.calls, [{ dir: "/w", target: { kind: "paths", paths: [w], scope: "worktree" } }], w);
      assert.equal((await decide(`git checkout ${w}`, { dirty: "no" })).stopped, false, w);
    }
  });

  test("/code-review・3 回目のレビュー: ^ で始まる 1 語（zsh の extendedglob の否定）は、git status が当たらないので確かめず、変更の有無にかかわらず聞く。~ を含む rev（HEAD~1）は今までどおり", async () => {
    // 自動のセキュリティレビュー: 途中の ^（src/^b.ts）・rev の接尾辞でない ~（a.ts~zz・*.ts~b.ts）も
    // 2 回目の自動レビュー: 接尾辞の形でも、前がグロブ（*.ts~1）か実在するパス（a.ts~1。extendedglob では a.ts に展開）なら聞く
    // 3 回目の自動レビュー: 途中の ^ は前の部分が実在しなくても否定（a.t^x は a.ts に当たる）。^ はどこにあっても聞く（main^ も聞く側に倒す）
    for (const c of ["git checkout ^b.ts", "git checkout ^src", "git checkout src/^b.ts", "git checkout a.ts~zz", "git checkout '*.ts~b.ts'", "git checkout '*.ts~1'", "git checkout a.ts~1", "git checkout a.ts^", "git checkout a.t^x", "git checkout HEAD^", "git checkout main^2", "git checkout HEAD~2^"]) {
      const r = await decide(c, { dirty: "no", existing: ["a.ts"] });
      assert.equal(r.stopped, true, c);
      assert.deepEqual(r.calls, [], c);
    }
    // 4 回目のレビュー: 許可リストの字の外（zsh の # ・ 先頭の = ・ 括弧の選択 ・ |）も、確かめずに聞く
    for (const c of ["git checkout b.tss#", "git checkout 'b#.ts'", "git checkout =git", "git checkout '(b.ts|x)'", "git checkout 'b.ts|x'"]) {
      const r = await decide(c, { dirty: "no" });
      assert.equal(r.stopped, true, c);
      assert.deepEqual(r.calls, [], c);
    }
    // zsh の数の範囲 <1-9> は字句の段でリダイレクトに見える。< を含む形は単純な形にしない
    assert.equal((await decide("git checkout file<1-9>.ts", { dirty: "no" })).stopped, true);
    // 許可リストの字だけの名前・@{-1}・パスの区切りは今までどおり
    for (const c of ["git checkout HEAD~1", "git checkout main", "git checkout origin/main~3", "git checkout HEAD~", "git checkout feat/x-1.2_y", "git checkout @{-1}"]) {
      assert.equal((await decide(c, { dirty: "yes" })).stopped, false, c);
    }
  });

  test("5 回目のレビュー: -- の後ろ・restore の pathspec にある zsh だけの字（#・^・|・(・~・先頭の =）は、確かめても当たらないので聞く。メッセージの # は聞かない", async () => {
    for (const c of ["git checkout -- b.tss#", "git restore b.t#s", "git checkout HEAD -- ^a.ts", "git restore 'a.ts~b'", "git checkout -- =a.ts", "git restore 'a|b.ts'"]) {
      const r = await decide(c, { dirty: "no" });
      assert.equal(r.stopped, true, c);
      assert.deepEqual(r.calls, [], c);
    }
    for (const c of ["git stash push -m 'wip #612'", "git checkout HEAD~1 -- a.ts", "git restore --source HEAD~2 a.ts"]) {
      assert.equal((await decide(c, { dirty: "no" })).stopped, false, c);
    }
  });

  test("PR コメント 1: 理由の文は「追跡外のファイルを上書きします」と「未コミットの変更があります」で分ける", async () => {
    const yes = await decide("git checkout HEAD -- a.ts", { dirty: "yes" });
    assert.match(yes.reason, /未コミットの変更があります/);
    const un = await decide("git checkout HEAD -- a.ts", { dirty: "untracked" });
    assert.equal(un.stopped, true);
    assert.match(un.reason, /追跡外のファイルを上書きします/);
    assert.doesNotMatch(un.reason, /未コミットの変更があります/);
  });

  test("再レビュー: mkdir -p <パス> && cat > <パス> << 'EOF' の本文に操作の名前があっても通る（mkdir は作るだけ）。mkdir の後ろの別のコマンドは別に判定する", async () => {
    const body = "mkdir -p /tmp/x && cat > /tmp/x/f << 'EOF'\ngit checkout -- file で戻す\nEOF";
    assert.equal((await decide(body, { dirty: "yes" })).stopped, false);
    assert.equal((await decide("mkdir -p x && git checkout -- .", { dirty: "yes" })).stopped, true);
    assert.equal((await decide("mkdir -p x && git stash", { dirty: "no" })).stopped, true); // 単純でない形は聞く
    assert.equal((await decide(`${body}\ngit checkout -- a.ts`, { dirty: "yes" })).stopped, true);
  });

  test("自動レビュー: 引用符の外の $'・$\" は前の文字を問わず読めない引用として、単純でない形に倒す。引用符の中の錨（grep の行末の $）は聞かない。データの heredoc の本文の $'…' は聞かない", async () => {
    for (const c of ["echo x$'a' && git stash", "echo $'a' && git checkout -- ."]) {
      assert.equal((await decide(c, { dirty: "no" })).stopped, true, c);
    }
    for (const c of ['git log --oneline | grep -E \'reset$\'', 'git status --short | grep -E "^ M.*checkout\\.mjs$"', 'echo "cost: 5$" && git stash list']) {
      assert.equal((await decide(c, { dirty: "no" })).stopped, false, c);
    }
    assert.equal((await decide("git commit -m \"$(cat <<'EOF'\nfix: $'\\n' と git stash の説明\nEOF\n)\"", { dirty: "yes" })).stopped, false);
    assert.equal((await decide("git stash $'x'", { dirty: "no" })).stopped, true);
  });

  test("#612: --detach・-q を足しても、ほかの選択肢・余分な語・pathspec がある形は今までどおり聞く", async () => {
    for (const c of [
      "git checkout --detach -f abc1234", "git checkout --detach -f", "git checkout -f --detach abc1234", "git switch --detach -f", "git switch -d --discard-changes", "git checkout --detach abc1234 extra", "git checkout --detach -- a.ts", "git checkout -m --detach x",
      "git switch -q -f main", "git switch --detach -f abc1234", "git switch -q --discard-changes main", "git switch --detach abc1234 extra", "git switch -q -C x",
    ]) {
      assert.equal((await decide(c, { dirty: "no" })).stopped, true, c);
    }
  });

  test("理由に「形が単純でない」と書く", async () => {
    assert.match((await decide("cd x && git stash")).reason, /形が単純でない/);
  });
});

describe("#612: git -C <リテラルのパス> が 1 つだけの形は、そのパスを作業ツリーとして確かめる", () => {
  test("確かめる形は、-C のパス（cwd からの相対は解決する）で変更を見て、あれば聞き、無ければ通す", async () => {
    const cases = [
      ["git -C ../wt checkout -- a.ts", "/wt", { kind: "paths", paths: ["a.ts"], scope: "worktree" }],
      ["git -C /x/Tasuki-review-591 stash", "/x/Tasuki-review-591", { kind: "all", scope: "any" }],
      ["git -C sub reset --hard", "/w/sub", { kind: "all", scope: "any" }],
      ["git -C /x restore a.ts", "/x", { kind: "paths", paths: ["a.ts"], scope: "worktree" }],
    ];
    for (const [command, dir, target] of cases) {
      const yes = await decide(command, { dirty: "yes" });
      assert.equal(yes.stopped, true, command);
      assert.deepEqual(yes.calls, [{ dir, target }], command);
      assert.equal((await decide(command, { dirty: "no" })).stopped, false, command);
      assert.match((await decide(command, { dirty: "unknown" })).reason, /確かめられませんでした/, command);
    }
  });

  test("確かめなくてよい形は、-C があっても何も確かめずに通す", async () => {
    for (const c of ["git -C /x/Tasuki-review-591 checkout -q --detach d4aff35f", "git -C ../wt switch -q main", "git -C ../wt worktree list", "git -C /x reset --soft HEAD~1"]) {
      const r = await decide(c, { dirty: "yes" });
      assert.equal(r.stopped, false, `${c}: ${r.reason}`);
      assert.deepEqual(r.calls, [], c);
    }
  });

  test("-C の 1 語が実在するパスかどうかは、-C の先で見る（git checkout <path> を枝と取り違えない）", async () => {
    const seen = [];
    const out = await decideDiscardOutput(JSON.stringify({ tool_name: "Bash", cwd: "/w", tool_input: { command: "git -C ../wt checkout a.ts" } }), {
      isDirty: async () => "yes",
      dirExists: () => true,
      exists: (p, dir) => (seen.push([p, dir]), true),
    });
    assert.equal(out?.hookSpecificOutput?.permissionDecision, "ask");
    assert.deepEqual(seen, [["a.ts", "/wt"]]);
  });

  test("敵対的レビュー 1: -C の先が実在するディレクトリでない（グロブ・実在しない場所）なら、変更を確かめられないので聞く", async () => {
    for (const c of ["git -C ../wt-6* checkout a.ts", "git -C ../wt-61? checkout -- a.ts", "git -C ../wt-612[x] stash", "git -C /nonexistent checkout a.ts", "git -C ../wt switch -q main"]) {
      const r = await decide(c, { dirty: "no", dirs: ["/w"] });
      assert.equal(r.stopped, true, c);
      // /code-review: 理由は「形が単純でない」ではなく、-C の先が見つからないこと
      assert.match(r.reason, /git -C の先（.+）が実在するディレクトリでない/, c);
      assert.deepEqual(r.calls, [], c);
    }
    // 実在すれば今までどおり確かめる
    assert.equal((await decide("git -C ../wt checkout -- a.ts", { dirty: "no", dirs: ["/wt"] })).stopped, false);
  });

  test("パスが読み切れない・-C が 2 つ以上・ほかの全体の選択肢がある形は、今までどおり聞く", async () => {
    for (const c of [
      "git -C ../a -C b stash", "git -C ~/wt stash", "git -C {a,b} stash", "git -C $W stash", "git -C \"$W\" stash", "git -C ../wt -c core.worktree=/x stash",
      "git -C ../wt --git-dir=/x/.git stash", "git -c x=y -C ../wt stash", "git -C ../wt -- stash", "git -C '' stash",
      "cd ../wt && git -C . stash", "git -C ../wt stash && git -C ../wt stash pop", "GIT_DIR=/x git -C ../wt stash",
    ]) {
      assert.equal((await decide(c, { dirty: "no" })).stopped, true, c);
    }
  });
});

describe("確かめられない形は聞かずに deny にし、書き直し方を返す（2026-12-20・#804）", () => {
  const forms = [
    "git stash && git pull && git stash pop", "for f in a b; do git checkout -- $f; done", "git stash $(echo)", "cd ../wt && git checkout a.ts",
    "cd ../wt && git reset --hard", "git -C ../wt stash && git -C ../wt stash pop", "git -C ~/wt stash", "git -c core.x=y stash", "bash -c 'git stash'", "git checkout -- {a,b}.ts",
    "GIT_DIR=x git stash", "git status --porcelain && git checkout -- a.ts", "git clean -fd && git status", "xargs git checkout --", "git -C ../wt -C sub stash",
    // xargs は標準入力から後ろの引数を足す。`--` が無い形・引数が後から来る形も、何が渡るか読めないので止める（2026-12-21・PR #817 の 2 回目のレビュー）
    "git diff --name-only | xargs git checkout", "git ls-files -m | xargs -n1 git checkout", "git ls-files -m | xargs -r git checkout", "xargs -a list.txt git checkout",
    "xargs git checkout < files.txt", "echo --hard | xargs git reset", "echo --hard origin/main | xargs git reset", "echo -f main | xargs git checkout", "echo stash | xargs git",
    // 下位コマンドそのものを xargs の入力から入れる形（置き換えの印）。語にかかわらず止める
    "echo checkout | xargs -I{} git {} -- a.ts", "echo checkout | xargs -I X git X -- a.ts", "echo checkout | xargs -i git {} -- a.ts", "echo checkout | xargs --replace=% git % a.ts",
    "echo checkout | xargs -I{} git status {}", "echo x | xargs git foo",
    // 読むだけの語も例外にしない（足された引数 `--output`・`--upload-pack` でファイルを書く・コマンドを走らせうる。2026-12-21・自動のセキュリティレビュー）
    "git ls-files | xargs git add", "git ls-files -m | xargs git log -1 --", "git diff --name-only | xargs -n1 git blame", "echo --output=x | xargs git diff", "echo origin | xargs git fetch", "echo x | xargs git status",
    // parallel も xargs と同じ（後ろから引数が足される。2026-12-21・PR #817 の 3 回目のレビュー）
    "git diff --name-only | parallel git checkout", "parallel git reset --hard ::: HEAD~3", "echo stash | parallel git", "parallel git {} ::: stash", "git ls-files | parallel -j4 git add",
    // 組み込みの外の下位コマンド（別名・外部の git-<名前>）は、何を走らせるか読めない。組み込みの名前で書き直させる
    "git co -f", "git -c alias.zz='checkout -f' zz", "git nuke", "git status && git co -- a.ts", "git alias-co -- a.ts git restore", "git lfs pull",
    // `<1-9>`・`<->` は zsh が `1.ts 2.ts` に展開する。字句の段で語が欠け、引数なしの `git checkout`（通す形）に見える
    "git checkout <1-9>.ts", "git checkout <->.ts", "git checkout <1-9>", "git status; git checkout <1-9>.ts", "git status && git restore <->", "git checkout file<1-9>.ts",
  ];
  test("単純でない形は deny（ask でも通すでもない）で、理由に直し方がある", async () => {
    for (const c of forms) {
      const r = await decide(c, { dirty: "no" });
      assert.equal(r.decision, "deny", c);
      assert.deepEqual(r.calls, [], c);
      // 直し方: 1 呼び出しに 1 つの git・先頭を git にする・別の作業ツリーは git -C <パスそのまま>・展開を使わない
      assert.match(r.reason, /1 呼び出しに 1 つ/, c);
      assert.match(r.reason, /git -C <パス/, c);
      assert.match(r.reason, /変数・~・グロブ/, c);
      assert.doesNotMatch(r.reason, /人の確認が要ります/, c);
    }
  });

  test("-C の先が実在しないときも deny で、パスをそのまま書き直すよう返す", async () => {
    const r = await decide("git -C ../wt-6* checkout a.ts", { dirty: "no", dirs: ["/w"] });
    assert.equal(r.decision, "deny");
    assert.match(r.reason, /git -C の先（.+）が実在するディレクトリでない/);
    assert.match(r.reason, /パスをそのまま書き直して/);
  });

  test("変更がある・確かめられない（git が答えない）ときは、今までどおり ask（固定の一覧の「実際に消す操作」）", async () => {
    assert.equal((await decide("git checkout -- a.ts", { dirty: "yes" })).decision, "ask");
    assert.equal((await decide("git stash", { dirty: "unknown" })).decision, "ask");
    assert.equal((await decide("git reset --hard", { dirty: "yes" })).decision, "ask");
    assert.equal((await decide("git checkout -- a.ts", { dirty: "no" })).decision, null);
  });

  test("読むだけ・記録するだけの連鎖と、名前を口にするだけの文字列は止めない", async () => {
    for (const c of ["git status && git log --oneline | head", "git commit -m 'fix: stash と reset の説明'", "grep -rn 'git stash' docs", "git fetch origin && git log origin/main..HEAD"]) {
      assert.equal((await decide(c, { dirty: "yes" })).decision, null, c);
    }
  });
});

describe("破棄の操作そのものを単独の単純な形で書いたときは、deny でなく ask（人が承認する道を消さない。PR #817 のレビュー）", () => {
  // 変更の有無を読み切れない形は、変更が無くても ask。直し方を書く deny は、書き直せば読める形だけ
  const forms = [
    "git clean -f", "git clean -fd", "git clean -fdx", "git stash drop", "git stash drop stash@{0}", "git stash clear", "git stash branch x",
    "git checkout -f main", "git checkout --force main", "git switch -f main", "git switch --discard-changes main", "git switch -C feat origin/main",
    "git reset --keep HEAD~1", "git reset --merge", "git worktree remove --force /tmp/x", "git worktree remove -f /tmp/x", "git rm -f a.ts", "git rm -rf dir",
    "git restore --work a.ts", "git restore -p a.ts", "git stash push -k", "git submodule update --force",
    "git -C ../wt clean -fd", "git -C ../wt stash drop",
  ];
  test("変更が無くても ask（deny ではない）。直し方の deny の文言は混ざらない", async () => {
    for (const c of forms) {
      const r = await decide(c, { dirty: "no" });
      assert.equal(r.decision, "ask", c);
      assert.deepEqual(r.calls, [], c);
      assert.doesNotMatch(r.reason, /書き直してください/, c);
    }
  });
  test("並びが違うだけの `git reset --hard -q HEAD` は、`git reset --hard` と同じに変更を見る（変更があれば ask・無ければ通す）", async () => {
    for (const c of ["git reset --hard -q HEAD", "git reset -q --hard HEAD", "git reset --hard --quiet", "git reset --hard -q"]) {
      const yes = await decide(c, { dirty: "yes" });
      assert.equal(yes.decision, "ask", c);
      assert.deepEqual(yes.calls, [{ dir: "/w", target: { kind: "all", scope: "any" } }], c);
      assert.equal((await decide(c, { dirty: "no" })).decision, null, c);
    }
  });
  test("つないだ・展開した形は、同じ操作でも deny（書き直せば読める）", async () => {
    for (const c of ["git status && git clean -fd", "cd ../wt && git stash drop", "bash -c 'git checkout -f main'", "git clean -fd $(echo x)", "GIT_DIR=x git clean -f"]) {
      const r = await decide(c, { dirty: "no" });
      assert.equal(r.decision, "deny", c);
      assert.match(r.reason, /1 呼び出しに 1 つ/, c);
    }
  });
});

describe("候補は、字句に分けたコマンドの語で決める（名前が文字列に出るだけでは候補にしない。PR #817 のレビュー）", () => {
  const passing = [
    "rm -rf /tmp/x/.git", "git status --porcelain && mv a b", "git status && pnpm clean", "git diff --stat && pnpm run restore",
    "pnpm test 2>&1 | grep -E \"survived|reset\"; git status", "git log -1 && node scripts/x.mjs --reset", "git status --porcelain; ls",
    "git add a.ts && git commit -m \"fix: reset the state\"", "git commit -m 'fix: restore the stash' && git push origin HEAD",
    "git commit -m \"$(cat <<'EOF'\nfix: git reset --hard の説明\nEOF\n)\" && git status",
    "node -e \"const g='git'; const a=[]; a.push('reset')\"", "echo 'git stash' | bash", "git diff > /tmp/x.patch && git apply -R /tmp/x.patch", "git status --porcelain -- a.ts && git apply -R /tmp/break.patch",
    "gh pr view 817 && git log -1", "grep 'git alias-co' docs",
    // 組み込みの下位コマンド（許可リストの中）は、読むだけ・記録するだけなら通る
    "git status", "git log --oneline && git rev-parse HEAD", "git -C ../wt diff --stat && git ls-files", "git add a.ts && git commit -m x && git push origin HEAD", "git worktree list && git branch -a",
    // 消さない形（読むだけ・枝の切り替え・-f の無い rm・worktree）は、つないでも通す
    "cd ../wt && git rm -q a.patch", "git -C ../wt status --porcelain && git -C ../wt checkout -q --detach abc1234", "git fetch origin && git switch -c feat/x origin/main",
    "git -C ../wt status && git -C ../wt worktree list", "git worktree add --detach /tmp/x origin/main && git -C /tmp/x log -1",
  ];
  test("消す git を実際に流さない形は、変更の有無にかかわらず通す", async () => {
    for (const c of passing) {
      const r = await decide(c, { dirty: "yes" });
      assert.equal(r.decision, null, `${c}: ${r.reason}`);
      assert.deepEqual(r.calls, [], c);
    }
  });
  test("消す git を実際に流す形は、つないだ・包んだ・入れ子でも候補になる", async () => {
    for (const c of ["gh pr view 817 && git checkout -- a.ts", "sudo git stash", "env FOO=1 git reset --hard", "timeout 5 git clean -fd", "echo $(git stash)", "sh <<EOF\ngit stash\nEOF", "git commit -m x && /usr/bin/git restore a.ts"]) {
      assert.equal((await decide(c, { dirty: "no" })).decision, "deny", c);
    }
  });
  test("読めない引用（$'…'）があるときだけ、文字列に名前が出るかで見る", async () => {
    assert.equal((await decide("echo $'a' && git stash", { dirty: "no" })).decision, "deny");
    assert.equal((await decide("echo $'a' && ls", { dirty: "no" })).decision, null);
  });
  test("deny の直し方の「何とつないでもかまいません」は、この判定と一致する（読むだけ・消さない git・git 以外は通る）", async () => {
    const r = await decide("git status && git stash", { dirty: "no" });
    assert.match(r.reason, /何とつないでもかまいません/);
    for (const c of ["git status && git log --oneline | head", "git status && pnpm clean", "git log -1 && ls && git switch main"]) assert.equal((await decide(c, { dirty: "yes" })).decision, null, c);
  });
  test("deny の直し方は、xargs・parallel を経た git が下位コマンドにかかわらず止まること・別名を使わないことを言う（PR #817 の 3 回目のレビュー）", async () => {
    for (const c of ["git ls-files | xargs git add", "git ls-files | parallel git add"]) {
      const r = await decide(c, { dirty: "no" });
      assert.equal(r.decision, "deny", c);
      assert.match(r.reason, /xargs・parallel を経た git は下位コマンドにかかわらず止まる/, c);
      assert.match(r.reason, /対象を並べて 1 回の git に書く/, c);
    }
    const alias = await decide("git co -f", { dirty: "no" });
    assert.equal(alias.decision, "deny");
    assert.match(alias.reason, /別名を使わず組み込みの名前で書く/);
  });
});

describe("入力の読み方", () => {
  test("Monitor も同じに扱う。シェル以外の道具・読めない入力・command が文字列でないものは null", async () => {
    assert.equal((await decide("git stash", { dirty: "yes", tool: "Monitor" })).stopped, true);
    assert.equal((await decide("git stash", { dirty: "yes", tool: "Read" })).stopped, false);
    const deps = { isDirty: async () => "yes" };
    assert.equal(await decideDiscardOutput("not json", deps), null);
    assert.equal(await decideDiscardOutput(JSON.stringify({ tool_name: "Bash", tool_input: {} }), deps), null);
  });
});

describe("手順書の正当な形（現物から）", () => {
  const read = (rel) => fs.readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
  const docs = {
    "docs/guides/procedures/adversarial-review.md": ["git -C <使い捨ての作業ツリー> checkout origin/main -- <テストのファイル>"],
    "docs/guides/procedures/orchestration.md": ["git -C <使い捨て> checkout origin/main -- <テストのファイル>"],
    "docs/guides/procedures/live-check.md": ["git restore --staged -- <一時ファイル>"],
    "docs/guides/dependency-overrides.md": ["git checkout -- pnpm-lock.yaml <書き換わった package.json>", "git checkout -- pnpm-workspace.yaml pnpm-lock.yaml"],
  };
  // 変更があっても聞かない戻し方（#603: mutations.md は git checkout -- をやめ、作ったパッチを git apply -R で逆に当てる）
  const passing = {
    "docs/guides/procedures/mutations.md": ["git apply -R scripts/mutations/<名前>.patch"],
    "docs/guides/procedures/adversarial-review.md": ["git apply -R <作業ツリーの外>/break.patch"],
  };
  // 重ねたものをその場でコミットし、clean な使い捨てを `--force` なしで片付ける（#837）。消す操作ではないので、変更の有無を問わず通る
  const readOnly = {
    "docs/guides/procedures/adversarial-review.md": [
      "git -C <使い捨ての作業ツリー> commit -q -m \"tmp: main のテストを重ねた（レビュー用・どの枝にも載らない）\"",
      "git worktree remove <使い捨ての作業ツリー>",
      "git -C <使い捨ての作業ツリー> status --porcelain",
      "git -C <使い捨ての作業ツリー> add -A",
      "git -C <使い捨ての作業ツリー> commit -q -m \"tmp: テストの出力\"",
      "git -C <使い捨ての作業ツリー> diff --name-only --no-renames --diff-filter=MD origin/main...HEAD | grep -E '(^|/)(tests?|__tests__|e2e)/|\\.(test|spec)\\.'",
      "git -C <使い捨ての作業ツリー> log -1 --format=%s",
      "git -C <使い捨ての作業ツリー> log -1 --format=%H%n%P",
    ],
    "docs/guides/procedures/orchestration.md": [
      "git -C <使い捨て> commit -q -m \"tmp: main のテストを重ねた（レビュー用・どの枝にも載らない）\"",
      "git worktree remove <パス>",
      "git -C <使い捨て> add -A",
      "git -C <使い捨て> diff --name-only --no-renames --diff-filter=MD origin/main...HEAD | grep -E '(^|/)(tests?|__tests__|e2e)/|\\.(test|spec)\\.'",
      "git -C <使い捨て> log -1 --format=%s",
      "git -C <使い捨て> log -1 --format=%H%n%P",
    ],
  };
  test("手順書にいまもその行がある（表が古びたら赤にする）", () => {
    // 同じ手順書が docs と passing の両方に鍵を持つので、`{ ...docs, ...passing }` では後が前を上書きして docs 側が照合されない（#837 のレビュー）。鍵ごとに配列を結合する
    const merged = {};
    for (const table of [docs, passing, readOnly]) for (const [rel, lines] of Object.entries(table)) merged[rel] = [...(merged[rel] ?? []), ...lines];
    for (const [rel, lines] of Object.entries(merged)) for (const line of lines) assert.ok(read(rel).includes(line), `${rel}: ${line}`);
  });
  test("手順書の git apply -R の戻し方は、変更があっても聞かない（#603）", async () => {
    for (const line of Object.values(passing).flat()) {
      const command = line.replace(/<[^>]+>/g, "x");
      assert.equal((await decide(command, { dirty: "yes" })).stopped, false, command);
    }
  });
  test("重ねたもののコミットと、force なしの worktree remove は、変更があっても通る（#837）", async () => {
    for (const line of Object.values(readOnly).flat()) {
      const command = line.replace(/<使い捨ての作業ツリー>|<使い捨て>|<パス>/g, "/wt").replace(/<[^>]+>/g, "x.ts");
      for (const dirty of ["no", "yes"]) {
        const r = await decide(command, { dirty, dirs: ["/wt"] });
        assert.equal(r.stopped, false, `${command}: ${r.reason}`);
      }
    }
  });
  test("取り出し・復元は、変更が無ければ通り、作業ツリーに未コミットの変更があれば聞く。--staged だけの外しは通る", async () => {
    for (const line of Object.values(docs).flat().filter((l) => !l.includes("--staged"))) {
      // `-C` の先は実在するディレクトリでないと deny（書き直し）になり、「通る」を見ていることにならない。先に `-C` の先を実在の形（/wt）にしてから、残りの <…> を置く（#837 のレビュー）
      const command = line.replace(/<使い捨ての作業ツリー>|<使い捨て>/g, "/wt").replace(/<[^>]+>/g, "x.ts");
      const clean = await decide(command, { dirty: "no", dirs: command.includes("-C /wt") ? ["/wt"] : null });
      assert.equal(clean.stopped, false, `${command}: ${clean.reason}`);
      assert.equal(clean.calls.length, 1, command);
      if (command.includes("-C /wt")) assert.equal(clean.calls[0].dir, "/wt", command);
      assert.equal((await decide(command, { dirty: "yes", dirs: command.includes("-C /wt") ? ["/wt"] : null })).decision, "ask", command);
    }
    assert.equal((await decide("git restore --staged -- x.ts", { dirty: "yes" })).stopped, false);
  });
});

describe("defaultIsDirty: 実際の git で", () => {
  const git = (cwd, ...a) => execFileSync("git", a, { cwd, stdio: "pipe", encoding: "utf8" });
  function repo(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "discard-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    git(dir, "init", "-q");
    git(dir, "config", "user.email", "t@example.com");
    git(dir, "config", "user.name", "t");
    fs.writeFileSync(path.join(dir, "a.ts"), "1");
    fs.writeFileSync(path.join(dir, "b.ts"), "1");
    git(dir, "add", ".");
    git(dir, "commit", "-qm", "init");
    return dir;
  }
  const wt = (paths) => ({ kind: "paths", paths, scope: "worktree" });

  test("対象のパスだけを見る。きれいなら no、触ったパスなら yes、全体なら yes", async (t) => {
    const dir = repo(t);
    assert.equal(await defaultIsDirty(dir, wt(["a.ts"])), "no");
    assert.equal(await defaultIsDirty(dir, { kind: "all", scope: "any" }), "no");
    fs.writeFileSync(path.join(dir, "a.ts"), "2");
    assert.equal(await defaultIsDirty(dir, wt(["a.ts"])), "yes");
    assert.equal(await defaultIsDirty(dir, wt(["b.ts"])), "no");
    assert.equal(await defaultIsDirty(dir, wt(["."])), "yes");
    assert.equal(await defaultIsDirty(dir, { kind: "all", scope: "any" }), "yes");
  });

  test("手順書の往復: checkout origin/main -- でステージ済みになった変更は、作業ツリーの変更ではない（HEAD へ戻す 2 回目を止めない）。stash は見る", async (t) => {
    const dir = repo(t);
    fs.writeFileSync(path.join(dir, "a.ts"), "2");
    git(dir, "add", "a.ts"); // checkout <rev> -- path の後と同じ状態（index と作業ツリーが同じ）
    assert.equal(await defaultIsDirty(dir, wt(["a.ts"])), "no");
    assert.equal(await defaultIsDirty(dir, { kind: "all", scope: "any" }), "yes");
    fs.writeFileSync(path.join(dir, "a.ts"), "3"); // さらに作業ツリーだけ変えた
    assert.equal(await defaultIsDirty(dir, wt(["a.ts"])), "yes");
  });

  test("PR コメント 1: 追跡外のファイルを数えるのは rev つきの形だけ（rev の無い checkout -- ・restore は index から戻すので触れない）。ignore されたものは数えない", async (t) => {
    const dir = repo(t);
    fs.writeFileSync(path.join(dir, ".gitignore"), "ign.ts\n");
    git(dir, "add", ".gitignore");
    git(dir, "commit", "-qm", "ig");
    fs.writeFileSync(path.join(dir, "new.ts"), "x");
    fs.writeFileSync(path.join(dir, "ign.ts"), "x");
    const rev = (paths) => ({ ...wt(paths), withRev: true });
    assert.equal(await defaultIsDirty(dir, rev(["new.ts"])), "untracked");
    assert.equal(await defaultIsDirty(dir, wt(["new.ts"])), "no");
    assert.equal(await defaultIsDirty(dir, wt(["."])), "no");
    assert.equal(await defaultIsDirty(dir, rev(["ign.ts"])), "no");
    assert.equal(await defaultIsDirty(dir, rev(["a.ts"])), "no");
    fs.writeFileSync(path.join(dir, "a.ts"), "2");
    assert.equal(await defaultIsDirty(dir, rev(["a.ts", "new.ts"])), "yes"); // 追跡下の変更が先
  });

  test("#836: restore --worktree は作業ツリーがきれいなら聞かず、変更があれば聞く。--staged --worktree はステージ済みだけでも聞く", async (t) => {
    const dir = repo(t);
    const run = async (command) =>
      (await decideDiscardOutput(JSON.stringify({ tool_name: "Bash", cwd: dir, tool_input: { command } }), { isDirty: defaultIsDirty }))?.hookSpecificOutput?.permissionDecision ?? null;
    const forms = ["git restore --worktree -- a.ts", "git restore --source HEAD --worktree -- a.ts", "git restore --staged --worktree -- a.ts", "git restore -SW a.ts"];
    for (const c of forms) assert.equal(await run(c), null, `clean: ${c}`);
    fs.writeFileSync(path.join(dir, "a.ts"), "2");
    for (const c of forms) assert.equal(await run(c), "ask", `作業ツリーに変更: ${c}`);
    git(dir, "add", "a.ts"); // ステージ済みだけ（作業ツリーは index と同じ）
    assert.equal(await run("git restore --staged --worktree -- a.ts"), "ask");
    assert.equal(await run("git restore -SW a.ts"), "ask");
    // --worktree だけは index から戻すので、ステージ済みだけの変更は消さない（rev 無しの restore と同じ）
    assert.equal(await run("git restore --worktree -- a.ts"), null);
  });

  test("追跡していない新規ファイルは、-u の stash だけが対象", async (t) => {
    const dir = repo(t);
    fs.writeFileSync(path.join(dir, "new.ts"), "x");
    assert.equal(await defaultIsDirty(dir, { kind: "all", scope: "any" }), "no");
    assert.equal(await defaultIsDirty(dir, { kind: "all", scope: "any", untracked: true }), "yes");
  });

  test("not a git repository は no。それ以外の 128（壊れた設定）と、無い場所は確かめられなかった", async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "discard-nogit-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    assert.equal(await defaultIsDirty(dir, { kind: "all", scope: "any" }, { GIT_CEILING_DIRECTORIES: path.dirname(dir) }), "no");
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "discard-home-"));
    t.after(() => fs.rmSync(home, { recursive: true, force: true }));
    fs.writeFileSync(path.join(home, ".gitconfig"), "[core\n");
    const repoDir = repo(t);
    assert.equal(await defaultIsDirty(repoDir, { kind: "all", scope: "any" }, { GIT_CONFIG_GLOBAL: path.join(home, ".gitconfig") }), "unknown");
    assert.equal(await defaultIsDirty(path.join(dir, "missing"), { kind: "all", scope: "any" }), "unknown");
  });
});
