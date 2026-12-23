import path from "node:path";
import { parseIdList } from "./mutation-id.mjs";
import { groupByControl, partitionMutations, distribute } from "./mutation-partition.mjs";

/**
 * 変異検査の「選んで流す」指定（#387・設計正本 `docs/superpowers/specs/2026-10-14-test-weight-design.md` §4）。
 *
 * 判定は純粋関数で、git にも fs にも触らない。材料（差分のファイル一覧・パッチが触るファイル）は
 * 呼び出し側（`scripts/mutation-check.mjs`）が集めて渡す。
 *
 * **`--changed` / `--id` / `--pkg` は手元の実装中のための仕組みであり、CI は全件のまま流す。** 選び漏れは CI の全件が拾う。
 * そのため選び方は「迷ったら多めに」へ倒し、同じパッケージの中だけを見る（パッケージ間の依存はたどらない）。
 *
 * **`--shard k/n` は CI のための仕組みで、絞り込みではない**（#481・設計正本
 * `docs/superpowers/specs/2026-10-31-ci-wait-design.md` §4.1）。全件を n 個に分けた k 番目を流す。
 * n 個のシャードを合わせると全件になる（分け方は `scripts/lib/mutation-partition.mjs`）。
 */

/** 選び方の指定。1 回に 1 つだけ使える。 */
const SELECTOR_FLAGS = ["--changed", "--id", "--pkg", "--shard"];
/** 値を取るが選び方ではない指定（`--jobs`・`--test-workers`）。値の解釈は `scripts/lib/mutation-parallel.mjs`。 */
const KNOWN_FLAGS = new Set(["--full", "--plan", "--base", "--jobs", "--test-workers", ...SELECTOR_FLAGS]);

/**
 * 引数（`process.argv.slice(2)`）から選び方を組む。
 *
 * **知らない引数はエラーにする。** 以前の `main()` は `--full` 以外を黙って無視したので、
 * `--help` や打ち間違いで全件（CI で約 9 分）が走った。
 */
export function parseSelector(args) {
  const found = [];
  let base = null;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!KNOWN_FLAGS.has(arg)) {
      throw new Error(`未知の指定です: ${arg}（使えるのは ${[...KNOWN_FLAGS].join(" / ")}）`);
    }
    if (arg === "--full" || arg === "--plan") continue;
    if (arg === "--changed") {
      found.push({ kind: "changed" });
      continue;
    }
    const value = args[i + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} には値が要ります`);
    i++;
    if (arg === "--base") {
      base = value;
    } else if (arg === "--jobs" || arg === "--test-workers") {
      continue;
    } else if (arg === "--shard") {
      found.push(parseShard(value));
    } else if (arg === "--id") {
      found.push({ kind: "id", ids: parseIdList(value) });
    } else {
      const pkg = value.replace(/\/+$/, "");
      if (pkg === "") throw new Error(`--pkg の値が空です: ${value}`);
      found.push({ kind: "pkg", pkg });
    }
  }
  if (found.length > 1) {
    throw new Error(`選び方の指定（${SELECTOR_FLAGS.join(" / ")}）は 1 回に 1 つだけです`);
  }
  const selector = found[0] ?? { kind: "all" };
  if (selector.kind === "changed") return { kind: "changed", base: base ?? "origin/main", baseExplicit: base !== null };
  if (base !== null) throw new Error("--base は --changed と一緒にだけ使えます");
  return selector;
}

/** `--shard` の値 `k/n` を読む。`1 ≤ k ≤ n` の正の整数でなければエラー（打ち間違いで 0 件の緑にしない）。 */
function parseShard(value) {
  const m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value);
  const index = m ? Number(m[1]) : NaN;
  const total = m ? Number(m[2]) : NaN;
  if (!m || index > total) {
    throw new Error(`--shard は k/n（1 ≤ k ≤ n の正の整数）で書きます: ${value}`);
  }
  return { kind: "shard", index, total };
}

/**
 * 変異を選ぶ。`resolved` は {@link parseSelector} の結果に、`--changed` のときだけ材料を足したもの。
 * 返す順は宣言（`mutations`）の順。
 */
export function selectMutations(mutations, resolved) {
  const pick = (list, reasons) => list.map((mutation) => ({ mutation, reasons }));
  switch (resolved.kind) {
    case "all":
      return { selected: pick(mutations, []), fallbackToAll: null };
    case "id": {
      const known = new Set(mutations.map((m) => m.id));
      const unknown = resolved.ids.filter((id) => !known.has(id));
      if (unknown.length > 0) throw new Error(`宣言に無い変異の ID です: ${unknown.join(", ")}`);
      const wanted = new Set(resolved.ids);
      return { selected: pick(mutations.filter((m) => wanted.has(m.id)), ["--id"]), fallbackToAll: null };
    }
    case "pkg": {
      const hits = mutations.filter((m) => m.pkg === resolved.pkg);
      if (hits.length === 0) {
        throw new Error(`--pkg ${resolved.pkg} に属する変異はありません（宣言の pkg と完全一致で比べます）`);
      }
      return { selected: pick(hits, ["--pkg"]), fallbackToAll: null };
    }
    case "changed":
      return selectByChange(mutations, resolved);
    case "shard": {
      const part = partitionMutations(mutations, resolved.total, resolved.weightOf, resolved.isHeavy)[resolved.index - 1];
      return { selected: pick(part, [`--shard ${resolved.index}/${resolved.total}`]), fallbackToAll: null };
    }
    default:
      throw new Error(`未対応の選び方です: ${resolved.kind}`);
  }
}

/**
 * `--changed` の選び方（設計正本 §4.2）。次のどれかに当たる変異を選ぶ。
 *
 * 1. 差分に、その変異の `pkg` 配下のファイルがある（パッケージ単位で多めに選ぶ）
 * 2. 差分に、そのパッチが触るファイルがある（`pkg` の外を変異させる場合）
 * 3. 差分に、そのパッチのファイル自体がある
 *
 * 条件 1 から `${patchDir}/` 配下は外す。`pkg` が `scripts` の変異は、無関係なパッチの変更でも
 * `scripts/` 配下に当たって全部選ばれてしまうため（パッチの変更は条件 3 が扱う）。
 *
 * 4. その変異の宣言を、基準から足した・変えた（#829。下の「宣言のファイル」）
 *
 * **宣言のファイル**（`declarationDir` の下。`scripts/lib/mutation-declarations/` の pkg ごとのファイルと予約の帯の文言）は、
 * 機構の一覧（入口の import をたどったもの）に入るが、**機構に数えない**。差分にあれば、基準の宣言（`loadBaseDeclarations()`）と
 * 今の宣言（`mutations`）を ID で突き合わせ、足した・変えた宣言を条件 4 で選ぶ。消した宣言は選ばない（流す変異が無い）。
 * 宣言のファイルは条件 1 の pkg 配下の変更にも数えない（`scripts/` の下にあるので、数えると pkg が `scripts` の変異が全部選ばれる）。
 * 束ねる入口（`scripts/lib/mutation-declarations.mjs`）・ID の決め方（`mutation-id.mjs`）など、宣言の読み込みと書式を決めるファイルは
 * `declarationDir` の外にあるので、今までどおり機構として全件に倒す。
 *
 * **全件に倒す**: 差分が取れない（`changedFiles === null`）か、変異検査の機構（宣言のファイルを除く）が差分にあるか、
 * リポジトリのルート直下の `.md` 以外のファイル（lockfile・`package.json`・`tsconfig.base.json` など、
 * 全パッケージのテストに効く共通設定）が差分にあるか、宣言のファイルが差分にあるのに基準の宣言を読めない（投げた）とき。
 * 迷ったら多く流す（`scripts/ci-scope.mjs` と同じ fail-open の向き）。
 *
 * `ignoreUnreadableBase` は手元で絞る候補（{@link narrowingCandidates}）のためのもの。基準の宣言を読めなければ条件 4 を使わない。
 */
function selectByChange(
  mutations,
  {
    changedFiles,
    mechanismFiles,
    patchDir,
    affectedFilesOf,
    declarationDir = null,
    loadBaseDeclarations = null,
    ignoreRootConfigs = false,
    ignoreUnreadableBase = false,
    notPkgChanges = [],
  },
) {
  const all = (reason) => ({
    selected: mutations.map((mutation) => ({ mutation, reasons: [reason] })),
    fallbackToAll: reason,
  });
  if (changedFiles === null) return all("差分が取れない");
  const changed = new Set(changedFiles);
  const isDeclarationFile = (f) => declarationDir !== null && f.startsWith(declarationDir);
  const touchedMechanism = mechanismFiles.filter((f) => changed.has(f) && !isDeclarationFile(f));
  if (touchedMechanism.length > 0) return all(`変異検査の機構が変わった（${touchedMechanism.join(", ")}）`);
  const rootConfigs = ignoreRootConfigs ? [] : changedFiles.filter((f) => !f.includes("/") && !f.endsWith(".md"));
  if (rootConfigs.length > 0) return all(`ルートの共通設定が変わった（${rootConfigs.join(", ")}）`);

  // 条件 4 の材料。宣言のファイルが差分に無ければ、基準の宣言を読まない（git に聞く手間を省く）
  let declarationChanges = new Map();
  if (changedFiles.some(isDeclarationFile)) {
    try {
      declarationChanges = diffDeclarations(loadBaseDeclarations(), mutations);
    } catch (e) {
      if (!ignoreUnreadableBase) return all(`基準の宣言を読めない（${e.message}）`);
    }
  }

  const selected = [];
  for (const mutation of mutations) {
    const reasons = [];
    // `${pkg}/` で比べる。`apps/a` が `apps/a-x` に前方一致で当たらないように。パッチの置き場・宣言のファイルは除く
    if (
      changedFiles.some(
        (f) => f.startsWith(`${mutation.pkg}/`) && !f.startsWith(`${patchDir}/`) && !isDeclarationFile(f) && !notPkgChanges.includes(f),
      )
    ) {
      reasons.push(`pkg 配下の変更（${mutation.pkg}）`);
    }
    if (affectedFilesOf(mutation).some((f) => changed.has(f))) reasons.push("パッチが触るファイルの変更");
    if (changed.has(`${patchDir}/${mutation.patch}`)) reasons.push("パッチ自体の変更");
    if (declarationChanges.has(mutation.id)) reasons.push(declarationChanges.get(mutation.id));
    if (reasons.length > 0) selected.push({ mutation, reasons });
  }
  return { selected, fallbackToAll: null };
}

/**
 * 基準の宣言と今の宣言を ID で突き合わせ、足した・変えた宣言の ID から理由への Map を返す。消した宣言は入れない。
 * 「変えた」はキーの並びに依らずに比べる（`label`・`note` だけの書き換えも変えたに数える。迷ったら多めに）。
 */
function diffDeclarations(baseDeclarations, headDeclarations) {
  if (!Array.isArray(baseDeclarations)) throw new Error("基準の宣言が配列ではありません");
  const before = new Map(baseDeclarations.map((d) => [d.id, canonical(d)]));
  const result = new Map();
  for (const d of headDeclarations) {
    if (!before.has(d.id)) result.set(d.id, "宣言を足した");
    else if (before.get(d.id) !== canonical(d)) result.set(d.id, "宣言を変えた");
  }
  return result;
}

/** 宣言を、キーの並びに依らない文字列にする（値は文字列・数・配列・入れ子のオブジェクト）。 */
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

/**
 * 変異検査の機構のファイル（自分自身と、その相対 import）を、ソースから導く。
 * 一覧をコードに列挙しない —— 列挙は import を足したときに腐る。
 *
 * 副作用 import（`import "./x.mjs"`）と動的 import は拾わない。機構に足すときは from 形で書く。
 *
 * **`readSource` を渡すと再帰にたどる**（#481 で lib が lib を import するようになった。
 * `mutation-select.mjs` と `mutation-parallel.mjs` が `mutation-partition.mjs` を読む）。
 * 渡さなければ 1 段だけ。同じファイルは 1 回だけ数え、見つけた順に並べる。
 *
 * @param {(relPath: string) => string} [readSource] - リポジトリのルートからの相対パスを受け取り、中身を返す
 */
export function mechanismFilesFrom(source, selfRelPath, readSource = null) {
  const files = [selfRelPath];
  const visit = (text, relPath) => {
    const dir = path.posix.dirname(relPath);
    for (const m of text.matchAll(/from\s+["'](\.{1,2}\/[^"']+)["']/g)) {
      const dep = path.posix.join(dir, m[1]);
      if (files.includes(dep)) continue;
      files.push(dep);
      if (readSource !== null) visit(readSource(dep), dep);
    }
  };
  visit(source, selfRelPath);
  return files;
}

/**
 * `--changed` が全件に倒れたとき、手元で絞るための候補（#508）。全件に倒す条件（機構・ルートの共通設定・基準の宣言を読めない）を
 * 外して、同じ規則で選び直す。足した・変えた宣言も拾う（#829）。**基準の宣言を読めなかったときだけ、宣言の書き換えだけの変異を拾わない**
 * （そのために全件へ倒している）。拾い漏れは CI の全件が拾う。差分が取れないときは null。
 */
export function narrowingCandidates(mutations, resolved) {
  if (resolved.kind !== "changed" || resolved.changedFiles === null) return null;
  // 機構のファイル（宣言の表を含む）は `scripts/` の下にあるので、pkg 配下の規則に数えると `scripts` の変異が全部選ばれる。
  // 機構の変更は pkg 配下に数えず、パッチが触るファイル・パッチ自体の規則にだけ効かせる（#508 の /code-review）
  const { selected } = selectByChange(mutations, {
    ...resolved,
    mechanismFiles: [],
    ignoreRootConfigs: true,
    ignoreUnreadableBase: true,
    notPkgChanges: resolved.mechanismFiles,
  });
  return selected.map((s) => s.mutation);
}

/**
 * 見込みの時間（秒）。対照の組ごとの重さ（`weightOf`。`lib/mutation-weights.mjs` の `RUNNER_COST_SECONDS` の目安と、
 * 重い組の実測の表）を足し、`--jobs` のときは作業ツリーに分けた最も長いものの重さ（作業ツリーの準備の時間は入れない）。**目安であって約束ではない。**
 */
export function estimateSeconds(mutations, weightOf, jobs, isHeavy) {
  if (mutations.length === 0) return 0;
  // 実際の分け方（planWorkers と同じ distribute）で分け、最も長いワーカーの重さを返す（#546）。
  // 和を割ると、重い組を持つワーカーが全体の足を引くのを見落とす
  const workers = Math.min(jobs, groupByControl(mutations).length);
  return Math.max(...distribute(mutations, workers, weightOf, isHeavy).loads);
}

function formatDuration(seconds) {
  if (seconds < 90) return `${Math.ceil(seconds)} 秒`;
  return `${Math.round(seconds / 60)} 分`;
}

/**
 * 流し始める前に出す見込みの行（#508）。件数と見込みの時間。`--changed` が全件に倒れたときは、
 * そう倒れた理由と、手元で絞る道（`--id`）を足す。
 *
 * @param {{ seconds: number, jobs: number, candidates: object[] | null }} info
 * @returns {string[]}
 */
export function formatForecast(selector, { selected, fallbackToAll }, { seconds, jobs, candidates, candidateSeconds = null }) {
  const lines = [
    `見込み: ${selected.length} 件・約 ${formatDuration(seconds)}` +
      `（${jobs > 1 ? `--jobs ${jobs}・` : ""}RUNNER_COST_SECONDS の目安と、重い組の実測の表 mutation-weights.mjs。9p の上や混んだ環境では何倍にもなります）`,
  ];
  if (selector.kind !== "changed" || fallbackToAll === null) return lines;
  // 理由は表題（formatSelectionHeader）が出すので、ここでは繰り返さない
  lines.push(
    "⚠ --changed が全件に切り替わりました。手元では絞って流し、全件は CI に任せてください" +
      "（9p の上では 1 件 1〜2 分かかった実測があり（#491）、全件は上の見込みの何倍にもなります）。",
  );
  if (candidates !== null && candidates.length > 0) {
    lines.push(
      `  手元で絞るなら: node scripts/mutation-check.mjs --id ${candidates.map((m) => m.id).join(",")}` +
        `（差分のパッケージ・パッチ・足した・変えた宣言に当たる ${candidates.length} 件` +
        `${candidateSeconds === null ? "" : `・見込み約 ${formatDuration(candidateSeconds)}`}。基準の宣言を読めなかったときは、宣言の書き換えだけの変異を拾いません）`,
    );
  } else {
    lines.push("  手元で絞るなら: --id <ID> か --pkg <パッケージ>（差分のパッケージ・パッチ・足した・変えた宣言に当たる変異はありません）");
  }
  return lines;
}

/** 結果の表題。**全件の緑と絞り込みの緑を取り違えない**ために、絞り込みは必ずそう書く。 */
export function formatSelectionHeader(selector, { selected, fallbackToAll }, total) {
  if (selector.kind === "all") return `全件実行: ${total} 件`;
  if (selector.kind === "shard") {
    return `分割実行（--shard ${selector.index}/${selector.total}）: ${total} 件中 ${selected.length} 件`;
  }
  const label =
    selector.kind === "changed"
      ? `--changed・基準 ${selector.base}`
      : selector.kind === "pkg"
        ? `--pkg ${selector.pkg}`
        : `--id ${selector.ids.join(",")}`;
  if (fallbackToAll !== null) return `絞り込み実行（${label}）: 全件に倒しました —— ${fallbackToAll}（${total} 件）`;
  return `絞り込み実行（${label}）: ${total} 件中 ${selected.length} 件`;
}

/**
 * 緑で終わるときの最後の 1 行。**全件の緑と、分けた・絞った緑を取り違えない**ように言い分ける。
 */
export function successMessage(selector, fallbackToAll, count) {
  if (selector.kind === "all" || fallbackToAll !== null) return "全変異が検出されました（ベースラインとして妥当）。";
  if (selector.kind === "shard") {
    return (
      `シャード ${selector.index}/${selector.total} の ${count} 件の変異がすべて検出されました` +
      `（全件ではありません。全件は ${selector.total} 個のシャードの合計です）。`
    );
  }
  return `選んだ ${count} 件の変異がすべて検出されました（全件ではありません。全件は CI が流します）。`;
}
