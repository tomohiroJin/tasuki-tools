/**
 * 脅威の範囲（docs/adr/0037）: サブエージェントの操作と未コミットの変更を消す操作の歯止めは、**協力的なエージェントの事故を止めるもの**で、
 * 悪意への境界ではない（docs/adr/0032 の限界と同じ。最後の壁は資格情報がエージェントの環境に無いこと）。誤って聞くのは許容し、
 * 協力的なエージェントが実際に書きうる形で誤って通すのを無くす。意図的な回避（sed の e・w コマンド、git の --upload-pack や -c で
 * 別のプログラムを走らせる形）は範囲外。指摘をこの基準で振り分ける。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  GUARDED_COMMANDS,
  SHELL_TOOLS,
  OS_DOWN_COMMANDS,
  MERGE_COMMANDS,
  HISTORY_COMMANDS,
  findGuardedCommands,
  findCommandsMatching,
  findOsDownCommands,
  findMergeCommands,
  findHistoryCommands,
  decideHistoryOutput,
  decideHookOutput,
  isTameCommand,
  hasUnreadableQuote,
  unquotedDollarQuote,
  stripHeredocBodies,
  mentionsDiscardOperation,
  mentionsGuardedOperation,
} from "./agent-guard.mjs";

/** 当たった宣言の id を並べる（順序は出現順）。 */
function ids(command) {
  return findGuardedCommands(command).map((h) => h.id);
}

describe("GUARDED_COMMANDS: 宣言の形", () => {
  test("id は重複せず、どれも理由（why）と当て方（script か program）を持つ", () => {
    const seen = new Set();
    for (const g of GUARDED_COMMANDS) {
      assert.ok(!seen.has(g.id), `id が重複しています: ${g.id}`);
      seen.add(g.id);
      assert.equal(typeof g.why, "string");
      assert.ok(g.why.length > 0);
      assert.ok(("script" in g) !== ("program" in g), `${g.id}: script と program のどちらか 1 つだけを持つ`);
    }
  });

  test("ISSUE #490 が名指しした 3 つ（deploy.sh・systemctl・Caddy の reload）が宣言にある", () => {
    assert.ok(GUARDED_COMMANDS.some((g) => g.script === "deploy/deploy.sh"));
    assert.ok(GUARDED_COMMANDS.some((g) => g.program === "systemctl"));
    assert.ok(GUARDED_COMMANDS.some((g) => g.program === "caddy" && g.subcommands?.includes("reload")));
  });
});

describe("findGuardedCommands: 素直な呼び方", () => {
  test("deploy.sh を、リポジトリ直下からの相対・./・絶対パス・cd した先から呼ぶと当たる", () => {
    assert.deepEqual(ids("./deploy/deploy.sh timer"), ["deploy-script"]);
    assert.deepEqual(ids("deploy/deploy.sh timer"), ["deploy-script"]);
    assert.deepEqual(ids("/home/u/tasuki-tools/deploy/deploy.sh timer"), ["deploy-script"]);
    assert.deepEqual(ids("cd deploy && ./deploy.sh timer"), ["deploy-script"]);
  });

  test("環境変数を前に置いても当たる（DRY_RUN=1 も含めて人に聞く）", () => {
    assert.deepEqual(ids("TASUKI_SSH_HOST=prod ./deploy/deploy.sh timer"), ["deploy-script"]);
    assert.deepEqual(ids("DRY_RUN=1 ./deploy/deploy.sh timer"), ["deploy-script"]);
  });

  test("systemctl はどの下位コマンドでも当たる。絶対パスでも当たる", () => {
    assert.deepEqual(ids("systemctl restart tasuki-sync"), ["systemctl"]);
    assert.deepEqual(ids("systemctl status tasuki-sync"), ["systemctl"]);
    assert.deepEqual(ids("/usr/bin/systemctl reload caddy"), ["systemctl"]);
  });

  test("caddy は reload と stop だけが当たり、version・validate・fmt は当たらない", () => {
    assert.deepEqual(ids("caddy reload --config /etc/caddy/Caddyfile"), ["caddy-reload"]);
    assert.deepEqual(ids("caddy stop"), ["caddy-reload"]);
    assert.deepEqual(ids("caddy version"), []);
    assert.deepEqual(ids("caddy validate --config deploy/caddy/site.conf"), []);
    assert.deepEqual(ids("caddy fmt --overwrite deploy/caddy/site.conf"), []);
  });

  test("setup.sh・firewall の規則も本番を書き換えるので当たる", () => {
    assert.deepEqual(ids("sudo DEPLOY_USER=me bash deploy/setup.sh timer"), ["setup-script"]);
    assert.deepEqual(ids("sudo deploy/firewall/connlimit.sh apply"), ["firewall-script"]);
  });

  test("service コマンド（systemctl の古い入口）も当たる", () => {
    assert.deepEqual(ids("service caddy reload"), ["service"]);
  });
});

describe("findGuardedCommands: 包んだ呼び方（事故で踏みやすい形）", () => {
  test("sudo・env・nohup・timeout・nice・command・exec で包んでも当たる", () => {
    assert.deepEqual(ids("sudo systemctl restart tasuki-sync"), ["systemctl"]);
    assert.deepEqual(ids("sudo -u root -- systemctl restart tasuki-sync"), ["systemctl"]);
    assert.deepEqual(ids("env -i PATH=/usr/bin systemctl restart x"), ["systemctl"]);
    assert.deepEqual(ids("nohup ./deploy/deploy.sh timer"), ["deploy-script"]);
    assert.deepEqual(ids("timeout -s KILL 30 systemctl restart x"), ["systemctl"]);
    assert.deepEqual(ids("nice -n 10 caddy reload"), ["caddy-reload"]);
    assert.deepEqual(ids("command systemctl restart x"), ["systemctl"]);
    assert.deepEqual(ids("exec systemctl restart x"), ["systemctl"]);
  });

  test("シェルにスクリプトとして渡しても、-c で文字列として渡しても当たる", () => {
    assert.deepEqual(ids("bash deploy/deploy.sh timer"), ["deploy-script"]);
    assert.deepEqual(ids("sh -x ./deploy/deploy.sh timer"), ["deploy-script"]);
    assert.deepEqual(ids("bash -c 'systemctl restart tasuki-sync'"), ["systemctl"]);
    assert.deepEqual(ids("bash -lc \"cd deploy && ./deploy.sh timer\""), ["deploy-script"]);
    assert.deepEqual(ids("source deploy/deploy.sh"), ["deploy-script"]);
    assert.deepEqual(ids(". deploy/deploy.sh"), ["deploy-script"]);
  });

  test("ssh の先で走らせるコマンドも読む", () => {
    assert.deepEqual(ids("ssh -p 2222 prod sudo systemctl restart tasuki-sync"), ["systemctl"]);
    assert.deepEqual(ids("ssh prod 'sudo caddy reload --config /etc/caddy/Caddyfile'"), ["caddy-reload"]);
  });

  test("eval・xargs・find -exec・watch の先も読む", () => {
    assert.deepEqual(ids("eval 'systemctl restart x'"), ["systemctl"]);
    assert.deepEqual(ids("echo tasuki-sync | xargs -n 1 systemctl restart"), ["systemctl"]);
    assert.deepEqual(ids("find deploy -name deploy.sh -exec {} timer \\;"), []);
    assert.deepEqual(ids("find /etc -name x -exec systemctl restart {} \\;"), ["systemctl"]);
    assert.deepEqual(ids("watch -n 5 systemctl status x"), ["systemctl"]);
  });

  test("区切り（; && || | 改行 & サブシェル）の後ろのコマンドも読む", () => {
    assert.deepEqual(ids("pnpm build; ./deploy/deploy.sh timer"), ["deploy-script"]);
    assert.deepEqual(ids("pnpm build || systemctl restart x"), ["systemctl"]);
    assert.deepEqual(ids("pnpm build\nsystemctl restart x"), ["systemctl"]);
    assert.deepEqual(ids("(cd deploy && ./deploy.sh timer) &"), ["deploy-script"]);
    assert.deepEqual(ids("if true; then systemctl restart x; fi"), ["systemctl"]);
    assert.deepEqual(ids("{ systemctl restart x; }"), ["systemctl"]);
  });

  test("コマンド置換・プロセス置換の中も読む", () => {
    assert.deepEqual(ids("echo $(systemctl restart x)"), ["systemctl"]);
    assert.deepEqual(ids('echo "result: $(caddy reload)"'), ["caddy-reload"]);
    assert.deepEqual(ids("echo `systemctl restart x`"), ["systemctl"]);
    assert.deepEqual(ids("diff <(systemctl cat x) y"), ["systemctl"]);
  });

  test("引用符・バックスラッシュで綴りを割っても当たる", () => {
    assert.deepEqual(ids("'systemctl' restart x"), ["systemctl"]);
    assert.deepEqual(ids('"./deploy/deploy.sh" timer'), ["deploy-script"]);
    assert.deepEqual(ids("sys\\temctl restart x"), ["systemctl"]);
    assert.deepEqual(ids("'cad'dy reload"), ["caddy-reload"]);
  });

  test("リダイレクトを挟んでも下位コマンドを読み違えない", () => {
    assert.deepEqual(ids("caddy 2>&1 reload"), ["caddy-reload"]);
    assert.deepEqual(ids("systemctl restart x > /tmp/log 2>&1"), ["systemctl"]);
  });

  test("1 行に 2 つあれば 2 つとも返す", () => {
    assert.deepEqual(ids("./deploy/deploy.sh timer && sudo systemctl reload caddy"), ["deploy-script", "systemctl"]);
  });
});

describe("findGuardedCommands: PR #498 のレビューで見つかった取りこぼし", () => {
  test("短い選択肢をまとめた形（-iu root）でも、値を読み飛ばして当てる（レビュー 1）", () => {
    assert.deepEqual(ids("sudo -iu root systemctl restart x"), ["systemctl"]);
    assert.deepEqual(ids("sudo -su root systemctl restart x"), ["systemctl"]);
    assert.deepEqual(ids("sudo -Eu root ./deploy/deploy.sh timer"), ["deploy-script"]);
    assert.deepEqual(ids("ionice -c2 -n7 nice -n 5 systemctl restart x"), ["systemctl"]);
  });

  test("値をつなげて書く形（-uroot）は、その語の残りが値で、次の語はコマンドとして読む（再レビュー 1）", () => {
    assert.deepEqual(ids("sudo -uroot systemctl restart tasuki"), ["systemctl"]);
    assert.deepEqual(ids("sudo -uubuntu systemctl restart tasuki"), ["systemctl"]);
    assert.deepEqual(ids("sudo -iuroot systemctl restart tasuki"), ["systemctl"]);
    assert.deepEqual(ids("sudo -uadmin ./deploy/deploy.sh timer"), ["deploy-script"]);
    assert.deepEqual(ids("timeout -sKILL 10 systemctl restart x"), ["systemctl"]);
  });

  test("su・runuser・pkexec で権限を変えて走らせても当てる（レビュー 3）", () => {
    assert.deepEqual(ids("su -c 'systemctl restart tasuki'"), ["systemctl"]);
    assert.deepEqual(ids("su root -c 'systemctl restart tasuki'"), ["systemctl"]);
    assert.deepEqual(ids("su - root -c './deploy/deploy.sh timer'"), ["deploy-script"]);
    assert.deepEqual(ids("runuser -u root -- systemctl restart tasuki"), ["systemctl"]);
    assert.deepEqual(ids("runuser -l root -c 'caddy reload'"), ["caddy-reload"]);
    assert.deepEqual(ids("pkexec systemctl restart tasuki"), ["systemctl"]);
    assert.deepEqual(ids("pkexec --user root systemctl restart tasuki"), ["systemctl"]);
  });

  test("env の --split-string= の形も読み直す（レビュー 3）", () => {
    assert.deepEqual(ids("env --split-string='systemctl restart x'"), ["systemctl"]);
  });

  test("command -v / -V は場所を調べるだけなので当てない。command だけなら当てる（レビュー 5）", () => {
    assert.deepEqual(ids("command -v systemctl"), []);
    assert.deepEqual(ids("command -V caddy reload"), []);
    assert.deepEqual(ids("command -p systemctl restart x"), ["systemctl"]);
  });
});

describe("findGuardedCommands: 当てないもの（読むだけ・名前を口にするだけ）", () => {
  test("引数として名前が出るだけのコマンドは当てない", () => {
    assert.deepEqual(ids("cat deploy/deploy.sh"), []);
    assert.deepEqual(ids("grep -n systemctl deploy/README.md"), []);
    assert.deepEqual(ids("git diff -- deploy/deploy.sh"), []);
    assert.deepEqual(ids("shellcheck -x deploy/deploy.sh"), []);
    assert.deepEqual(ids("echo 'caddy reload'"), []);
    assert.deepEqual(ids("man systemctl"), []);
  });

  test("リダイレクトの先に名前があっても当てない", () => {
    assert.deepEqual(ids("echo hi > systemctl"), []);
  });

  test("コメントの中は当てない", () => {
    assert.deepEqual(ids("pnpm test # 終わったら systemctl restart する"), []);
  });

  test("空の入力・空白だけの入力は何も返さない", () => {
    assert.deepEqual(ids(""), []);
    assert.deepEqual(ids("   \n  "), []);
  });
});

describe("findGuardedCommands: 読み切れないときは当てる側に倒す", () => {
  test("入れ子が深すぎる文字列は、読めなかったとして当てる", () => {
    let cmd = "echo hi";
    for (let i = 0; i < 12; i += 1) cmd = `bash -c ${JSON.stringify(cmd)}`;
    assert.deepEqual(ids(cmd), ["unreadable"]);
  });
});

describe("decideHookOutput: Claude Code の PreToolUse フックの返し方", () => {
  test("Bash で宣言に当たれば ask を返し、理由に当たったものと AGENTS.md を書く", () => {
    const out = decideHookOutput(JSON.stringify({ tool_name: "Bash", tool_input: { command: "sudo systemctl restart tasuki-sync" } }));
    assert.equal(out.hookSpecificOutput.hookEventName, "PreToolUse");
    assert.equal(out.hookSpecificOutput.permissionDecision, "ask");
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /systemctl/);
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /AGENTS\.md/);
  });

  test("Bash で宣言に当たらなければ何も返さない（ほかの許可の仕組みに任せる）", () => {
    assert.equal(decideHookOutput(JSON.stringify({ tool_name: "Bash", tool_input: { command: "pnpm test" } })), null);
  });

  test("Bash 以外でもシェルのコマンド（tool_input.command）を走らせる道具は同じく判定する（Monitor。レビュー 2）", () => {
    const out = decideHookOutput(JSON.stringify({ tool_name: "Monitor", tool_input: { command: "systemctl restart tasuki" } }));
    assert.equal(out?.hookSpecificOutput?.permissionDecision, "ask");
    assert.equal(decideHookOutput(JSON.stringify({ tool_name: "Monitor", tool_input: { command: "tail -f log" } })), null);
  });

  test("Monitor の WebSocket の形（command が無く ws がある）はシェルを走らせないので見ない（再レビュー 3）", () => {
    assert.equal(decideHookOutput(JSON.stringify({ tool_name: "Monitor", tool_input: { ws: { url: "wss://x" } } })), null);
    // command も ws も無い Monitor は読めないとして聞く
    assert.equal(decideHookOutput(JSON.stringify({ tool_name: "Monitor", tool_input: {} }))?.hookSpecificOutput?.permissionDecision, "ask");
  });

  test("SHELL_TOOLS は Bash と Monitor を含む", () => {
    assert.ok(SHELL_TOOLS.includes("Bash"));
    assert.ok(SHELL_TOOLS.includes("Monitor"));
  });

  test("Bash 以外の道具は見ない", () => {
    assert.equal(decideHookOutput(JSON.stringify({ tool_name: "Read", tool_input: { file_path: "deploy/deploy.sh" } })), null);
  });

  test("入力が読めない・command が文字列でないときは ask に倒す", () => {
    for (const raw of ["", "not json", JSON.stringify({ tool_name: "Bash", tool_input: {} }), JSON.stringify(null)]) {
      const out = decideHookOutput(raw);
      assert.equal(out?.hookSpecificOutput?.permissionDecision, "ask", `入力 ${JSON.stringify(raw)}`);
    }
  });
});

describe("args の宣言（先行 PR の確認で使う。#504）", () => {
  const decls = [{ id: "pr-create", program: "gh", args: ["pr", "create"], argOpts: ["-R", "--repo"] }];
  const match = (c) => findCommandsMatching(c, decls);

  test("選択肢を除いた最初の語から並ぶ gh pr create だけに当たる（引数の中の並びには当てない）", () => {
    assert.equal(match("gh pr create --title x").length, 1);
    assert.equal(match("gh -R a/b pr create").length, 1);
    assert.equal(match("gh --repo a/b pr create").length, 1);
    for (const c of ["gh issue list --search pr create", "gh issue list --search 'pr create'", "gh search prs pr create", "gh pr list", "gh pr"]) {
      assert.equal(match(c).length, 0, c);
    }
  });

  test("同じコマンドを繰り返しても、語の並びが同じなら 1 つにまとめる。違えば別々に返す", () => {
    assert.equal(match("gh pr create --title a; gh pr create --title a").length, 1);
    assert.equal(match("gh pr create --title a; gh pr create --title b").length, 2);
  });

  test("当たりは語の並び（words）を持つ", () => {
    assert.deepEqual(match("gh pr create -t x")[0].words, ["gh", "pr", "create", "-t", "x"]);
  });
});

describe("人に聞くのは固定の一覧だけ（2026-12-20・#804・docs/adr/0037）", () => {
  /** 判定の結果（ask・deny・null）。`sub` が true なら、サブエージェントの呼び出し（agent_id つき）。 */
  const decision = (c, sub = false) =>
    decideHookOutput(JSON.stringify({ tool_name: "Bash", ...(sub ? { agent_id: "a1" } : {}), tool_input: { command: c } }))?.hookSpecificOutput?.permissionDecision ?? null;
  const reason = (c, sub = false) =>
    decideHookOutput(JSON.stringify({ tool_name: "Bash", ...(sub ? { agent_id: "a1" } : {}), tool_input: { command: c } }))?.hookSpecificOutput?.permissionDecisionReason;

  test("OS を落とす操作は、まとめ役でもサブエージェントでも今までどおり聞く（宣言: コマンドの位置の語）", () => {
    for (const c of [
      "reboot", "sudo reboot", "shutdown -h now", "sudo shutdown -r +1", "poweroff", "halt", "/sbin/reboot", "init 0", "sudo init 6", "telinit 0",
      "bash -c 'sudo reboot'", "bash <<'EOF'\nreboot\nEOF",
      "init", "init -t 5 0", "telinit -t 3 6", "init 1", "init S", "sudo /sbin/init q", "telinit",
      // WSL から呼べる Windows 側の停止コマンド（コマンドの位置に出たときだけ。大文字・小文字は区別しない）
      "wsl.exe --shutdown", "shutdown.exe /s /t 0", "cmd.exe /c shutdown /r", "powershell.exe Stop-Computer", "pwsh.exe -c Restart-Computer",
      "wsl --shutdown", "/mnt/c/Windows/System32/wsl.exe -t Ubuntu", "echo y | CMD.EXE /c x", "ls; wsl.exe -l",
      "wslconfig.exe /terminate Ubuntu", "wslconfig /t Ubuntu", "loginctl reboot", "kexec -e", "sudo kexec -l /boot/vmlinuz",
      // sysrq-trigger は書き込み先なので字で見る
      "echo b > /proc/sysrq-trigger", "sudo tee /proc/sysrq-trigger",
    ]) {
      assert.equal(decision(c), "ask", `まとめ役: ${c}`);
      assert.equal(decision(c, true), "ask", `サブ: ${c}`);
      assert.ok(findOsDownCommands(c).length > 0, c);
    }
  });

  test("OS を落とす操作の宣言: id は重複せず、どれも理由と program を持つ", () => {
    const seen = new Set();
    for (const g of OS_DOWN_COMMANDS) {
      assert.ok(!seen.has(g.id), g.id);
      seen.add(g.id);
      assert.ok(g.why && g.program, g.id);
    }
  });

  test("字に当たっただけの誤検知はやめる: 名前を口にするだけ・文字列の中・別のコマンド（WSL・Skill・skills ほか）は聞かない", () => {
    for (const c of [
      "echo 'shutdown'", "grep -rn reboot docs", "pnpm init-db", "git init", "cat docs/init.md", "cat wsl-notes.md", "ls cmd.exe.bak",
      // 2026-12-20: 文字列の中の語・本文の語は、コマンドの位置でなければ当てない
      "echo WSL の話", "git commit -m 'fix: WSL と cmd.exe の説明'", "grep -rn loginctl docs", "cat .claude/skills/a/SKILL.md", "ls .claude/skills", "grep -i skill docs",
      "gh pr create --title 'fix: wsl --shutdown の説明' --body x",
    ]) {
      assert.equal(decision(c), null, `まとめ役: ${c}`);
      assert.equal(decision(c, true), null, `サブ: ${c}`);
    }
  });

  test("kill: 生きているかを見る・シグナルを送る日常の形は聞かない（kill -0 ほか）。聞くのは、全プロセス・init を狙う形だけ", () => {
    for (const c of [
      "kill -0 1234", "kill -s 0 1234", "kill -n 0 1234", "kill -l", "kill -L", "kill 1234", "kill -9 1234", "kill -TERM 3251768", "kill -s TERM 1234 5678", "kill -1 1234",
      "kill -s 1 1234", "kill -n 1 1234", "while kill -0 42; do sleep 5; done", "kill $P", "/bin/kill 1234", "kill -0 -s 0 1234", "kill 10", "kill 100 200", "kill -9 10",
      "grep -c killed log", "xkill", "git commit -m 'test: kill three mutants'", "tmux kill-server", "fuser -k 5173/tcp", "npx kill-port 5173",
    ]) {
      assert.equal(decision(c), null, `まとめ役: ${c}`);
      assert.equal(decision(c, true), null, `サブ: ${c}`);
    }
    for (const c of [
      "kill 1", "kill -9 1", "kill 5 1", "kill -s KILL 1234 1", "kill -9 -1", "kill -- -1", "kill -TERM -1", "sudo kill -9 -1", "bash -c 'kill -9 -1'", "echo x; kill 1",
      // 0（プロセスグループ）・先頭の 0 を除くと 1 になる値・負の数（PR #817 の 3 回目のレビュー）
      "kill 0", "kill -9 0", "kill -s KILL 0", "kill 00", "kill 01", "kill 001", "kill -9 01", "kill -9 -1234", "kill -- -1234", "kill -TERM -5", "kill 1234 -5", "sudo kill -9 0",
      // xargs・parallel を経た kill は、後から足される対象を読めないので引数を読まずに聞く
      "xargs kill", "echo 1 | xargs kill 1234", "echo 1234 | xargs kill -9", "parallel kill ::: 1234", "echo 1234 | parallel -j2 kill",
    ]) {
      assert.equal(decision(c), "ask", `まとめ役: ${c}`);
      assert.equal(decision(c, true), "ask", `サブ: ${c}`);
    }
  });

  test("main へのマージは、まとめ役でもサブエージェントでも聞く（gh pr merge・--auto・main への直接の push）", () => {
    for (const c of [
      "gh pr merge 12 --squash", "gh pr merge 12 --auto --squash", "gh -R a/b pr merge 3", "gh --repo=a/b pr merge 3 --merge", "sudo gh pr merge 3", "bash -c 'gh pr merge 3'", "cd x && gh pr merge 3 --rebase",
      "git push origin main", "git push origin HEAD:main", "git push -f origin main", "git push --force-with-lease origin main", "git push origin +main", "git push origin feature:main",
      "git push origin refs/heads/main", "git push origin HEAD:refs/heads/main", "git push origin :main", "git -C ../wt push origin main", "git push --all origin", "git push --mirror", "cd x && git push origin main",
      // 2026-12-20 の PR #817 のレビュー: pr の後ろの -R・--repo・gh api でのマージ・heredoc で走らせる形・全部の枝を送る形（省略形・--branches・matching の `:`・glob の refspec）
      "gh pr -R o/r merge 1", "gh pr --repo=o/r merge 1", "gh pr -R o/r merge 1 --auto", "gh api -X PUT repos/o/r/pulls/1/merge", "gh api --method PUT /repos/o/r/pulls/1/merge -f merge_method=squash",
      "gh api repos/{owner}/{repo}/pulls/$N/merge -X PUT", "gh api graphql -f query='mutation { mergePullRequest(input:{pullRequestId:\"x\"}) { clientMutationId } }'",
      "gh api graphql -f query='mutation { enablePullRequestAutoMerge(input:{pullRequestId:\"x\"}) { clientMutationId } }'",
      "bash <<'EOF'\ngh pr merge 1\nEOF", "bash <<'EOF'\ngh api -X PUT repos/o/r/pulls/1/merge\nEOF",
      "git push --al", "git push --al origin", "git push --mirr", "git push --branches origin", "git push origin :", "git push origin +:", "git push origin 'refs/heads/*:refs/heads/*'", "git push origin '+refs/heads/*:refs/heads/*'", "git push origin '*:*'",
      // 値を次の語に取る全体の選択肢（git --help の一覧）をサブコマンドと読み違えない
      "git -c core.x=y push origin main", "git --git-dir .git push origin main", "git --git-dir=.git push origin main", "git --work-tree . push origin main", "git --namespace ns push origin main",
      "git --config-env a.b=HOME push origin main", "git --config-env=a.b=HOME push origin main", "git --attr-source HEAD push origin main", "git --no-pager push origin main",
      "echo main | xargs git push origin", "echo HEAD:main | xargs -n1 git push origin",
      // parallel も xargs と同じ。gh api の枝のマージ（repos/<o>/<r>/merges）・graphql の mergeBranch・createCommitOnBranch（メソッドは読まず語の一致。PR #817 の 3 回目のレビュー）
      "parallel gh pr merge ::: 817", "parallel git push origin ::: main", "echo main | parallel git push origin",
      "gh api -X POST repos/o/r/merges -f base=main -f head=feat", "gh api repos/o/r/merges --method POST -f base=main", "gh api /repos/o/r/merges -f base=main -f head=x", "gh api repos/o/r%2Fmerges",
      "gh api graphql -f query='mutation { mergeBranch(input:{repositoryId:\"x\",base:\"main\",head:\"y\"}) { clientMutationId } }'",
      "gh api graphql -f query='mutation { createCommitOnBranch(input:{}) { commit { oid } } }'", "sudo gh api -X POST repos/o/r/merges", "bash -c 'gh api -X POST repos/o/r/merges'",
    ]) {
      assert.equal(decision(c), "ask", `まとめ役: ${c}`);
      assert.equal(decision(c, true), "ask", `サブ: ${c}`);
      assert.ok(findMergeCommands(c).length > 0, c);
    }
    assert.match(reason("gh pr merge 3"), /main へのマージは利用者の確かめの後/);
    assert.match(reason("git push origin main", true), /main へのマージは利用者の確かめの後/);
  });

  test("OS を落とす操作の足し: killall5・pkill・killall は、引数を読まずに全部聞く（旗の読み分けは穴が 3 回以上出たので、許可リスト側へ倒した。PR #817 の 2 回目のレビュー）", () => {
    for (const c of [
      "killall5", "sudo killall5 -9", "pkill node", "pkill -f vite", "pkill -9 node", "killall node", "pkill -u vscode", "pkill -U 1000", "pkill -9u vscode", "pkill -v -f vite", "pkill -v node",
      "pkill --inverse node", "pkill -fv vite", "pkill -Uvscode", "pkill -9U1000", "pkill -Acu vscode", "pkill -Fu x", "pkill -fxU1000 y", "pkill -ev node", "pkill --euid vscode", "pkill --uid=1000",
      "killall -u vscode", "killall --user vscode", "killall -Iu vscode", "killall -r .", "pkill .", "pkill ''", "pkill '.*'", "pkill '[a-z]*'", "pkill -f .", "pkill -USR1 node", "pkill -HUP node",
      "killall -SIGUSR1 node", "killall -s KILL vite", "sudo pkill node", "/usr/bin/pkill node", "bash -c 'pkill node'", "echo node | xargs pkill", "ls && pkill -f vite", "env X=1 killall node",
      // skill（procps の旧い信号送り）も pkill と同じに全部聞く。parallel を経た形も（PR #817 の 3 回目のレビュー）
      "skill -KILL -u vscode", "skill node", "skill -9 -t pts/1", "sudo skill -KILL node", "/usr/bin/skill node", "bash -c 'skill -u x'", "echo node | xargs skill",
      "parallel pkill ::: node", "parallel reboot ::: 1", "parallel shutdown ::: now", "echo node | parallel killall",
    ]) {
      assert.equal(decision(c), "ask", `まとめ役: ${c}`);
      assert.equal(decision(c, true), "ask", `サブ: ${c}`);
      assert.ok(findOsDownCommands(c).length > 0, c);
    }
    // 名前が文字列に出るだけ・別のコマンドは聞かない
    for (const c of ["echo pkill -u x", "grep killall5 docs", "grep -rn pkill docs", "git commit -m 'fix: pkill node の説明'", "ls pkill.log", "tmux kill-server", "fuser -k 5173/tcp", "kill -9 1234", "echo skill", "grep -rn skill docs", "ls .claude/skills"]) {
      assert.equal(decision(c), null, `まとめ役: ${c}`);
    }
  });

  test("push していないコミットを落とす・他人の枝の履歴を書き換える操作は、まとめ役でもサブエージェントでも聞く（AGENTS.md の (a)）", () => {
    for (const c of [
      // git reset --hard <HEAD 以外>
      "git reset --hard HEAD~1", "git reset --hard HEAD~3", "git reset --hard origin/main", "git reset --hard abc1234", "git reset --hard HEAD^", "git reset -q --hard origin/main", "git reset --hard -q origin/main",
      "git reset --har origin/main", "git -C ../wt reset --hard HEAD~1", "cd x && git reset --hard origin/main", "sudo git reset --hard HEAD~2",
      // リモートの履歴の書き換え（force push）
      "git push -f", "git push -f origin feature/x", "git push --force origin feature/x", "git push --force-with-lease origin feature/x", "git push --force-with-lease=feature/x:abc origin feature/x",
      "git push --force-if-includes origin x", "git push origin +feature/x", "git push origin +HEAD:feature/x", "git push -fu origin x", "git push --forc origin x", "git -C ../wt push -f",
      // xargs は標準入力から後ろの引数を足すので、何が渡るか読めない（2026-12-21・PR #817 の 2 回目のレビュー）
      "echo --hard origin/main | xargs git reset", "echo --hard | xargs git reset", "echo -f | xargs git push origin feature/x", "xargs -n1 git push",
      "parallel git push -f ::: origin", "parallel git reset --hard ::: HEAD~3", "echo -f | parallel git push origin feature/x",
      // リモートの枝の削除
      "git push origin --delete feature/x", "git push --delete origin feature/x", "git push -d origin feature/x", "git push origin :feature/x", "git push origin :refs/heads/feature/x", "git push --prune origin", "git push --dele origin x",
      "gh api -X DELETE repos/o/r/git/refs/heads/feature/x", "gh api --method DELETE repos/o/r/git/refs/heads/feature/x", "gh api --method=DELETE repos/o/r/git/refs/heads/feature/x", "gh api -XDELETE repos/o/r/git/refs/heads/x",
      "gh api -X delete repos/o/r/git/refs/heads/x",
      // 枝の強制の書き換え（PATCH）と graphql の deleteRef・updateRef・updateRefs（2026-12-21・PR #817 の 2 回目のレビュー）
      "gh api -X PATCH repos/o/r/git/refs/heads/main -F force=true -f sha=abc", "gh api --method PATCH repos/o/r/git/refs/heads/feat -F force=true -f sha=abc", "gh api --method=PATCH repos/o/r/git/refs/heads/x -f sha=abc",
      "gh api -XPATCH repos/o/r/git/refs/heads/x -f sha=abc", "gh api -X patch repos/o/r/git/refs/heads/x -f sha=abc",
      // メソッドの旗の形・エンコードしたパス・heads 以外の ref（タグ）も
      "gh api -X=PATCH repos/o/r/git/refs/heads/x -f sha=abc", "gh api --method=patch repos/o/r/git/refs/heads/x -f sha=abc", "gh api -X=DELETE repos/o/r/git/refs/heads/x",
      "gh api -X PATCH repos/o/r/git%2Frefs%2Fheads%2Fx -f sha=abc", "gh api -X DELETE repos/o/r/git%2frefs/heads/x", "gh api -X DELETE repos/o/r/git/refs/tags/v1", "gh api -X PATCH repos/o/r/git/refs/tags/v1 -f sha=abc",
      // メソッドは読まない: ref を指す形は、GET でも旗の形が何でも聞く（旗の読み分けは穴が 3 回以上出たので許可リスト側へ倒した。2026-12-21）
      "gh api repos/o/r/git/refs/heads/feature", "gh api -X GET repos/o/r/git/refs/tags/v1", "gh api repos/o/r/git/refs/heads/x --method=PaTcH -f sha=abc", "gh api -X 'PATCH' repos/o/r/git/refs/heads/x", "gh api repos/o/r/GIT/REFS/heads/x",
      "gh api -XDELETE repos/o/r/git%2Frefs%2Fheads%2Fx", "gh api repos/o/r/git%2FRefs/heads/x -f sha=abc", "gh api repos/o/r/git/refs/heads/x --input body.json", "sudo gh api -X PATCH repos/o/r/git/refs/heads/x", "bash -c 'gh api -X PATCH repos/o/r/git/refs/heads/x'",
      "gh api graphql -f query='mutation { deleteRef(input:{refId:\"x\"}) { clientMutationId } }'", "gh api graphql -f query='mutation { updateRef(input:{refId:\"x\",oid:\"y\",force:true}) { clientMutationId } }'",
      "gh api graphql -f query='mutation { updateRefs(input:{repositoryId:\"x\",refUpdates:[]}) { clientMutationId } }'",
    ]) {
      assert.equal(decision(c), "ask", `まとめ役: ${c}`);
      assert.equal(decision(c, true), "ask", `サブ: ${c}`);
      assert.ok(findHistoryCommands(c).length > 0, c);
    }
    assert.match(reason("git reset --hard origin/main"), /push していないコミット・他人の枝の履歴を失わせうる操作/);
  });

  test("履歴を失わせる操作の足しの反対側: HEAD のままの reset --hard・soft・通常の push・ref の削除でない gh api は聞かない（消す側の確かめは未コミットの変更の判定）", () => {
    for (const c of [
      "git reset --hard", "git reset --hard HEAD", "git reset --hard @", "git reset --hard -q", "git reset --soft HEAD~1", "git reset --mixed origin/main", "git reset HEAD~1", "git reset -q HEAD a.ts", "git reset --hard -- a.ts",
      "git push", "git push origin HEAD", "git push -u origin feature/x", "git push origin feature/x", "git push --tags", "git push --dry-run origin x", "git push --follow-tags origin x", "git push origin main-fix", "git push origin feature:feature",
      "git branch -D feature/x", "git branch -f feature HEAD~5", "gh pr close 3", "gh pr close 3 --delete-branch", "tmux kill-server", "fuser -k 3000/tcp",
      "gh api -X DELETE repos/o/r/issues/comments/3", "gh api -X PATCH repos/o/r/issues/comments/3 -f body=x",
      "git commit -m 'git push --force と git reset --hard origin/main の説明'", "grep -rn 'push --delete' docs", "echo git reset --hard HEAD~1",
      "git commit -m \"$(cat <<'EOF'\nfix: git push --force と reset --hard HEAD~1 と gh api -X DELETE …/git/refs/heads/x の説明\nEOF\n)\"",
    ]) {
      assert.equal(decision(c), null, `まとめ役: ${c}`);
      assert.equal(decision(c, true), null, `サブ: ${c}`);
    }
  });

  test("残余（ADR 0037 の追記に名指しで書く）: $(…)・変数を宛先にした push は見ない。-f などの選択肢そのものは読める", () => {
    for (const c of ["git push origin $(echo +feature)", "git push $F origin", "git push origin ${B}", "git push origin $B"]) assert.equal(decision(c), null, c);
    assert.equal(decision("git push -f origin $B"), "ask");
  });

  test("履歴を失わせる操作の宣言: id は重複せず、どれも理由と program を持つ。入口の判定にまとめた形（decideHookOutput）にも入る", () => {
    const seen = new Set();
    for (const g of HISTORY_COMMANDS) {
      assert.ok(!seen.has(g.id), g.id);
      seen.add(g.id);
      assert.ok(g.why && g.program, g.id);
    }
    assert.equal(decideHistoryOutput(JSON.stringify({ tool_name: "Bash", tool_input: { command: "git push -f" } }))?.hookSpecificOutput?.permissionDecision, "ask");
    assert.equal(decideHistoryOutput(JSON.stringify({ tool_name: "Read", tool_input: {} })), null);
    assert.equal(decideHistoryOutput("not json"), null);
  });

  test("heredoc で走らせる gh pr merge・gh api は、本文を読んで聞く。データの heredoc（git commit・gh pr create の本文）は文章として隠す", () => {
    for (const c of ["bash <<'EOF'\ngh pr merge 1\nEOF", "sh <<EOF\ngh api -X PUT repos/o/r/pulls/1/merge\nEOF", "bash <<'EOF'\ngit push -f origin x\nEOF", "bash <<'EOF'\ngh api graphql -f query='mutation { mergePullRequest(input:{}) { x } }'\nEOF"]) {
      assert.equal(decision(c), "ask", c);
    }
    assert.ok(findMergeCommands("bash <<'EOF'\ngh pr merge 1\nEOF").length > 0);
    assert.deepEqual(findMergeCommands("gh pr create --title x --body \"$(cat <<'EOF'\ngh pr merge の話\nEOF\n)\""), []);
  });

  test("main へのマージの宣言: id は重複せず、どれも理由と program を持つ", () => {
    const seen = new Set();
    for (const g of MERGE_COMMANDS) {
      assert.ok(!seen.has(g.id), g.id);
      seen.add(g.id);
      assert.ok(g.why && g.program, g.id);
    }
  });

  test("main 以外への push・マージでない gh は聞かない（push はまとめ役が行う、は文書の規則でフックは見ない）", () => {
    for (const c of [
      "git push origin fix/804-x", "git push -u origin chore/804-hook-ask-list", "git push origin main-fix", "git push origin mainline", "git push origin HEAD:fix/x", "git push",
      "git push origin", "git push-helper main", "gh pr view 3", "gh pr list", "gh pr create --title x", "gh pr close 3", "gh pr review 3 --approve",
      "gh api repos/o/r/pulls/3", "gh api repos/o/r/pulls/3/files", "gh api -X PUT repos/o/r/issues/3/labels", "grep 'gh pr merge' docs/a.md", "echo git push origin main", "git commit -m 'merge: gh pr merge の話'",
      "git commit -m \"$(cat <<'EOF'\nfeat: x\n\ngh pr merge と git push origin main の説明\nEOF\n)\"",
      "gh pr create --title x --body \"$(cat <<'EOF'\ngh pr merge の話\nEOF\n)\"",
    ]) {
      assert.equal(decision(c), null, `まとめ役: ${c}`);
      assert.equal(decision(c, true), null, `サブ: ${c}`);
    }
  });

  test("サブエージェントだけの宣言はやめた: 枝の切り替え・reset・worktree・branch・push・kill 系・tmux・gh の書き込みは、サブエージェントでも聞かない", () => {
    for (const c of [
      "git push origin HEAD", "git -C ../wt push --force-with-lease-x", "cd x && git -c core.x=y push", "gh pr close 3", "git switch main", "git checkout main", "git checkout -b new",
      "git reset --hard", "git reset --hard HEAD", "git worktree remove ../wt", "git -C ../wt checkout main", "git -C ../wt reset --soft HEAD~1", "git -C ../wt worktree add -b fix/x ../x origin/main",
      "git branch -D other", "git branch -f other HEAD", "npx kill-port 5173", "pnpm dlx kill-port 5173", "tmux kill-session -t x", "tmux send-keys -t dev C-c", "tmux respawn-pane -k -t dev",
      "gh api repos/o/r/issues -f title=x", "gh api -X DELETE repos/o/r/issues/comments/3", "gh pr review 3 --request-changes",
      // 読み切れない形（変数・別名・入れ子）も、字面だけでは聞かない
      'eval "$(echo git push)"', "a=push; git $a origin", "G=git; $G push", "echo 'git push' | bash", "git $(echo push) origin",
    ]) {
      assert.equal(decision(c, true), null, `サブ: ${c}`);
    }
  });

  test("サブエージェントでもまとめ役でも、本番デプロイの判定が先（理由は本番デプロイ）", () => {
    assert.match(reason("systemctl restart x; git push origin main", true), /本番デプロイ/);
    assert.match(reason("systemctl restart x; gh pr merge 3"), /本番デプロイ/);
  });
});

describe("部品の試験: 読むだけ・記録するだけ・heredoc・引用（未コミットの変更を消す git の判定が使う。#578・#804）", () => {
  test("tame の穴（4 回目のレビュー）: ヒアドキュメントの終端の後ろのコマンド・gh api の書き込み・git の全体の選択肢と書き込み・sed の e/w/-f は「読むだけ」に数えない", () => {
    for (const c of [
      "cat <<EOF > f\nbody\nEOF\ngit push", "cat <<'EOF'\nx\nEOF\ngit push origin x", "cat <<EOF\nunterminated\ngit push",
      "echo \"a << b\"\ngit push origin x", "git commit -m \"$(cat <<'EOF'\nx\nEOF\n)\" && git push",
      "gh api -X PUT repos/o/r/pulls/3/merge", "gh api repos/o/r/pulls/3/merge -X PUT", "gh api --method PUT repos/o/r/pulls/3/merge", "gh api -XPUT repos/o/r/pulls/3/merge",
      "gh api repos/o/r/pulls/3/merge -f merge_method=squash", "gh api graphql -F query=@q.graphql", "gh api x --input body.json", "gh pr merge 3", "gh -R a/b pr close 3", "gh api graphql", "gh api graphql --jq .data", "gh api graphql --paginate",
      "gh repo delete x", "gh workflow run x.yml", "gh alias set x 'pr merge'",
      "git -c core.sshCommand=x log", "git config push.default simple", "git apply x.patch", "git --no-pager log",
      // 2026-12-16 の追記: -C は 1 つだけ読む。2 つ目の -C・-C の後ろの全体の選択肢は読み切れない
      "git -C a -C b log", "git -C a -c core.pager=x log",
      // 5 回目: 引用符・コメントの中の << を本文の始まりと拾い、続く行を隠す形（飛ばしたテキストに危ない操作の名前があれば読めない）
      "echo \"<<EOF\"\ngit stash\nEOF", "# <<EOF\ngit checkout -- .\nEOF", "echo '<<EOF'\ngit push origin x\nEOF",
      // gh の短い選択肢の束・未知の選択肢
      "gh api -XPUT repos/o/r/pulls/3/merge", "gh api -fmerge_method=squash repos/o/r/pulls/3/merge", "gh pr view 3 -Ra/b", "gh pr view 3 --unknown-flag", "gh pr list -vS x", "gh issue list --merge-it",
      "sed -n 'w out.txt' f.md", "sed -i s/push/x/ f.md", "sed -f script.sed f.md", "sed 's/push/x/e' f.md", "sed -n '1e git push' f.md", "sed 's/a/b/' f.md", "sed --expression=p f.md",
    ]) assert.equal(isTameCommand(c), false, c);
    // 協力的なエージェントが書く、読む・印字する形は通す
    for (const c of ["gh api repos/o/r/pulls/3", "gh api -X GET repos/o/r/pulls", "gh api --method=GET repos/o/r/pulls", "gh pr view 3 --json state", "gh pr list --search 'close merge'",
      "gh -R a/b pr create --title x", "gh issue comment 5 --body 'closed by push'", "sed -n '1,5p' push.md", "sed -n '/kill/p' f.md", "sed -n '$p' f.md",
      "git fetch origin && git log --oneline origin/main..HEAD", "cat <<EOF > f\nbody about push\nEOF", "git commit -m \"$(cat <<'EOF'\nfix: push\nEOF\n)\"",
      // 2026-12-16 の追記（前は読み切れないとしていた）: 先頭の `git -C <dir>` を 1 つ読む。読む・記録するかは場所に依らない
      "git -C ../wt log --grep=push", "git -C ../wt commit -q -m 'restore the reset'", "git -C ../wt grep -n kill -- src"]) assert.equal(isTameCommand(c), true, c);
  });

  test("I2: 本文を隠すのは決まった形（git commit -m / gh pr|issue … --body の \"$(cat <<'TAG' … TAG\n)\"）だけ。ほかの heredoc は本文に危ない操作の名前があれば tame でない", () => {
    for (const c of [
      "git add scripts && git commit -m \"$(cat <<'EOF'\nfix: git checkout の判定を直す\n\n- git reset --hard の省略形\nEOF\n)\"",
      "git commit -m \"$(cat <<'EOF'\nfix: git push の判定\nEOF\n)\"",
      "gh pr create --title x --body \"$(cat <<'EOF'\n## 概要\ngit push と git stash を止める。gh pr merge も\nEOF\n)\"",
      "gh issue comment 3 --body \"$(cat <<'MSG'\ngit worktree remove と kill の話\nMSG\n)\"",
    ]) assert.equal(isTameCommand(c), true, c);
    for (const c of [
      "bash <<EOF\ngit push origin x\nEOF", "sh <<'EOF'\ngit stash\nEOF", "cat <<'EOF' | sh\ngit push\nEOF",
      "git commit -m \"$(cat <<-'EOF'\n\tgit stash の説明\n\tEOF\n)\"",
      "gh issue comment 3 --body \"$(cat <<\"EOF\"\ngit worktree remove と kill の話\nEOF\n)\"",
      "git commit -m \"$(cat <<EOF\nfix: $(git push) だ git push\nEOF\n)\"", "git commit -m \"$(cat <<EOF\n`git stash` git push\nEOF\n)\"",
      "echo \"<<EOF\"\ngit stash\nEOF", "# <<EOF\ngit checkout -- .\nEOF", "ssh host <<'EOF'\ngit push\nEOF", "cat <<'EOF'\nx\nEOF\ngit push",
      // 自動レビュー: 引用符・コメントの中の $(cat <<EOF
      "echo '$(cat <<EOF'\ngit push\nEOF", "# $(cat <<EOF\ngit stash\nEOF", "echo \"$(cat <<'EOF'\ngit push\nEOF\n)\"",
      // 終端の次の行が )" でない
      "git commit -m \"$(cat <<'EOF'\ngit push\nEOF\n", "git commit -m \"$(cat <<'EOF'\ngit push\nEOF\nx)\"",
    ]) assert.equal(isTameCommand(c), false, c);
  });

  test("I2 対照: 固定の入力（履歴に頼らない。$'…'・git の語・日本語を含む）と、このリポジトリの直近のコミットメッセージを heredoc の本文にした git commit は、聞かれない", () => {
    const asCommit = (m) => `git add -A && git commit -m "$(cat <<'EOF'\n${m}\nEOF\n)"`;
    // 固定の入力は必ず流れる（履歴が引けなくても。以前は maxBuffer の超過で履歴の取得が例外になり、黙って何も見ずに通っていた）
    const fixed = [
      "fix(scripts): $'…' を含む文字列は lex の結果を信じず fail closed にする（#578）\n\n- git push と git reset --hard の説明\n- echo $'\\n' と grep \"main$\"",
      "docs: git checkout -- file で戻す形と git stash の説明\n\n- `git branch -D` は聞く",
      "feat: 通常のコミット",
    ];
    for (const m of fixed) {
      assert.equal(isTameCommand(asCommit(m)), true, m.slice(0, 60));
      assert.equal(isTameCommand(asCommit(m)), true, m.slice(0, 60));
    }
    let inRepo = true;
    try {
      execFileSync("git", ["rev-parse", "--is-inside-work-tree"], { stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      inRepo = false; // git の履歴が無い環境（アーカイブの展開先）では履歴の部分だけ見ない
    }
    if (!inRepo) return;
    // 履歴が引けるのに引けなかったら、黙って通さず落とす（maxBuffer は十分に大きくする）
    const log = execFileSync("git", ["log", "-n", "400", "--format=%B%x1e"], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    const messages = log.split("\x1e").map((m) => m.trim()).filter((m) => m !== "" && !m.split("\n").includes("EOF"));
    assert.ok(messages.length > 0, "履歴が空");
    for (const m of messages) assert.equal(isTameCommand(asCommit(m)), true, m.slice(0, 120));
  });

  test("7 回目: heredoc の行の .* に区切り・コメント・引用符を含められない／終端の後ろに別のコマンドがあれば tame でない", () => {
    for (const c of [
      "git commit -m x; git push && echo \"$(cat <<'EOF'\nx\nEOF\n)\"".replace('echo "$(','git commit --message "$('),
      "git commit -m x # y -m \"$(cat <<'EOF'\ngit push\nEOF\n)\"", "git commit -m 'a \"$(cat <<'EOF'\ngit push\nEOF\n)\"",
      "git commit -m $(echo) | tee -m \"$(cat <<'EOF'\ngit push\nEOF\n)\"",
      "git commit -m \"$(cat <<'EOF'\ngit push\nEOF\n)\" && git push", "git commit -m \"$(cat <<'EOF'\ngit push\nEOF\n)\"\ngit push",
      "git commit -m \"$(cat <<'EOF'\ngit push\nEOF\n)\" # x\n",
      // 行の可変部が単一引用符・コメントを含む（形を広げない。読めない形は聞く側に倒す）
      "git commit -m \"a\" --author='b' -m \"$(cat <<'EOF'\ngit push\nEOF\n)\"", "git commit -m a --author=b # c -m \"$(cat <<'EOF'\ngit push\nEOF\n)\"\n", "gh pr create --body-file x -m; git push; echo --body \"$(cat <<'EOF'\ngit push\nEOF\n)\"",
    ]) assert.equal(isTameCommand(c), false, c);
    // 題などの引用符つきの文字列は、対の中なら許す
    assert.equal(isTameCommand("gh pr create --title \"feat: x（#9）\" --body \"$(cat <<'EOF'\ngit push する\nEOF\n)\"\n"), true);
  });

  test("7 回目: --output（ファイルへ書く）は git のどの下位コマンドでも tame でない。reflog・stash show は既知の読む選択肢だけ", () => {
    for (const c of [
      "git reflog --output=x", "git reflog show --output x", "git stash show --output=x", "git log --output=x", "git diff --output x", "git show --outp=x", "git status --output=x", "git branch --output=x", "git add --output=x f",
      "git reflog expire --all", "git reflog --expire=now", "git reflog show --unknown", "git stash list --output=x", "git stash show --unknown", "git stash show -p --exec x", "git reflog -d HEAD", "git reflog drop", "git reflog list", "git reflog foo", "git reflog HEAD", "git reflog delete x", "git reflog show foo bar --exec x",
    ]) assert.equal(isTameCommand(c), false, c);
    for (const c of ["git reflog", "git reflog show HEAD", "git reflog -n 5", "git reflog --date=iso", "git reflog show --oneline", "git stash list", "git stash list --oneline", "git stash show", "git stash show -p stash@{0}".replace("stash@{0}", "'stash@{0}'"), "git stash show --stat"]) assert.equal(isTameCommand(c), true, c);
  });


  test("コードレビュー 10: 危ない操作の名前の一覧は 1 か所の定数から作る。discard の候補を広げた分（rm・mv・checkout-index ほか）も含む", () => {
    for (const c of ["git push", "gh pr merge 3"]) assert.equal(mentionsGuardedOperation(c), true, c);
    for (const c of ["git stash", "git restore a", "git rm -f a", "git mv -f a b", "git checkout-index -f -a", "git read-tree --reset -u HEAD", "git submodule update --force", "git worktree remove -f x"]) assert.equal(mentionsDiscardOperation(c), true, c);
    for (const c of ["git status", "git commit -m x", "git log", "echo hi", "grep -rn pushed docs"]) {
      assert.equal(mentionsDiscardOperation(c), false, c);
      assert.equal(mentionsGuardedOperation(c), false, c);
    }
    assert.equal(mentionsGuardedOperation("git rm -f a"), true);
    // kill は固定の一覧に入らないので、名前の一覧にも無い（2026-12-20・#804）
    assert.equal(mentionsGuardedOperation("kill 1"), false);
  });




  test("自動レビュー: 行の継続（行末の \\）の次の行に cat > f <<'TAG' を置いても、継続された 1 つのコマンドの heredoc をデータとみなさない", () => {
    for (const c of ["echo x \\\ncat > f <<'EOF'\ngit push\nEOF", "git commit -m x \\\ncat >> f <<'EOF'\ngit branch -D a\nEOF"]) {
      assert.equal(isTameCommand(c), false, c);
      assert.equal(isTameCommand(c), false, c);
    }
    assert.equal(isTameCommand("echo x\ncat > f <<'EOF'\ngit branch -a\nEOF"), true);
  });


  test("再レビュー M-1: cat > <パス> <<'TAG' の本文は、引用符つきの終端なら文章。終端の後ろの行は別のコマンドとして判定する", () => {
    for (const c of ["cat > /tmp/notes.md <<'EOF'\nuse git branch -a here\nEOF", "cat >> notes.md <<'EOF'\nran gh pr view; the review found nothing\nEOF", "cat > notes.md << 'EOF'\ngit push と kill の話\nEOF", "cat <<'EOF' > notes.md\ngit branch -D の話\nEOF", "mkdir -p /tmp/x && cat > /tmp/x/r.md <<'EOF'\ngit push しない\nEOF", "cat >> a.md <<'EOF'\ngit push\nEOF\n"]) {
      assert.equal(isTameCommand(c), true, c);
    }
    for (const c of [
      "cat > notes.md <<'EOF'\nx\nEOF\ngit push origin x", "cat > notes.md <<EOF\ngit push $(git push)\nEOF", "cat > \"$F\" <<'EOF'\ngit push\nEOF", "cat > a.md; git push <<'EOF'\ngit push\nEOF", "cat | sh <<'EOF'\ngit push\nEOF", "cat > a.md <<'EOF' && git push\nx\nEOF",
    ]) assert.equal(isTameCommand(c), false, c);
  });


  test("再々レビュー M-1: cat の heredoc の本文を隠すのは、終端の後ろに何も続かないときだけ。書いたスクリプトを同じコマンドで走らせる形は隠さない", () => {
    for (const c of [
      "cat > /tmp/x.sh <<'EOF'\ngit push origin x\nEOF\nbash /tmp/x.sh", "cat > /tmp/x.sh <<'EOF'\ngit branch -D a\nEOF\nsh /tmp/x.sh", "mkdir -p /tmp/x && cat > /tmp/x/r.sh <<'EOF'\nkill 1\nEOF\nbash /tmp/x/r.sh",
      "cat > notes.md <<'EOF'\ngit push と kill の話\nEOF\nls", "cat <<'EOF' > x.sh\ngit push\nEOF\nbash x.sh",
    ]) assert.equal(isTameCommand(c), false, c);
  });

  test("再々レビュー M-5: 日常の書き方（<< の後ろの空白・リダイレクトが後ろ・mkdir -p … &&）の cat の heredoc も、後ろに何も続かなければ通る。git branch の値を取る選択肢（--format <値>・--column・--abbrev）も", () => {
    for (const c of [
      "cat > f << 'EOF'\nuse git branch -a here\nEOF", "cat <<'EOF' > f\nuse git branch -a here\nEOF", "cat << 'EOF' >> f\ngit push の話\nEOF", "mkdir -p /tmp/a/b && cat > /tmp/a/b/f <<'EOF'\ngit reset の話\nEOF",
    ]) assert.equal(isTameCommand(c), true, c);
    // 形を広げすぎない: 引用符つきでない終端・コマンド置換のパス・パイプ・別のコマンドとの連結
    for (const c of [
      "cat > f << EOF\ngit push $(git push)\nEOF", "cat <<'EOF' | sh\ngit push\nEOF", "mkdir -p /tmp/x; cat > f <<'EOF'\ngit push\nEOF", "cat <<'EOF' > $F\ngit push\nEOF", "git branch --format '%(refname)' -D x",
    ]) assert.equal(isTameCommand(c), false, c);
  });

  test("再々レビュー（コメント 4）: 引用符の中の区切り文字（| ; &&）の後ろの kill・checkout などを、別のコマンドと読み直さない。引用符の外の区切りは聞く", () => {
    for (const c of [
      'grep -E "kill|pkill" notes.md', 'grep -rn "git push; git reset" docs', 'git commit -m "fix: reset; kill the timer"', 'git commit -m "fix: branch && checkout の説明"', 'git log --grep="push|reset" --oneline',
      // 受け皿より前で除く形（git branch）と組み合わせても、残りの引用符は保たれる
      'git branch --show-current && grep -E "kill|pkill" notes.md'
    ]) assert.equal(isTameCommand(c), true, c);
    for (const c of ['grep -rn "x" docs; git push origin x', 'git commit -m "fix: x" && git push', 'git branch --show-current && git push', 'git branch --show-current; kill 1', 'echo "a|b" | git push'])
      assert.equal(isTameCommand(c), false, c);
  });

  test("自動レビュー（$'…'）: lex が読めない ANSI-C の引用（$'・$\"）は、前の文字を問わずどこかに 1 つでもあれば信じない。操作の名前があれば聞く", () => {
    const bad = [
      "echo $'\\'' ; git push ; echo $'\\''", "git branch --show-current && echo $'\\'' ; git push ; echo $'\\''", "echo $\"x\" ; git push", "fuser 5173/tcp && echo $'\\'' ; kill 1 ; echo $'\\''",
      // 語の途中（直前が普通の文字）
      "echo x$'\\'' ; git push ; echo x$'\\''", "git branch --show-current && echo a$'\\'' ; git push ; echo b$'\\''", "echo main$\"x\" ; git push",
      "git push $'origin' HEAD", "echo $'x' ; git push", "grep $'\\t' file; git checkout main",
    ];
    for (const c of bad) assert.equal(isTameCommand(c), false, c);
    // 行の継続（$ と引用符の間の \\ と改行）、継続と heredoc の組み合わせ
    for (const c of [
      "echo $\\\n'\\'' ; git push ; echo $'\\''", "git branch --show-current && echo $\\\n'\\'' ; git push ; echo $'\\''", "echo $\\\r\n\"x\" ; git push", "echo $\\\n'\\'' ; git push ; echo $\\\n'\\''",
      "git branch --show-current && echo $\\\n'\\'' ; git push ; echo $\\\n'\\''", "echo x \\\ncat > f <<'EOF'\nbody\nEOF\necho $'\\'' ; git push ; echo $'\\''", "git commit -m \"$(cat <<'EOF'\nfix: x\nEOF\n)\" && echo x$\\\n'\\'' ; git push ; echo $'\\''",
    ]) {
      assert.equal(isTameCommand(c), false, c);
      assert.equal(isTameCommand(c), false, c);
    }
    for (const c of ["echo $'a'", "grep $'x' f", "git commit -m $'fix'", "echo x$'a'"]) assert.equal(isTameCommand(c), false, c);
    // 引用符の**中**の `$` に続く引用符（正規表現の行末の錨）は ANSI-C の引用ではないので聞かない（2026-11-12 の利用者の決定。bash でも引用にならない）
    for (const c of ['git branch -a | grep "main$"', "git log --oneline | grep -E 'reset$'", 'git status --short | grep -E "^ M.*checkout\\.mjs$"', 'echo "cost: 5$" && git stash list', "git branch -a | grep 'main[$]'"]) {
      assert.equal(hasUnreadableQuote(c), false, c);
      assert.equal(isTameCommand(c), true, c);
    }
    // 引用符の中の錨でも、引用符の外に危ない操作が続けば聞く
    assert.equal(isTameCommand('git branch -a | grep "main$" ; git push'), false);
    // 二重引用符の中の `$(…)` は外と同じ規則なので、その中の `$'…'` は読めない引用
    for (const c of ['echo "$(echo $\'x\')" ; git push', "echo \"`echo $'x'`\" ; git push"]) {
      assert.equal(hasUnreadableQuote(c), true, c);
      assert.equal(isTameCommand(c), false, c);
    }
    // 引用の状態をたどれない形は、どこかに 1 つでもあれば読めない側へ倒す（コメントの中の ' ・取り除けない heredoc・${…}・閉じない引用符）
    for (const c of [
      "# don't\necho $'\\'' ; git push ; echo $'\\''",
      "cat <<EOF\ndon't\nEOF\necho $'\\'' ; git push ; echo $'\\''",
      "echo ${x:-$'\\''} ; git push",
      "echo \"main$\" '",
    ]) {
      assert.equal(hasUnreadableQuote(c), true, c);
    }
    assert.equal(isTameCommand("# don't\necho $'\\'' ; git push ; echo $'\\''"), false);
    // コメントの中の ' で状態がずれても、最後に釣り合ってしまう形（コメントを読み飛ばさないと $'x' が引用符の中と読まれ、すり抜ける）
    // コメントの末尾の \ は行の継続にならない（bash は改行でコメントを終える）。先につなぐと、次の行がコメントに飲まれて読み飛ばされる
    for (const c of ["# x\\\necho $'\\'' ; git push ; echo $'\\''", "ls # x\\\necho $'x' ; git push", "# x\\\r\necho $'x' ; git push"]) {
      assert.equal(hasUnreadableQuote(c), true, c);
      assert.equal(isTameCommand(c), false, c);
    }
    // 二重引用符の中・外の \ と改行は継続（守られる 1 字）。$ と引用符の間の継続も見つける
    for (const c of ["echo \"a\\\nb\" ; echo $'x' ; git push", "echo $\\\n'x' ; git push"]) assert.equal(hasUnreadableQuote(c), true, c);
    assert.equal(hasUnreadableQuote("echo \"main$\\\n\" | grep x"), false);
    // 行の継続のすぐ後の # は語の途中（bash は継続をつないで a#… と読む）。コメントと読むと次の $'…' を見落とす
    for (const c of ["echo a\\\n#$'\\'' ; git push ; echo $'\\''", "echo a\\\r\n#$'x' ; git push"]) {
      assert.equal(hasUnreadableQuote(c), true, c);
      assert.equal(isTameCommand(c), false, c);
    }
    // 二重引用符の中で $ と ( の間に継続を挟んでも置換（その中の $'…' は読めない引用）
    for (const c of ["echo \"$\\\n(echo $'x')\" ; git push"]) {
      assert.equal(hasUnreadableQuote(c), true, c);
      assert.equal(isTameCommand(c), false, c);
    }
    // 置換・バッククォートの閉じの直後の # は語の途中（コメントと読むと次の $'…' を見落とす）
    for (const c of ["echo $(true)#$'\\'' ; git push ; echo $'\\''", "echo `true`#$'\\'' ; git push ; echo $'\\''"]) {
      assert.equal(hasUnreadableQuote(c), true, c);
      assert.equal(isTameCommand(c), false, c);
    }
    // CR を含む文字列は、継続とコメントの境が食い違いうるので、たどらずに読めない側へ倒す
    for (const c of ["echo a\\\r#\n$'x' ; git push", "ls \\\r\n# x\necho $'x' ; git push"]) assert.equal(hasUnreadableQuote(c), true, c);
    // bash は \<CR> を継続にしない（LF で行が終わり、次の行の # はコメント）。継続と読むと、コメントの ' で状態がずれて釣り合い、次の $'…' を見落とす
    const crSkew = "echo a\\\r\n# don't\necho $'x' ; git push # '";
    assert.equal(hasUnreadableQuote(crSkew), true);
    assert.equal(isTameCommand(crSkew), false);
    // bash との差分テスト（目印 $'\x41' を echo で確かめた）で見つかった食い違いの 3 つの型は、たどらずに読めない側へ倒す
    for (const c of [
      "echo `echo \\$'\\x41'`", "echo \"`echo \\$'\\x41'`\"", // 型 A: バッククォートの中の \（bash は先に \$ を外す）
      "echo \"$(case x in x) echo $'\\x41';; esac)\"", "echo \"$(case x in x|y) echo $'\\x41';; esac)\"", // 型 B: 置換の中の case のパターンの )
      "echo `echo hi #` $'\\x41'\necho `echo #`", // 型 C: バッククォートの中のコメント（閉じのバッククォートで終わる）
    ]) {
      assert.equal(unquotedDollarQuote(c), null, c);
      assert.equal(hasUnreadableQuote(c), true, c);
    }
    // バッククォートを開いた直後の # もコメント（PR #583 の再レビュー 8 回目）。語の頭かどうかに依らず、バッククォートの中の # はたどらない
    const btComment = "echo `#'` $'\\'' ; git push ; echo $'\\'' `#'`";
    assert.equal(unquotedDollarQuote(btComment), null);
    assert.equal(isTameCommand(btComment), false);
    // 行の継続で割った case も bash は case と読む
    assert.equal(unquotedDollarQuote("echo \"$(ca\\\nse x in x) echo $'\\x41';; esac)\""), null);
    // case でも、置換やバッククォートが無ければたどる。$' ・$" が無ければ、置換の中の case でも読めない引用にしない
    assert.equal(unquotedDollarQuote("case x in x) echo \"main$\";; esac"), false);
    assert.equal(hasUnreadableQuote("echo \"$(case x in x) echo hi;; esac)\""), false);
    const commentSkew = "# don't\necho $'x' ; git push # '";
    assert.equal(hasUnreadableQuote(commentSkew), true);
    assert.equal(isTameCommand(commentSkew), false);
    // $'…' を使わない日常の形は通ったまま
    for (const c of ['grep -E "kill|pkill" notes.md', 'git commit -m "fix: reset; kill the timer"', 'git log --grep="push|reset" --oneline', "git branch --show-current && grep -E 'kill|x' notes.md", "echo 'cost $5'"]) {
      assert.equal(isTameCommand(c), true, c);
    }
    // データの heredoc の本文の中の $'…' は、取り除いた後の文字列に当てるので聞かない（履歴に頼らない固定の入力）
    const withAnsi = "git add -A && git commit -m \"$(cat <<'EOF'\nfix: $'\\n' を読めない引用として扱う\n\n- git push と git reset の説明\nEOF\n)\"";
    assert.equal(isTameCommand(withAnsi), true);
    assert.equal(isTameCommand(withAnsi), true);
    assert.equal(hasUnreadableQuote(withAnsi), false);
    assert.equal(hasUnreadableQuote("bash <<'EOF'\necho $'x'\ngit push\nEOF"), true); // データでない本文は取り除かない
    // heredoc の演算子の行が `\` で終わる・前の行の継続の続きのときは、bash の本文の始まりと行の分け方が食い違うので、本文を取り除かない（null）
    const cont = [
      "cat <<'EOF' \\\n; echo $'a'\nEOF\nrm x", "echo x \\\ncat <<'EOF'\nfoo $'a'\nEOF", "cat > f <<'EOF' \\\n; echo $'a'\nEOF",
      "git commit -m \"$(cat <<'EOF' \\\n; echo $'a'\nEOF\n)\"",
    ];
    for (const c of cont) {
      assert.equal(stripHeredocBodies(c), null, c);
      assert.equal(hasUnreadableQuote(c), true, c);
      assert.equal(isTameCommand(c), false, c);
    }
    // 継続の無い普通の形は今までどおり本文を取り除く
    assert.notEqual(stripHeredocBodies("cat > f <<'EOF'\nfoo\nEOF"), null);
    // 取り除かない道（residual は元の文字列）でも、サブエージェントの操作の名前があれば聞く
    assert.equal(isTameCommand("echo x \\\ncat <<'EOF'\nfoo\nEOF\ngit push origin x"), false);
  });

  test("再レビュー: mkdir -p … && cat > … << 'EOF'（本文に操作の名前）はサブエージェントでも通る。mkdir の後ろの git push は聞く", () => {
    assert.equal(isTameCommand("mkdir -p /tmp/x && cat > /tmp/x/f << 'EOF'\ngit checkout -- file で戻す。git push しない\nEOF"), true);
    assert.equal(isTameCommand("mkdir -p /tmp/x && cat > /tmp/x/f << 'EOF'\ngit checkout -- file で戻す\nEOF"), true);
    for (const c of ["mkdir -p x && git push", "mkdir -p x && git branch -D y", "mkdir -p x; kill 1"]) assert.equal(isTameCommand(c), false, c);
  });


  test("コードレビュー 5: tame の git mv は -f/--force を含まない", () => {
    assert.equal(isTameCommand("git mv a b"), true);
    for (const c of ["git mv -f a b", "git mv --force a b", "git mv -kf a b"]) assert.equal(isTameCommand(c), false, c);
  });

  test("M3: git branch / fetch / tag / remote / reflog は、選択肢と引数が既知の読む形のときだけ tame（拒否リストでなく許可リスト）", () => {
    for (const c of [
      "git branch -D chore/578", "git branch -f main HEAD", "git branch -d x", "git branch -m a b", "git branch --delete x", "git branch --del x", "git branch --dele x", "git branch newbranch", "git branch --set-upstream-to=o/x", "git branch -c a b", "git branch --list 'fix/*'",
      "git fetch --prune", "git fetch -p origin", "git fetch --prune-tags", "git fetch --force origin", "git fetch -f", "git fetch origin +refs/heads/*:refs/heads/*", "git fetch origin main:main", "git fetch origin +main", "git fetch --update-head-ok origin", "git fetch --refmap= origin",
      "git tag -d v1", "git tag v1", "git tag --delete v1", "git tag -f v1", "git remote remove origin", "git remote add x y", "git remote set-url origin z", "git reflog expire --all", "git reflog delete HEAD@{1}", "git log --output=out.txt",
    ]) assert.equal(isTameCommand(c), false, c);
    for (const c of ["git branch", "git branch -a", "git branch -vv", "git branch --show-current", "git branch -r --contains abc123", "git branch --merged main", "git branch --format='%(refname)' --sort=-committerdate",
      "git fetch", "git fetch origin", "git fetch origin main", "git fetch --all", "git fetch -q --depth=1 origin main", "git tag", "git tag -l", "git remote -v", "git remote show origin", "git reflog", "git reflog show HEAD"]) assert.equal(isTameCommand(c), true, c);
  });

});
