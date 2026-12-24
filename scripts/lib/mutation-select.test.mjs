import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  parseSelector,
  selectMutations,
  mechanismFilesFrom,
  formatSelectionHeader,
  successMessage,
  narrowingCandidates,
  estimateSeconds,
  formatForecast,
} from "./mutation-select.mjs";

/**
 * `scripts/lib/mutation-select.mjs` の自己テスト（#387）。
 *
 * 変異検査の「選んで流す」指定の解釈と、変異の選び方を見る。
 * **打ち間違いが黙って全件実行に化けないこと**を、選び方そのものと同じ重さで見る
 * （以前の `main()` は `--full` 以外の引数を黙って無視し、`--help` で全件が走った）。
 */

describe("parseSelector: 指定の解釈", () => {
  test("指定が無ければ全件", () => {
    assert.deepEqual(parseSelector([]), { kind: "all" });
  });

  test("--full は選び方に関わらない（読み飛ばす）", () => {
    assert.deepEqual(parseSelector(["--full"]), { kind: "all" });
    assert.deepEqual(parseSelector(["--full", "--pkg", "apps/x"]), { kind: "pkg", pkg: "apps/x" });
  });

  test("--changed の基準は既定で origin/main、--base で変えられる", () => {
    assert.deepEqual(parseSelector(["--changed"]), { kind: "changed", base: "origin/main", baseExplicit: false });
    assert.deepEqual(parseSelector(["--changed", "--base", "HEAD~1"]), { kind: "changed", base: "HEAD~1", baseExplicit: true });
    assert.deepEqual(parseSelector(["--base", "HEAD~1", "--changed"]), { kind: "changed", base: "HEAD~1", baseExplicit: true });
  });

  test("--id はカンマ区切りの正の整数", () => {
    assert.deepEqual(parseSelector(["--id", "150,151"]), { kind: "id", ids: [150, 151] });
    assert.deepEqual(parseSelector(["--id", "7"]), { kind: "id", ids: [7] });
  });

  test("--id は新しい形（<pkg>--<短い名前>）も、数字と混ぜて書ける（#802）", () => {
    assert.deepEqual(parseSelector(["--id", "7,scripts--foo-bar"]), { kind: "id", ids: [7, "scripts--foo-bar"] });
    assert.throws(() => parseSelector(["--id", "foo"]), /--id は/);
  });

  test("--pkg は末尾のスラッシュを落とす", () => {
    assert.deepEqual(parseSelector(["--pkg", "apps/timer-web/"]), { kind: "pkg", pkg: "apps/timer-web" });
  });

  test("未知の引数はエラー（打ち間違いで全件を走らせない）", () => {
    assert.throws(() => parseSelector(["--help"]), /未知の指定/);
    assert.throws(() => parseSelector(["--chaged"]), /未知の指定/);
    assert.throws(() => parseSelector(["--id150"]), /未知の指定/);
    assert.throws(() => parseSelector(["apps/x"]), /未知の指定/);
  });

  test("選び方の指定を 2 つ以上混ぜるとエラー", () => {
    assert.throws(() => parseSelector(["--changed", "--id", "1"]), /1 回に 1 つ/);
    assert.throws(() => parseSelector(["--pkg", "a", "--pkg", "b"]), /1 回に 1 つ/);
  });

  test("値の要る指定に値が無ければエラー", () => {
    assert.throws(() => parseSelector(["--id"]), /値が要ります/);
    assert.throws(() => parseSelector(["--pkg", "--full"]), /値が要ります/);
    assert.throws(() => parseSelector(["--changed", "--base"]), /値が要ります/);
  });

  test("--id の不正な値はエラー", () => {
    for (const bad of ["150,,151", "0", "abc", "1.5", "-1", "150,"]) {
      assert.throws(() => parseSelector(["--id", bad]), /正の整数/, bad);
    }
  });

  test("--pkg が空になる値はエラー", () => {
    assert.throws(() => parseSelector(["--pkg", "/"]), /--pkg/);
  });

  test("--base は --changed の無いところでは使えない", () => {
    assert.throws(() => parseSelector(["--base", "HEAD~1"]), /--changed と一緒に/);
    assert.throws(() => parseSelector(["--pkg", "a", "--base", "HEAD~1"]), /--changed と一緒に/);
  });

  test("--shard は k/n を読む（1 ≤ k ≤ n）", () => {
    assert.deepEqual(parseSelector(["--shard", "2/4"]), { kind: "shard", index: 2, total: 4 });
    assert.deepEqual(parseSelector(["--shard", "1/1"]), { kind: "shard", index: 1, total: 1 });
    assert.deepEqual(parseSelector(["--full", "--shard", "4/4"]), { kind: "shard", index: 4, total: 4 });
  });

  test("--shard の不正な値はエラー（範囲の外・形の崩れ）", () => {
    for (const bad of ["0/4", "5/4", "1/0", "a/b", "2", "2/", "/4", "1.5/4", "-1/4", "2/4/1"]) {
      assert.throws(() => parseSelector(["--shard", bad]), /--shard/, bad);
    }
  });

  test("--shard は他の選び方と混ぜられない", () => {
    assert.throws(() => parseSelector(["--shard", "1/2", "--changed"]), /1 回に 1 つ/);
    assert.throws(() => parseSelector(["--pkg", "a", "--shard", "1/2"]), /1 回に 1 つ/);
  });

  test("--jobs は選び方に関わらない（値ごと読み飛ばす。解釈は parseJobs）", () => {
    assert.deepEqual(parseSelector(["--jobs", "4"]), { kind: "all" });
    assert.deepEqual(parseSelector(["--jobs", "2", "--shard", "1/2"]), { kind: "shard", index: 1, total: 2 });
    assert.throws(() => parseSelector(["--jobs"]), /値が要ります/);
  });
});

/**
 * 変異の造作。**条件ごとに 1 つの条件にしか当たらない変異を分けて置く**
 * （1 つの変異が 3 条件すべてに当たる造作では、どの条件を外しても緑のままになる）。
 */
const M_PKG = { id: 1, pkg: "apps/a", patch: "m01-a.patch" }; // パッチは apps/a/src/x.ts を触る
const M_OUTSIDE = { id: 2, pkg: "apps/b", patch: "m02-b.patch" }; // パッチは pkg の外の packages/c/src/y.ts を触る
const M_PATCH_ONLY = { id: 3, pkg: "apps/d", patch: "m03-d.patch" }; // パッチは apps/d/src/z.ts を触る
const M_PREFIX = { id: 4, pkg: "apps/a-x", patch: "m04-ax.patch" }; // apps/a の前方一致に化けてはならない
const MUTS = [M_PKG, M_OUTSIDE, M_PATCH_ONLY, M_PREFIX];
const TOUCHES = {
  1: ["apps/a/src/x.ts"],
  2: ["packages/c/src/y.ts"],
  3: ["apps/d/src/z.ts"],
  4: ["apps/a-x/src/w.ts"],
};

function changed(changedFiles) {
  return {
    kind: "changed",
    base: "origin/main",
    changedFiles,
    mechanismFiles: ["scripts/mutation-check.mjs", "scripts/lib/mutation-select.mjs"],
    patchDir: "scripts/mutations",
    affectedFilesOf: (m) => TOUCHES[m.id],
  };
}
const ids = (selection) => selection.selected.map((s) => s.mutation.id);

describe("selectMutations: --changed の選び方", () => {
  test("条件 1: pkg 配下の変更なら、パッチが触らないファイルでも選ぶ", () => {
    const s = selectMutations(MUTS, changed(["apps/a/src/other.ts"]));
    assert.deepEqual(ids(s), [1]);
    assert.equal(s.fallbackToAll, null);
    assert.match(s.selected[0].reasons.join(), /pkg 配下/);
  });

  test("条件 1 は前方一致に化けない（apps/a の変更で apps/a-x を選ばない）", () => {
    assert.deepEqual(ids(selectMutations(MUTS, changed(["apps/a/README.md"]))), [1]);
    assert.deepEqual(ids(selectMutations(MUTS, changed(["apps/a-x/src/w2.ts"]))), [4]);
  });

  test("条件 2: パッチが pkg の外を触るとき、その外のファイルの変更で選ぶ", () => {
    const s = selectMutations(MUTS, changed(["packages/c/src/y.ts"]));
    assert.deepEqual(ids(s), [2]);
    assert.match(s.selected[0].reasons.join(), /パッチが触る/);
  });

  test("条件 3: パッチのファイル自体の変更で選ぶ", () => {
    const s = selectMutations(MUTS, changed(["scripts/mutations/m03-d.patch"]));
    assert.deepEqual(ids(s), [3]);
    assert.match(s.selected[0].reasons.join(), /パッチ自体/);
  });

  test("どれにも当たらなければ 0 件（全件に倒さない）", () => {
    const s = selectMutations(MUTS, changed(["docs/x.md", "packages/other/src/q.ts"]));
    assert.deepEqual(ids(s), []);
    assert.equal(s.fallbackToAll, null);
  });

  test("機構のファイルが差分にあれば全件に倒し、理由にそのファイルを出す", () => {
    const s = selectMutations(MUTS, changed(["scripts/lib/mutation-select.mjs"]));
    assert.deepEqual(ids(s), [1, 2, 3, 4]);
    assert.match(s.fallbackToAll, /scripts\/lib\/mutation-select\.mjs/);
  });

  test("差分が取れなければ（null）全件に倒す", () => {
    const s = selectMutations(MUTS, changed(null));
    assert.deepEqual(ids(s), [1, 2, 3, 4]);
    assert.match(s.fallbackToAll, /差分が取れない/);
  });

  test("ルート直下の共通設定（.md 以外）が変われば全件に倒し、理由にファイル名を出す", () => {
    const s = selectMutations(MUTS, changed(["pnpm-lock.yaml"]));
    assert.deepEqual(ids(s), [1, 2, 3, 4]);
    assert.match(s.fallbackToAll, /ルートの共通設定が変わった/);
    assert.match(s.fallbackToAll, /pnpm-lock\.yaml/);
  });

  test("ルート直下でも .md だけなら全件に倒さない（0 件）", () => {
    const s = selectMutations(MUTS, changed(["README.md"]));
    assert.deepEqual(ids(s), []);
    assert.equal(s.fallbackToAll, null);
  });

  test("pkg が scripts の変異は、無関係なパッチの変更で選ばれない（自分のパッチだけ）", () => {
    const m5 = { id: 5, pkg: "scripts", patch: "m05-s.patch" };
    const muts = [...MUTS, m5];
    const touches = { ...TOUCHES, 5: ["scripts/x.mjs"] };
    const sel = (files) => selectMutations(muts, { ...changed(files), affectedFilesOf: (m) => touches[m.id] });
    assert.deepEqual(ids(sel(["scripts/mutations/m03-d.patch"])), [3]);
    assert.deepEqual(ids(sel(["scripts/mutations/m05-s.patch"])), [5]);
    assert.deepEqual(ids(sel(["scripts/other.mjs"])), [5]);
  });

  test("改名で旧パスが差分に並べば、旧パス側で選ぶ（--no-renames は呼び出し側の責務）", () => {
    // apps/a から packages/moved へ移したとき、差分には旧パスも新パスも並ぶ
    assert.deepEqual(ids(selectMutations(MUTS, changed(["apps/a/src/x.ts", "packages/moved/x.ts"]))), [1]);
  });
});

/**
 * 宣言のファイルの差分（#829）。宣言のファイル（`scripts/lib/mutation-declarations/` の下）は機構の一覧に入るが、
 * 全件に倒さず、基準の宣言と今の宣言を比べて、足した・変えた宣言だけを選ぶ。
 * 束ねる入口（`scripts/lib/mutation-declarations.mjs`）と ID の決め方（`mutation-id.mjs`）は読み込みの仕組みなので、全件に倒す。
 */
const DECL_DIR = "scripts/lib/mutation-declarations/";
const DECL_ENTRY = "scripts/lib/mutation-declarations.mjs";
const D_A = { id: 1, pkg: "apps/a", patch: "m01-a.patch", tests: ["tests/a.test.ts"], label: "a" };
const D_B = { id: 2, pkg: "apps/b", patch: "m02-b.patch", tests: ["tests/b.test.ts"], label: "b" };
const D_D = { id: 3, pkg: "apps/d", patch: "m03-d.patch", tests: ["tests/d.test.ts"], label: "d" };
const D_NEW = { id: "apps-d--new", pkg: "apps/d", patch: "apps-d--new.patch", tests: ["tests/d.test.ts"], label: "new" };
const D_SCRIPTS = { id: 5, pkg: "scripts", patch: "m05-s.patch", tests: ["lib/s.test.mjs"], label: "s" };
const DECL_TOUCHES = { 1: ["apps/a/src/x.ts"], 2: ["packages/c/src/y.ts"], 3: ["apps/d/src/z.ts"], "apps-d--new": ["apps/d/src/z.ts"], 5: ["scripts/x.mjs"] };

/** 宣言の差分の造作。`base` は基準の宣言（配列）か、読み込みが投げる Error。 */
function changedDecl(changedFiles, base) {
  return {
    ...changed(changedFiles),
    mechanismFiles: ["scripts/mutation-check.mjs", "scripts/lib/mutation-select.mjs", DECL_ENTRY, "scripts/lib/mutation-id.mjs", `${DECL_DIR}apps-a.mjs`, `${DECL_DIR}apps-d.mjs`, `${DECL_DIR}reservations.mjs`],
    declarationDir: DECL_DIR,
    loadBaseDeclarations: () => {
      if (base instanceof Error) throw base;
      return base;
    },
    affectedFilesOf: (m) => DECL_TOUCHES[m.id],
  };
}

describe("selectMutations: --changed と宣言のファイルの差分（#829）", () => {
  const BASE = [D_A, D_B, D_D, D_SCRIPTS];

  test("宣言を 1 件足しただけの差分は、全件に倒さずその 1 件だけを選ぶ", () => {
    const s = selectMutations([...BASE, D_NEW], changedDecl([`${DECL_DIR}apps-d.mjs`, "scripts/mutations/apps-d--new.patch"], BASE));
    assert.equal(s.fallbackToAll, null);
    assert.deepEqual(ids(s), ["apps-d--new"]);
    assert.match(s.selected[0].reasons.join(), /宣言を足した/);
  });

  test("パッチを置かずに宣言だけを足した差分でも、その宣言を選ぶ（パッチ自体の規則に頼らない）", () => {
    const s = selectMutations([...BASE, D_NEW], changedDecl([`${DECL_DIR}apps-d.mjs`], BASE));
    assert.deepEqual(ids(s), ["apps-d--new"]);
  });

  test("宣言を足した差分に対象のファイルの変更があれば、今までの規則でそのファイルに当たる変異も選ぶ", () => {
    const s = selectMutations([...BASE, D_NEW], changedDecl([`${DECL_DIR}apps-d.mjs`, "packages/c/src/y.ts"], BASE));
    assert.deepEqual(ids(s), [2, "apps-d--new"]);
  });

  test("宣言の tests だけを変えた差分は、その 1 件を選ぶ", () => {
    const head = [D_A, { ...D_B, tests: ["tests/b2.test.ts"] }, D_D, D_SCRIPTS];
    const s = selectMutations(head, changedDecl([`${DECL_DIR}apps-b.mjs`], BASE));
    assert.equal(s.fallbackToAll, null);
    assert.deepEqual(ids(s), [2]);
    assert.match(s.selected[0].reasons.join(), /宣言を変えた/);
  });

  test("宣言の pkg を変えた差分も、その 1 件を選ぶ（キーの並びの違いは変えたことにしない）", () => {
    const head = [{ label: "a", tests: ["tests/a.test.ts"], patch: "m01-a.patch", pkg: "apps/a", id: 1 }, D_B, { ...D_D, pkg: "apps/dd" }, D_SCRIPTS];
    assert.deepEqual(ids(selectMutations(head, changedDecl([`${DECL_DIR}apps-d.mjs`], BASE))), [3]);
  });

  test("消した宣言は選ばない（全件にも倒さない）", () => {
    const s = selectMutations([D_A, D_D, D_SCRIPTS], changedDecl([`${DECL_DIR}apps-b.mjs`], BASE));
    assert.equal(s.fallbackToAll, null);
    assert.deepEqual(ids(s), []);
  });

  test("宣言のファイルの変更は pkg 配下の変更に数えない（pkg が scripts の変異を全部選ばない）", () => {
    const s = selectMutations([...BASE, D_NEW], changedDecl([`${DECL_DIR}apps-d.mjs`, `${DECL_DIR}reservations.mjs`], BASE));
    assert.deepEqual(ids(s), ["apps-d--new"]);
  });

  test("読み込みの仕組みのファイル（束ねる入口・ID の決め方）の差分は、今までどおり全件に倒す", () => {
    for (const mech of [DECL_ENTRY, "scripts/lib/mutation-id.mjs"]) {
      const s = selectMutations([...BASE, D_NEW], changedDecl([`${DECL_DIR}apps-d.mjs`, mech], BASE));
      assert.deepEqual(ids(s), [1, 2, 3, 5, "apps-d--new"]);
      assert.match(s.fallbackToAll, new RegExp(`変異検査の機構が変わった（${mech.replaceAll(".", "\\.")}）`));
    }
  });

  test("基準の宣言を読めなければ全件に倒し、理由を出す", () => {
    const s = selectMutations([...BASE, D_NEW], changedDecl([`${DECL_DIR}apps-d.mjs`], new Error("git show が失敗した")));
    assert.deepEqual(ids(s), [1, 2, 3, 5, "apps-d--new"]);
    assert.match(s.fallbackToAll, /基準の宣言を読めない（git show が失敗した）/);
  });

  test("宣言のファイルが差分に無ければ、基準の宣言を読まない", () => {
    const s = selectMutations(BASE, changedDecl(["apps/a/src/other.ts"], new Error("読んではならない")));
    assert.deepEqual(ids(s), [1]);
  });
});

describe("selectMutations: --id / --pkg / 全件", () => {
  test("全件はすべてを宣言の順に返す", () => {
    assert.deepEqual(ids(selectMutations(MUTS, { kind: "all" })), [1, 2, 3, 4]);
  });

  test("--id は指定した番号だけを宣言の順に返す", () => {
    assert.deepEqual(ids(selectMutations(MUTS, { kind: "id", ids: [3, 1] })), [1, 3]);
  });

  test("--id に宣言に無い番号があればエラー", () => {
    assert.throws(() => selectMutations(MUTS, { kind: "id", ids: [1, 99] }), /宣言に無い変異の ID です: 99/);
  });

  test("--pkg は pkg の完全一致（前方一致にしない）", () => {
    assert.deepEqual(ids(selectMutations(MUTS, { kind: "pkg", pkg: "apps/a" })), [1]);
  });

  test("--pkg に属する変異が 0 件ならエラー（打ち間違いを 0 件の緑にしない）", () => {
    assert.throws(() => selectMutations(MUTS, { kind: "pkg", pkg: "apps" }), /属する変異はありません/);
  });
});

describe("selectMutations: --shard", () => {
  // 4 つの変異はどれも別の対照の組（pkg が違う）。重さは起動の回数（対照 1 回＋件数）
  const shard = (index, total) => ({ kind: "shard", index, total, weightOf: (g) => 1 + g.mutations.length, isHeavy: () => false });

  test("n 個のシャードを合わせると全件で、重ならない", () => {
    const parts = [1, 2, 3].map((k) => ids(selectMutations(MUTS, shard(k, 3))));
    assert.deepEqual(parts.flat().sort((a, b) => a - b), [1, 2, 3, 4]);
  });

  test("k 番目は分け方の k 番目（1 から数える）", () => {
    // 重さはどれも 2。鍵の辞書順（apps/a・apps/a-x・apps/b・apps/d）に配る
    assert.deepEqual(ids(selectMutations(MUTS, shard(1, 2))), [1, 2]);
    assert.deepEqual(ids(selectMutations(MUTS, shard(2, 2))), [3, 4]);
  });

  test("選んだ理由に --shard k/n を出す", () => {
    assert.deepEqual(selectMutations(MUTS, shard(1, 2)).selected[0].reasons, ["--shard 1/2"]);
  });

  test("組の数より多くは分けられない（空のシャードを 0 件の緑にしない）", () => {
    assert.throws(() => selectMutations(MUTS, shard(1, 5)), /5 個に分けられません/);
  });
});

describe("mechanismFilesFrom: 機構のファイルを import から導く", () => {
  test("自分自身と、相対 import のファイルを返す（node: の import は含めない）", () => {
    const source = [
      'import fs from "node:fs";',
      'import { a } from "./lib/scan-targets.mjs";',
      "import { b } from './lib/direct-run.mjs';",
      'import {\n  c,\n  d,\n} from "./lib/mutation-select.mjs";',
    ].join("\n");
    assert.deepEqual(mechanismFilesFrom(source, "scripts/mutation-check.mjs"), [
      "scripts/mutation-check.mjs",
      "scripts/lib/scan-targets.mjs",
      "scripts/lib/direct-run.mjs",
      "scripts/lib/mutation-select.mjs",
    ]);
  });
});

describe("mechanismFilesFrom: lib が lib を import するときはたどる", () => {
  test("読み手を渡すと、相対 import を再帰にたどり、同じファイルは 1 回だけ数える", () => {
    const sources = {
      "scripts/lib/mutation-select.mjs": 'import { p } from "./mutation-partition.mjs";',
      "scripts/lib/mutation-parallel.mjs": 'import { p } from "./mutation-partition.mjs";',
      "scripts/lib/mutation-partition.mjs": 'import path from "node:path";',
    };
    const entry = [
      'import { a } from "./lib/mutation-select.mjs";',
      'import { b } from "./lib/mutation-parallel.mjs";',
    ].join("\n");
    assert.deepEqual(mechanismFilesFrom(entry, "scripts/mutation-check.mjs", (rel) => sources[rel]), [
      "scripts/mutation-check.mjs",
      "scripts/lib/mutation-select.mjs",
      "scripts/lib/mutation-partition.mjs",
      "scripts/lib/mutation-parallel.mjs",
    ]);
  });

  test("読み手が無ければ 1 段だけ（今までの呼び方）", () => {
    const entry = 'import { a } from "./lib/mutation-select.mjs";';
    assert.deepEqual(mechanismFilesFrom(entry, "scripts/mutation-check.mjs"), [
      "scripts/mutation-check.mjs",
      "scripts/lib/mutation-select.mjs",
    ]);
  });
});

describe("formatSelectionHeader: 表題で全件と絞り込みを取り違えない", () => {
  const sel = (n) => ({ selected: Array.from({ length: n }), fallbackToAll: null });
  test("全件", () => {
    assert.equal(formatSelectionHeader({ kind: "all" }, sel(155), 155), "全件実行: 155 件");
  });
  test("絞り込み", () => {
    assert.equal(
      formatSelectionHeader({ kind: "changed", base: "origin/main" }, sel(18), 155),
      "絞り込み実行（--changed・基準 origin/main）: 155 件中 18 件",
    );
    assert.equal(formatSelectionHeader({ kind: "pkg", pkg: "apps/a" }, sel(3), 155), "絞り込み実行（--pkg apps/a）: 155 件中 3 件");
    assert.equal(formatSelectionHeader({ kind: "id", ids: [1, 2] }, sel(2), 155), "絞り込み実行（--id 1,2）: 155 件中 2 件");
  });
  test("分割実行", () => {
    assert.equal(
      formatSelectionHeader({ kind: "shard", index: 2, total: 4 }, sel(110), 440),
      "分割実行（--shard 2/4）: 440 件中 110 件",
    );
  });
  test("全件に倒したときは理由を出す", () => {
    assert.equal(
      formatSelectionHeader({ kind: "changed", base: "origin/main" }, { selected: sel(155).selected, fallbackToAll: "差分が取れない" }, 155),
      "絞り込み実行（--changed・基準 origin/main）: 全件に倒しました —— 差分が取れない（155 件）",
    );
  });
});

describe("緑の最後の 1 行（successMessage）", () => {
  test("全件と、全件に倒した絞り込みは「全変異」", () => {
    assert.match(successMessage({ kind: "all" }, null, 440), /全変異が検出されました/);
    assert.match(successMessage({ kind: "changed" }, "差分が取れない", 440), /全変異が検出されました/);
  });

  test("シャードは全件でないことと、全件の在りかを言う", () => {
    const msg = successMessage({ kind: "shard", index: 2, total: 4 }, null, 110);
    assert.match(msg, /シャード 2\/4 の 110 件/);
    assert.match(msg, /全件ではありません。全件は 4 個のシャードの合計です/);
    assert.doesNotMatch(msg, /全変異/);
  });

  test("絞り込みは全件でないことを言う", () => {
    const msg = successMessage({ kind: "pkg", pkg: "apps/a" }, null, 3);
    assert.match(msg, /選んだ 3 件/);
    assert.doesNotMatch(msg, /全変異/);
  });
});

describe("全件に倒れる前に知らせる（#508）", () => {
  test("--plan は選び方に関わらない（読み飛ばす）", () => {
    assert.deepEqual(parseSelector(["--changed", "--plan"]), { kind: "changed", base: "origin/main", baseExplicit: false });
    assert.deepEqual(parseSelector(["--plan"]), { kind: "all" });
  });

  test("絞る候補は、全件に倒す 2 つの条件を外して同じ規則で選び直したもの", () => {
    // 機構（宣言の表）とルートの共通設定が変わって全件に倒れても、pkg・パッチに当たる変異は候補に残る
    const resolved = changed(["scripts/mutation-check.mjs", "package.json", "apps/a/src/x.ts", "scripts/mutations/m03-d.patch"]);
    assert.notEqual(selectMutations(MUTS, resolved).fallbackToAll, null);
    assert.deepEqual(narrowingCandidates(MUTS, resolved).map((m) => m.id), [1, 3]);
    assert.deepEqual(narrowingCandidates(MUTS, changed(["scripts/mutation-check.mjs"])), []);
    // 機構のファイル自体は pkg 配下の変更に数えない（`scripts` の変異が全部候補になって絞れない・/code-review）
    const scriptsMut = { id: 5, pkg: "scripts", patch: "m05-s.patch" };
    const onlyDecl = { ...changed(["scripts/lib/mutation-select.mjs"]), affectedFilesOf: () => ["scripts/other.mjs"] };
    assert.deepEqual(narrowingCandidates([scriptsMut], onlyDecl), []);
    assert.deepEqual(narrowingCandidates([scriptsMut], { ...onlyDecl, changedFiles: ["scripts/lib/mutation-select.mjs", "scripts/x.mjs"] }).map((m) => m.id), [5]);
    // パッチが機構を触る変異は、機構の変更で候補に残る
    assert.deepEqual(narrowingCandidates([scriptsMut], { ...onlyDecl, affectedFilesOf: () => ["scripts/lib/mutation-select.mjs"] }).map((m) => m.id), [5]);
    assert.equal(narrowingCandidates(MUTS, changed(null)), null);
    assert.equal(narrowingCandidates(MUTS, { kind: "all" }), null);
  });

  test("絞る候補は、足した・変えた宣言も拾い、基準の宣言を読めなければその規則だけを外す（#829）", () => {
    const base = [D_A, D_B, D_D, D_SCRIPTS];
    const head = [D_A, { ...D_B, tests: ["tests/b2.test.ts"] }, D_D, D_SCRIPTS, D_NEW];
    // 入口（機構）が変わって全件に倒れても、足した・変えた宣言は候補に残る
    const resolved = changedDecl([DECL_ENTRY, `${DECL_DIR}apps-d.mjs`, `${DECL_DIR}apps-b.mjs`], base);
    assert.notEqual(selectMutations(head, resolved).fallbackToAll, null);
    assert.deepEqual(narrowingCandidates(head, resolved).map((m) => m.id), [2, "apps-d--new"]);
    // 基準を読めず全件に倒れたときは、宣言の規則を外して残りの規則で選び直す（投げない）
    const unreadable = changedDecl([`${DECL_DIR}apps-d.mjs`, "apps/a/src/other.ts"], new Error("x"));
    assert.match(selectMutations(head, unreadable).fallbackToAll, /基準の宣言を読めない/);
    assert.deepEqual(narrowingCandidates(head, unreadable).map((m) => m.id), [1]);
  });

  test("見込みは対照の組の重さの和で、--jobs のときは分けた最も長いワーカーの重さ（和を割らない。#546）", () => {
    const muts = [
      { id: 1, pkg: "a", tests: ["t1"] },
      { id: 2, pkg: "a", tests: ["t1"] },
      { id: 3, pkg: "b", tests: ["t2"] },
    ];
    const weightOf = (g) => 10 * g.mutations.length;
    const none = () => false;
    assert.equal(estimateSeconds(muts, weightOf, 1, none), 30);
    assert.equal(estimateSeconds(muts, weightOf, 2, none), 20); // 重さ 20 の組と 10 の組。長い方のワーカー
    assert.equal(estimateSeconds(muts, weightOf, 8, none), 20); // 組は 2 つしかない
    assert.equal(estimateSeconds([], weightOf, 4, none), 0);
  });

  const sel = (n, fallbackToAll = null) => ({ selected: Array.from({ length: n }, (_, i) => ({ mutation: { id: i + 1 } })), fallbackToAll });

  test("見込みの行は件数と時間を出す", () => {
    assert.deepEqual(formatForecast({ kind: "id", ids: [1] }, sel(1), { seconds: 3.2, jobs: 1, candidates: null }), [
      "見込み: 1 件・約 4 秒（RUNNER_COST_SECONDS の目安と、重い組の実測の表 mutation-weights.mjs。9p の上や混んだ環境では何倍にもなります）",
    ]);
    assert.match(formatForecast({ kind: "all" }, sel(526), { seconds: 1740, jobs: 4, candidates: null })[0], /^見込み: 526 件・約 29 分（--jobs 4・/);
    // 絞り込みが全件に倒れていなければ、知らせを足さない
    assert.equal(formatForecast({ kind: "changed", base: "origin/main" }, sel(3), { seconds: 9, jobs: 1, candidates: null }).length, 1);
  });

  test("--changed が全件に倒れたら、知らせと手元で絞る --id を足す", () => {
    const lines = formatForecast({ kind: "changed", base: "origin/main" }, sel(526, "変異検査の機構が変わった（x）"), {
      seconds: 1740,
      jobs: 1,
      candidates: [{ id: 810 }, { id: 811 }],
      candidateSeconds: 20,
    });
    assert.equal(lines.length, 3);
    assert.match(lines[1], /^⚠ --changed が全件に切り替わりました/);
    assert.match(lines[1], /9p の上では 1 件 1〜2 分/);
    assert.match(lines[2], /node scripts\/mutation-check\.mjs --id 810,811（.*2 件・見込み約 20 秒/);
    // 候補は足した・変えた宣言も拾う（#829）。拾わないのは基準の宣言を読めなかったときだけ
    assert.match(lines[2], /差分のパッケージ・パッチ・足した・変えた宣言に当たる 2 件/);
    assert.match(lines[2], /基準の宣言を読めなかったときは、宣言の書き換えだけの変異を拾いません/);
    const none = formatForecast({ kind: "changed", base: "origin/main" }, sel(526, "x"), { seconds: 1, jobs: 1, candidates: [] });
    assert.match(none[2], /--id <ID> か --pkg <パッケージ>/);
  });
});
