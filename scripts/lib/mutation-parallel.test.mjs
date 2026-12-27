import { test, describe } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  parseJobs,
  decideJobs,
  AUTO_JOBS_MAX,
  AUTO_JOBS_MIN_SECONDS,
  planWorkers,
  workerArgs,
  worktreeDirFor,
  staleWorktreesFrom,
  worktreeLockReason,
  formatWorkerSummary,
  parseTestWorkers,
  testWorkersPerJob,
  createLinePrefixer,
  installArgs,
  storePathFrom,
  storeDirFor,
} from "./mutation-parallel.mjs";

/**
 * `scripts/lib/mutation-parallel.mjs` の自己テスト（#481）。
 *
 * 1 つのジョブの中で、作業ツリー（`git worktree`）を分けて変異を並列に流す仕組みの判定の部分を見る。
 * 実際に作業ツリーを作って流す配線（`lib/mutation-worktrees.mjs` の runInWorktrees）は I/O の塊なので、
 * ここでは扱わない（CI の実行そのものが確かめる）。
 */

describe("parseJobs: --jobs の解釈", () => {
  test("指定が無ければ 1（今までどおり 1 つの作業ツリーで直列）", () => {
    assert.equal(parseJobs([]), 1);
    assert.equal(parseJobs(["--shard", "1/2"]), 1);
  });

  test("--jobs m は正の整数", () => {
    assert.equal(parseJobs(["--jobs", "4"]), 4);
    assert.equal(parseJobs(["--shard", "1/2", "--jobs", "2"]), 2);
  });

  test("auto はそのまま返す（数は見込みを出してから decideJobs が決める）", () => {
    assert.equal(parseJobs(["--changed", "--jobs", "auto"]), "auto");
  });

  test("不正な値はエラー", () => {
    for (const bad of ["AUTO", "auto2", "0", "-1", "1.5", "a", "", "4x"]) {
      assert.throws(() => parseJobs(["--jobs", bad]), /--jobs/, bad);
    }
  });

  test("2 回書いたらエラー（どちらが効くかを決めない）", () => {
    assert.throws(() => parseJobs(["--jobs", "2", "--jobs", "3"]), /1 回だけ/);
  });
});

describe("decideJobs: --jobs auto の数の決め方", () => {
  const long = { seconds: AUTO_JOBS_MIN_SECONDS, cores: 32, isClean: () => true };

  test("数を書いた指定は、見込みにも作業ツリーの汚れにも依らずそのまま使う", () => {
    assert.deepEqual(decideJobs(3, { seconds: 1, cores: 1, isClean: () => false }), { jobs: 3, note: null });
  });

  test("見込みが境目以上なら並列、境目より短ければ直列（準備の時間の方が長くなるため）", () => {
    assert.equal(decideJobs("auto", long).jobs, AUTO_JOBS_MAX);
    assert.deepEqual(decideJobs("auto", { ...long, seconds: AUTO_JOBS_MIN_SECONDS - 1 }), { jobs: 1, note: null });
  });

  test("コアの数を超えない。上限も超えない", () => {
    assert.equal(decideJobs("auto", { ...long, cores: 4 }).jobs, 4);
    assert.equal(decideJobs("auto", { ...long, cores: 1 }).jobs, 1);
    assert.equal(decideJobs("auto", { ...long, cores: AUTO_JOBS_MAX + 1 }).jobs, AUTO_JOBS_MAX);
  });

  test("未コミットの変更があれば直列に倒し、理由を知らせる（写しに入らず、並列では止まるため）", () => {
    const r = decideJobs("auto", { ...long, isClean: () => false });
    assert.equal(r.jobs, 1);
    assert.match(r.note, /⚠ 未コミットの変更/);
  });

  test("短いときは作業ツリーの汚れを調べない（git に聞く手間を省く）", () => {
    decideJobs("auto", { ...long, seconds: 1, isClean: () => assert.fail("調べた") });
  });
});

const M = (id, pkg) => ({ id, pkg, tests: ["t.test.ts"] });
const launches = (g) => 1 + g.mutations.length;

describe("planWorkers: ワーカーへの割り当て", () => {
  test("ワーカーの数は、対照の組の数を超えない（空のワーカーを作らない）", () => {
    const muts = [M(1, "a"), M(2, "a"), M(3, "b")];
    const plan = planWorkers(muts, 4, launches, () => false);
    assert.equal(plan.length, 2);
  });

  test("合わせると選んだ全件で、重ならない", () => {
    const muts = [M(1, "a"), M(2, "b"), M(3, "c"), M(4, "a"), M(5, "d")];
    const plan = planWorkers(muts, 3, launches, () => false);
    assert.equal(plan.length, 3);
    assert.deepEqual(
      plan
        .flat()
        .map((m) => m.id)
        .sort((a, b) => a - b),
      [1, 2, 3, 4, 5],
    );
  });

  test("選んだ変異が 0 件なら、ワーカーも 0", () => {
    assert.deepEqual(planWorkers([], 4, launches, () => false), []);
  });
});

describe("workerArgs: ワーカーに渡す引数", () => {
  test("割り当てた変異を --id で、テストランナーの並列の上限を --test-workers で渡す", () => {
    assert.deepEqual(workerArgs([M(3, "a"), M(10, "b")], false, 1), ["--id", "3,10", "--test-workers", "1"]);
  });

  test("--full は引き継ぐ", () => {
    assert.deepEqual(workerArgs([M(3, "a")], true, 2), ["--id", "3", "--test-workers", "2", "--full"]);
  });
});

describe("testWorkersPerJob / parseTestWorkers: テストランナーの並列の上限", () => {
  // 子のテストランナー（vitest・node --test）は、それぞれがコアの数だけ並列に起動する。
  // ワーカー 4 つが 4 コアの上でそうすると取り合いになり、変異を当てた実行が時間切れで落ちて
  // 「検出」と数えられうる（テストが実際には変異を捕まえていなくても）。コアをワーカーで分ける
  test("コアの数をワーカーの数で割り、1 を下回らない", () => {
    assert.equal(testWorkersPerJob(4, 4), 1);
    assert.equal(testWorkersPerJob(8, 3), 2);
    assert.equal(testWorkersPerJob(2, 4), 1);
  });

  test("指定が無ければ null（テストランナーの既定のまま。直列の今までの振る舞い）", () => {
    assert.equal(parseTestWorkers([]), null);
    assert.equal(parseTestWorkers(["--id", "1"]), null);
  });

  test("--test-workers n は正の整数", () => {
    assert.equal(parseTestWorkers(["--id", "1", "--test-workers", "2"]), 2);
    for (const bad of ["0", "-1", "a", ""]) {
      assert.throws(() => parseTestWorkers(["--test-workers", bad]), /--test-workers/, bad);
    }
  });
});

describe("createLinePrefixer: 子の出力をその場で、ワーカーの番号つきで流す", () => {
  // 子の出力をためて終わってから出すと、子が固まったときにログに何も出ないまま CI が上限まで待つ
  const collect = () => {
    const lines = [];
    return { lines, write: (line) => lines.push(line) };
  };

  test("行ごとに接頭辞を付けて書き、行の途中で切れた断片は次の断片とつなぐ", () => {
    const out = collect();
    const p = createLinePrefixer("[w2] ", out.write);
    p.push("--- 変異 #1 ---\n  対照: ");
    p.push("○ 通過\n");
    assert.deepEqual(out.lines, ["[w2] --- 変異 #1 ---", "[w2]   対照: ○ 通過"]);
  });

  test("最後に改行の無い断片は flush で書く", () => {
    const out = collect();
    const p = createLinePrefixer("[w1] ", out.write);
    p.push("a\nb");
    p.flush();
    assert.deepEqual(out.lines, ["[w1] a", "[w1] b"]);
  });

  test("書いたものを後で読めるよう、接頭辞を付けない形でも持つ（失敗したワーカーの末尾を出すため）", () => {
    const p = createLinePrefixer("[w1] ", () => {});
    p.push("x\ny\n");
    p.flush();
    assert.equal(p.text(), "x\ny\n");
  });
});

describe("worktreeDirFor / staleWorktreesFrom: 作業ツリーの置き場と残骸", () => {
  test("置き場は一時ディレクトリの下に、親の PID と番号で名づける", () => {
    assert.equal(worktreeDirFor("/tmp", 1234, 2), path.join("/tmp", "tasuki-mutation-1234-2"));
  });

  test("ロックの理由に、持ち主の PID とホスト名を書く", () => {
    assert.equal(worktreeLockReason(1234, "box-a"), "tasuki-mutation pid=1234 host=box-a");
  });

  // 作業ツリーはロックつきで作る。`git worktree prune` は、ロックされた作業ツリーの登録を消さない。
  // .git を共有したまま /tmp と PID の名前空間が別の環境（9p 越しのコンテナ 2 つなど）では、
  // 相手の作業ツリーは「無い」ように見え、ロックが無いと prune が相手の実行中の登録を消す
  const porcelain = [
    "worktree /repo",
    "HEAD abc",
    "branch refs/heads/main",
    "",
    "worktree /tmp/tasuki-mutation-111-1",
    "HEAD abc",
    "detached",
    "locked tasuki-mutation pid=111 host=box-a",
    "",
    "worktree /tmp/tasuki-mutation-222-1",
    "HEAD abc",
    "detached",
    "locked tasuki-mutation pid=222 host=box-a",
    "",
    "worktree /tmp/tasuki-mutation-333-1",
    "HEAD abc",
    "detached",
    "locked tasuki-mutation pid=333 host=box-b",
    "prunable gitdir file points to non-existent location",
    "",
    "worktree /home/user/other-wt",
    "HEAD def",
    "branch refs/heads/feature",
    "",
  ].join("\n");

  test("同じホストで、持ち主の親が死んでいる置き場だけを残骸とする（生きている実行の作業ツリーは消さない）", () => {
    const alive = (pid) => pid === 222;
    assert.deepEqual(staleWorktreesFrom(porcelain, alive, "box-a"), ["/tmp/tasuki-mutation-111-1"]);
  });

  test("別のホストの置き場は、PID が見えなくても残骸にしない（PID は名前空間をまたぐと当てにならない）", () => {
    assert.deepEqual(staleWorktreesFrom(porcelain, () => false, "box-a"), [
      "/tmp/tasuki-mutation-111-1",
      "/tmp/tasuki-mutation-222-1",
    ]);
    assert.deepEqual(staleWorktreesFrom(porcelain, () => false, "box-b"), ["/tmp/tasuki-mutation-333-1"]);
  });

  test("ロックの理由を持たない作業ツリー（人が作ったもの・本体・名前だけ似たもの）は残骸にしない", () => {
    const unlocked = ["worktree /tmp/tasuki-mutation-444-1", "HEAD abc", "detached", ""].join("\n");
    assert.deepEqual(staleWorktreesFrom(unlocked, () => false, "box-a"), []);
  });
});

describe("formatWorkerSummary: ワーカーごとの結果", () => {
  test("件数・所要時間・終了コードを 1 行ずつ出し、落ちたワーカーを数える", () => {
    const { lines, failed } = formatWorkerSummary([
      { index: 1, count: 50, exitCode: 0, ms: 61_000 },
      { index: 2, count: 48, exitCode: 1, ms: 59_400 },
    ]);
    assert.deepEqual(lines, [
      "ワーカー 1/2: 50 件・61 秒・exit 0",
      "ワーカー 2/2: 48 件・59 秒・exit 1（失敗）",
    ]);
    assert.deepEqual(failed, [2]);
  });

  test("終了コードが取れない（シグナルで止まった）ワーカーも失敗に数える", () => {
    const { failed } = formatWorkerSummary([{ index: 1, count: 3, exitCode: null, ms: 1000 }]);
    assert.deepEqual(failed, [1]);
  });
});

describe("installArgs / storePathFrom: 作業ツリーへの依存の入れ方（#535）", () => {
  // 一時ディレクトリが本体のストアと別のファイルシステムだと、--store-dir が無い pnpm は空のストアに切り替え、
  // --offline のせいで取得もできずに落ちる（CI の /tmp・手元の TMPDIR=/dev/shm）
  test("本体のストアを --store-dir で渡す（別のファイルシステムでも写しに倒れて入れられる）", () => {
    const args = installArgs("/home/runner/.local/share/pnpm/store/v11");
    const i = args.indexOf("--store-dir");
    assert.notEqual(i, -1);
    assert.equal(args[i + 1], "/home/runner/.local/share/pnpm/store/v11");
  });

  test("lockfile を固定し、ネットワークに出ない（--frozen-lockfile・--offline）", () => {
    const args = installArgs("/s");
    assert.equal(args[0], "install");
    assert.ok(args.includes("--frozen-lockfile"));
    assert.ok(args.includes("--offline"));
  });

  test("pnpm store path の出力は、前後の空白と改行を落として絶対パスで受ける", () => {
    assert.equal(storePathFrom("/root/.local/share/pnpm/store/v11\n"), "/root/.local/share/pnpm/store/v11");
  });

  test("空・相対パスの出力は受けない（作業ツリーの中で別のストアを指さない）", () => {
    assert.throws(() => storePathFrom(""), /絶対パス/);
    assert.throws(() => storePathFrom("\n"), /絶対パス/);
    assert.throws(() => storePathFrom("store/v11"), /絶対パス/);
  });

  test("複数行の出力は受けない（先頭だけ絶対パスで、後ろに警告が混ざった出力を通さない）", () => {
    assert.throws(() => storePathFrom("/root/.pnpm-store/v11\n WARN Update available"), /複数行/);
  });
});

describe("storeDirFor: 本体のストアを、本体の cwd で引く（#535）", () => {
  // 作業ツリーの中で引くと、その作業ツリーのファイルシステムのストアを指し、別のファイルシステムでは元の失敗に戻る
  test("pnpm store path を、渡された本体の作業ツリーを cwd にして呼ぶ", () => {
    const calls = [];
    const execFile = (cmd, args, opts) => {
      calls.push({ cmd, args, opts });
      return "/main/.pnpm-store/v11\n";
    };
    assert.equal(storeDirFor(execFile, "/main/repo"), "/main/.pnpm-store/v11");
    assert.deepEqual(calls, [
      { cmd: "pnpm", args: ["store", "path"], opts: { cwd: "/main/repo", encoding: "utf8" } },
    ]);
  });

  test("絶対パスでない出力は投げる", () => {
    assert.throws(() => storeDirFor(() => "warn\n", "/main/repo"), /絶対パス/);
  });

  test("pnpm が失敗したら、何をすべきかが分かる文言で投げる（本体のパスと pnpm install を含む）", () => {
    const execFile = () => {
      throw new Error("spawn pnpm ENOENT");
    };
    assert.throws(() => storeDirFor(execFile, "/main/repo"), (e) => {
      assert.match(e.message, /pnpm store path/);
      assert.match(e.message, /\/main\/repo/);
      assert.match(e.message, /pnpm install/);
      assert.match(e.message, /ENOENT/);
      return true;
    });
  });
});
