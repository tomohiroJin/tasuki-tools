#!/usr/bin/env node
/**
 * CI の E2E の結果（`ci.yml` の `e2e-shard`・`e2e-webkit`・集約の `e2e`・#803）を、job summary 用の Markdown にする。
 * 見せるもの: flaky の件数とどの spec か・流し直し（retry）の回数・所要時間・遅い順の上位。
 * 再試行 1 回が揺れを隠して誰も読まなかった（2026-11-20〜12-18 の e2e 144 本のうち 27 本に flaky）ので、読める場所に出す。
 *
 * 使い方: `node scripts/summarize-e2e-ci.mjs <パス…> [--title <見出し>] [--json-out <ファイル>] [--shard <番号>] [--shard-total <数>]`
 * - パスは Playwright の JSON reporter の出力（`results.json`）か、`--json-out` が書いた要約（`summary.json`）か、それらを含むディレクトリ。
 *   ディレクトリは下りて探す。複数あれば合算する（シャードをまたぐ表）。
 * - Markdown を標準出力へ書く（ワークフローは `$GITHUB_STEP_SUMMARY` へ流す）。
 * - `--json-out` は、集計済みのコンパクトな要約を書く（生の JSON は大きいので、シャードをまたぐ集約には要約を渡す）。
 * - `--shard` は、このシャードの番号（matrix の値。1 始まり）。要約に入れ、集約の表の行の番号になる（入力の並びや数え直しに頼らない）。
 *   `--shard-total` は、集約で期待するシャードの数。要約の無かった番号（落ちて上げられなかった・流し直しで消えた）を「要約なし」と書く。
 * - 入力が 1 つも無いときは、無いと書いて終了コード 0（コードに関わらない変更では E2E が結果を出さない）。
 *   読めない・形の違う入力は、要約を出さず終了コード 1（空の要約で緑にしない。憲法 VII）。
 * - **PR を赤くしない。** 件数は見せるだけで、終了コードに使わない（`failOnFlakyTests` は使わない。#803 の「やらないこと」）。
 *   テストの成否は `pnpm e2e` の段と集約ジョブ `e2e` が決める。ワークフローは、この段を `continue-on-error` で置く。
 *
 * 数え方: テストの状態は Playwright の判定（`test.status`: expected・unexpected・flaky・skipped）による。無い古い形は結果から判定する。
 * 流し直しは、テストごとの「結果の数 − 1」の合計。所要時間は Playwright の計測（準備の時間は含まない）。
 */
import fs from "node:fs";
import path from "node:path";
import { isDirectRun } from "./lib/direct-run.mjs";

// reporter の errors には色の符号が入る（\u001b[31m … \u001b[39m）
const ANSI = new RegExp("\\u001b\\[[0-9;]*m", "g");
const INPUT_NAMES = new Set(["results.json", "summary.json"]);
const SLOWEST = 10;
const STATUSES = ["passed", "failed", "flaky", "skipped"];

/** test.status（Playwright の判定）を 4 つの状態へ寄せる。無ければ結果から決める。 */
function statusOf(test) {
  switch (test.status) {
    case "expected":
      return "passed";
    case "unexpected":
      return "failed";
    case "flaky":
      return "flaky";
    case "skipped":
      return "skipped";
  }
  const results = test.results ?? [];
  if (results.length === 0) return "skipped";
  const last = results[results.length - 1].status;
  if (last === "skipped") return "skipped";
  if (last !== (test.expectedStatus ?? "passed")) return "failed";
  return results.length > 1 ? "flaky" : "passed";
}

/** suites を再帰でたどり、テストごとに { id, file, test } を渡す。入れ子の見出しは `›` でつなぐ。 */
function* walk(suites, path = []) {
  for (const suite of suites ?? []) {
    // 最上位の suite の title はファイル名。describe の入れ子はその下に続く。
    const here = suite.title ? [...path, suite.title] : path;
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const name = [...here, spec.title].join(" › ");
        yield { id: test.projectName ? `${name} [${test.projectName}]` : name, file: spec.file ?? suite.file ?? here[0] ?? "", test };
      }
    }
    yield* walk(suite.suites, here);
  }
}

function countsOf(tests) {
  const counts = { tests: tests.length, passed: 0, failed: 0, flaky: 0, skipped: 0, retries: 0 };
  for (const t of tests) {
    counts[t.status]++;
    counts.retries += t.retries;
  }
  return counts;
}

/**
 * JSON reporter の出力を集計する。
 * @returns {{ tests: Array<{ id: string, file: string, status: "passed"|"failed"|"flaky"|"skipped", retries: number, durationMs: number, interrupted?: true }>, counts: { tests: number, passed: number, failed: number, flaky: number, skipped: number, retries: number }, durationMs: number | null, errors: string[] }}
 */
export function summarizeReport(report) {
  if (report === null || typeof report !== "object" || !Array.isArray(report.suites)) {
    throw new Error("Playwright の JSON reporter の出力ではありません（suites がありません）");
  }
  const tests = [];
  for (const { id, file, test } of walk(report.suites)) {
    const results = test.results ?? [];
    tests.push({
      id,
      file,
      status: statusOf(test),
      retries: Math.max(0, results.length - 1),
      durationMs: results.reduce((sum, r) => sum + (Number.isFinite(r.duration) ? r.duration : 0), 0),
      // 打ち切られた（interrupted）テストは、Playwright の判定では「飛ばし」に入る。結果の状態で見分けて別に数える。
      ...(results.some((r) => r.status === "interrupted") ? { interrupted: true } : {}),
    });
  }
  // globalSetup の失敗などは suites ではなく errors に出る（suites が空になる）。先頭行だけを控える。
  const errors = (Array.isArray(report.errors) ? report.errors : [])
    .map((e) => String(e?.message ?? "").replace(ANSI, "").split("\n")[0].trim())
    .map((m) => m || "（メッセージなし）");
  const durationMs = Number.isFinite(report.stats?.duration) ? report.stats.duration : null;
  return { tests, counts: countsOf(tests), durationMs, errors };
}

/** 生の JSON reporter の出力か、書き出した要約を、同じ形の要約にする。 */
export function loadSummary(json) {
  if (json !== null && typeof json === "object" && Array.isArray(json.suites)) return { ...summarizeReport(json), shard: null };
  const ok =
    json !== null &&
    typeof json === "object" &&
    Array.isArray(json.tests) &&
    json.counts !== null &&
    typeof json.counts === "object" &&
    json.tests.every((t) => typeof t?.id === "string" && STATUSES.includes(t.status) && Number.isFinite(t.retries) && Number.isFinite(t.durationMs));
  if (!ok) throw new Error("Playwright の JSON reporter の出力でも、この道具が書いた要約でもありません");
  return {
    tests: json.tests,
    counts: json.counts,
    durationMs: Number.isFinite(json.durationMs) ? json.durationMs : null,
    errors: Array.isArray(json.errors) ? json.errors : [],
    shard: Number.isInteger(json.shard) && json.shard > 0 ? json.shard : null,
  };
}

/**
 * シャードの要約を 1 つに合わせる。件数と流し直しは足す。所要時間は最も遅い 1 本（シャードは並列に走るので足さない）。
 * シャードごとの所要時間は `shards`（`{ shard, durationMs }`）に、**シャードの番号の数の順**で残す（入力の並びに頼らない）。
 * 要約に番号（`shard`）が無いものは、入力の順の番号（1 始まり）で代える。
 * `total` を渡すと、1〜total のうち要約の無かった番号を `missingShards` に入れる。
 */
export function mergeSummaries(summaries, { total = null } = {}) {
  const tests = summaries.flatMap((s) => s.tests);
  const shards = summaries
    .map((s, i) => ({ shard: Number.isInteger(s.shard) && s.shard > 0 ? s.shard : i + 1, durationMs: s.durationMs }))
    .sort((a, b) => a.shard - b.shard);
  const known = shards.map((s) => s.durationMs).filter((d) => d !== null);
  const present = new Set(shards.map((s) => s.shard));
  const missingShards = total === null ? [] : Array.from({ length: total }, (_, i) => i + 1).filter((n) => !present.has(n));
  return {
    tests,
    counts: countsOf(tests),
    durationMs: known.length > 0 ? Math.max(...known) : null,
    shards,
    missingShards,
    shardTotal: total,
    errors: summaries.flatMap((s) => s.errors),
  };
}

function escapeCell(text) {
  return String(text).replaceAll("|", "\\|").replaceAll("\n", " ");
}

function formatDuration(ms) {
  const sec = Math.round(ms / 1000);
  return `${Math.floor(sec / 60)} 分 ${sec % 60} 秒`;
}

/** job summary 用の Markdown。 */
export function formatMarkdown(summary, { title = "E2E" } = {}) {
  const { tests, counts, durationMs, errors } = summary;
  const shards = summary.shards ?? [];
  const missing = summary.missingShards ?? [];
  const merged = shards.length > 1 || missing.length > 0;
  const out = [`## E2E の結果: ${title}`, ""];
  if (errors.length > 0) {
    out.push(`**reporter のエラー: ${errors.length} 件**（globalSetup の失敗など。テストの結果とは別に出る）`, "");
    for (const m of errors) out.push(`- ${escapeCell(m)}`);
    out.push("");
  }
  const interrupted = tests.filter((t) => t.interrupted).length;
  out.push(`- テスト ${counts.tests} 件（成功 ${counts.passed} / 失敗 ${counts.failed} / flaky ${counts.flaky} / 飛ばし ${counts.skipped}）`);
  if (interrupted > 0) out.push(`- **うち打ち切られた（interrupted）: ${interrupted} 件**（Playwright は「飛ばし」に数える。最大失敗数・時間切れ・止められた実行の可能性）`);
  out.push(`- flaky: ${counts.flaky} 件（流し直して通った。再試行が隠している）`);
  out.push(`- 流し直し: ${counts.retries} 回`);
  out.push(`- 失敗: ${counts.failed} 件`);
  if (durationMs !== null) {
    out.push(`- E2E の所要時間（Playwright の計測。準備の時間は含まない${merged ? "。最も遅いシャード" : ""}）: ${formatDuration(durationMs)}`);
  }
  if (merged) out.push(`- 集計したシャード: ${shards.length} 本${summary.shardTotal ? `（全 ${summary.shardTotal} 本）` : ""}`);
  if (missing.length > 0) out.push(`- **要約の無いシャード: ${missing.join("・")}**（落ちて上げられなかった・結果が無い。この表はそのシャードの分を含まない）`);
  out.push("");

  const flaky = tests.filter((t) => t.status === "flaky");
  if (flaky.length === 0) {
    out.push("flaky はありませんでした。", "");
  } else {
    const bySpec = new Map();
    for (const t of flaky) bySpec.set(t.file, (bySpec.get(t.file) ?? 0) + 1);
    out.push("### flaky の spec", "", "| spec | flaky の件数 |", "|---|---:|");
    for (const [file, n] of [...bySpec].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) out.push(`| ${escapeCell(file)} | ${n} |`);
    out.push("", "### flaky のテスト", "", "| テスト | 流し直し | 所要時間（再試行を含む） |", "|---|---:|---:|");
    for (const t of [...flaky].sort((a, b) => b.durationMs - a.durationMs)) out.push(`| ${escapeCell(t.id)} | ${t.retries} | ${formatDuration(t.durationMs)} |`);
    out.push("");
  }

  const slowest = [...tests].filter((t) => t.status !== "skipped").sort((a, b) => b.durationMs - a.durationMs).slice(0, SLOWEST);
  if (slowest.length > 0) {
    out.push(`### 遅い順の上位 ${slowest.length} 件（所要時間は再試行を含む）`, "", "| テスト | 所要時間 | 状態 |", "|---|---:|---|");
    for (const t of slowest) out.push(`| ${escapeCell(t.id)} | ${formatDuration(t.durationMs)} | ${t.status} |`);
    out.push("");
  }

  if (merged) {
    const rows = [
      ...shards.map(({ shard, durationMs: ms }) => ({ shard, text: ms === null ? "—" : formatDuration(ms) })),
      ...missing.map((shard) => ({ shard, text: "要約なし" })),
    ].sort((a, b) => a.shard - b.shard);
    out.push("### シャードごとの所要時間", "", "| シャード | 所要時間 |", "|---|---:|");
    for (const { shard, text } of rows) out.push(`| ${shard} | ${text} |`);
    out.push("");
  }
  return out.join("\n");
}

/** 渡されたパスから、読む入力のファイルを集める。ファイルはそのまま、ディレクトリは下りて results.json・summary.json を探す。無いパスは飛ばす。 */
export function findInputFiles(paths) {
  const found = [];
  const visit = (p) => {
    for (const name of fs.readdirSync(p)) {
      const child = path.join(p, name);
      const stat = fs.statSync(child);
      if (stat.isDirectory()) visit(child);
      else if (stat.isFile() && INPUT_NAMES.has(name)) found.push(child);
    }
  };
  for (const p of paths) {
    if (!fs.existsSync(p)) continue;
    if (fs.statSync(p).isDirectory()) visit(p);
    else found.push(p);
  }
  return [...new Set(found)].sort();
}

export function parseArgs(argv) {
  const rest = [...argv];
  const take = (flag) => {
    const i = rest.indexOf(flag);
    if (i < 0) return null;
    const value = rest[i + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${flag} には値を指定してください`);
    rest.splice(i, 2);
    return value;
  };
  const title = take("--title");
  const jsonOut = take("--json-out");
  const positive = (flag) => {
    const raw = take(flag);
    if (raw === null) return null;
    if (!/^[1-9][0-9]*$/.test(raw)) throw new Error(`${flag} には 1 以上の整数を指定してください（${raw}）`);
    return Number(raw);
  };
  const shard = positive("--shard");
  const shardTotal = positive("--shard-total");
  if (rest.length === 0 || rest.some((a) => a.startsWith("--"))) {
    throw new Error("使い方: summarize-e2e-ci.mjs <パス…> [--title <見出し>] [--json-out <ファイル>] [--shard <番号>] [--shard-total <数>]");
  }
  return { paths: rest, title: title ?? "E2E", jsonOut, shard, shardTotal };
}

function main() {
  try {
    const { paths, title, jsonOut, shard, shardTotal } = parseArgs(process.argv.slice(2));
    const files = findInputFiles(paths);
    if (files.length === 0) {
      process.stdout.write(`## E2E の結果: ${title}\n\n結果のファイルがありません（コードに関わらない変更では E2E を流さない。流したのに無いときは、結果を書く段の失敗を見てください）。\n`);
      return;
    }
    const summaries = files.map((f) => {
      try {
        return loadSummary(JSON.parse(fs.readFileSync(f, "utf8")));
      } catch (e) {
        throw new Error(`${f}: ${e instanceof Error ? e.message : String(e)}`);
      }
    });
    // 1 本だけなら、そのシャード自身の要約（番号は --shard から）。複数なら合算（期待する数は --shard-total から）。
    const summary = summaries.length === 1 && shardTotal === null ? { ...summaries[0], shard: shard ?? summaries[0].shard } : mergeSummaries(summaries, { total: shardTotal });
    if (jsonOut !== null) {
      fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
      fs.writeFileSync(jsonOut, JSON.stringify(summary));
    }
    process.stdout.write(formatMarkdown(summary, { title }));
  } catch (e) {
    console.error(`[summarize-e2e-ci] ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
