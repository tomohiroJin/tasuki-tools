#!/usr/bin/env node
/**
 * CI の `ci` ジョブのログから、`pnpm test` の遅いテストファイルの上位を job summary 用の Markdown にする（`ci.yml` の `ci-times`・#856）。
 *
 * 使い方: `node scripts/summarize-unit-test-times.mjs <ジョブのログ>`
 * - 入力は GitHub の API `…/actions/jobs/{id}/logs` の応答（行頭の時刻と色の符号があってよい）。
 * - **ログを読む。** vitest と bun はもともとファイル・テストごとの時間を出すので、各パッケージの設定・`turbo.json`・
 *   手元の `pnpm test` に何も足さない。
 * - 数え方: vitest はファイルの行の時間（読み込みと環境の用意は含まない）。bun test（同期サーバー）はテストごとの時間の
 *   ファイルごとの和（beforeAll は含まない）。`node --test`（packages/ui）はファイル名を出さないので含まない。
 * - 総数（vitest の `Test Files`・bun の `Ran … tests across … files`）はパッケージごとに比べる。足りなければ注記し、
 *   総数の行が無いパッケージ（ほかの失敗で turbo が止めた）は名前を出す。始まる前に止まったパッケージはログに名前が出ないので、
 *   turbo の締めの行（`Tasks: 成功 successful, 全体 total`）が揃わなければ、欠けがありうると書く。
 * - `pnpm test` を流していないログは、そう書いて終了コード 0。流したのに 1 件も読めなければ終了コード 1
 *   （出力の形が変わったのに空の表で緑にしない。憲法 VII）。**見せるだけ**で、遅くても赤にしない。
 */
import fs from "node:fs";
import { isDirectRun } from "./lib/direct-run.mjs";

const TOP = 10;
const ANSI = new RegExp("\\u001b\\[[0-9;]*m", "g");
const TIMESTAMP = /^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z /;
const TASK = /^(?:##\[(?:group|error)\])?(@tasuki\/[\w-]+):test$/;
/** vitest のファイルの行。`✓  dom  tests/a.test.tsx (12 tests | 1 skipped) 1855ms` */
const VITEST_FILE = /^\s*[✓✗×❯]\s+(?:(?:\|[\w-]+\||node|dom)\s+)?(\S+\.test\.[cm]?[jt]sx?) \((\d+) tests?(?: \|[^)]*)?\)\s+([\d.]+)(ms|s)\b/;
const VITEST_TOTAL = /^\s*Test Files\s.*\((\d+)\)\s*$/;
const BUN_FILE = /^(?:##\[group\])?(\S+\.test\.[cm]?[jt]sx?):$/;
/** bun のテストの結果の行。時間の無い行（速すぎる・名前が複数行）も 1 件に数える。 */
const BUN_TEST = /^(?:\((?:pass|fail|skip|todo)\)|[✓✗»✎]) /;
const BUN_TIME = /\[([\d.]+)(ms|s)\]$/;
/** 終わりに失敗・飛ばしを並べ直す見出し。以降は数えない（二重になる）。 */
const BUN_RECAP = /^\d+ tests? (?:failed|skipped|todo):$/;
const BUN_TOTAL = /^Ran (\d+) tests? across (\d+) files?\./;
const NODE_TOTAL = /^ℹ tests \d+$/;
const TURBO_TOTAL = /^\s*Tasks:\s+(\d+) successful, (\d+) total\s*$/;

const toMs = (value, unit) => Number(value) * (unit === "s" ? 1000 : 1);

export function parseTestLog(log) {
  const lines = log.split("\n").map((l) => l.replace(TIMESTAMP, "").replace(ANSI, "").replace(/\r$/, ""));
  if (!lines.some((l) => l.startsWith("##[group]"))) throw new Error("GitHub Actions のジョブのログではありません（##[group] がありません）");
  const start = lines.indexOf("##[group]Run pnpm test");
  if (start < 0) return { ran: false, files: [], stopped: [], short: [], completed: false };

  const files = [];
  const bunFiles = new Map();
  let pkg = "";
  let bun = null;
  // 名前が複数行のテストは、時間が後ろの行に付く
  let untimed = false;
  const packages = new Map();
  const seen = () => packages.get(pkg) ?? packages.set(pkg, { vitest: 0, finished: false }).get(pkg);
  const short = [];
  let completed = false;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("##[group]Run ")) break;
    const task = TASK.exec(line);
    if (task) {
      [pkg, bun] = [task[1], null];
      seen();
      continue;
    }
    const turbo = TURBO_TOTAL.exec(line);
    if (turbo) completed = turbo[1] === turbo[2];
    const vitest = VITEST_FILE.exec(line);
    if (vitest) {
      seen().vitest++;
      files.push({ pkg, file: vitest[1], tests: Number(vitest[2]), ms: toMs(vitest[3], vitest[4]) });
      continue;
    }
    const total = VITEST_TOTAL.exec(line);
    if (total) {
      const p = seen();
      p.finished = true;
      if (p.vitest < Number(total[1])) short.push(`${pkg} は ${total[1]} ファイルのうち ${p.vitest} 件`);
      continue;
    }
    const ranBun = BUN_TOTAL.exec(line);
    if (ranBun) {
      seen().finished = true;
      const mine = [...bunFiles.values()].filter((f) => f.pkg === pkg);
      const tests = mine.reduce((sum, f) => sum + f.tests, 0);
      const count = mine.filter((f) => f.tests > 0).length;
      if (tests < Number(ranBun[1]) || count < Number(ranBun[2])) {
        short.push(`${pkg} は ${ranBun[1]} 件・${ranBun[2]} ファイルのうち ${tests} 件・${count} ファイル`);
      }
      bun = null;
      continue;
    }
    if (NODE_TOTAL.test(line)) seen().finished = true;
    if (BUN_RECAP.test(line)) bun = null;
    const header = BUN_FILE.exec(line);
    if (header) {
      const key = `${pkg} ${header[1]}`;
      if (!bunFiles.has(key)) bunFiles.set(key, { pkg, file: header[1], tests: 0, ms: 0 });
      bun = bunFiles.get(key);
      untimed = false;
      continue;
    }
    if (!bun) continue;
    const one = BUN_TEST.test(line);
    if (one) bun.tests++;
    if (!one && !untimed) continue;
    const time = BUN_TIME.exec(line);
    if (time) bun.ms += toMs(time[1], time[2]);
    untimed = !time && !line.startsWith("##[");
  }
  files.push(...[...bunFiles.values()].filter((f) => f.tests > 0));
  files.sort((a, b) => b.ms - a.ms || (`${a.pkg} ${a.file}` < `${b.pkg} ${b.file}` ? -1 : 1));
  const stopped = [...packages].filter(([, p]) => !p.finished).map(([name]) => name).sort();
  return { ran: true, files, stopped, short, completed };
}

export function formatMarkdown({ ran, files, stopped, short, completed }) {
  const out = ["## 遅い単体テストファイル", ""];
  if (!ran) {
    out.push("`pnpm test` は流れていません（コードに関わらない変更では流さない。流したはずのときは `ci` の先の段の失敗を見てください）。", "");
    return out.join("\n");
  }
  out.push(`読めた ${files.length} ファイルの上位 ${Math.min(TOP, files.length)} 件。並列に走るので、和はジョブの時間になりません。`);
  if (!completed) out.push("", "**`pnpm test` は最後まで流れていません。** 始まる前に止まったパッケージは、名前が出ないまま表から欠けています。");
  if (stopped.length > 0) out.push("", `**途中で止まったパッケージ ${stopped.length} 件**（ほかの失敗で turbo が止めた。表はその分が欠けています）: ${stopped.join("・")}`);
  if (short.length > 0) out.push("", `**時間を読み切れていません**（飛ばしたファイルか、出力の形の変化）: ${short.join("、")}`);
  out.push("", "| パッケージ | ファイル | テスト | 時間（ms） |", "|---|---|---:|---:|");
  for (const f of files.slice(0, TOP)) out.push(`| ${f.pkg} | ${f.file.replaceAll("|", "\\|")} | ${f.tests} | ${Math.round(f.ms)} |`);
  out.push("", "時間は、vitest はファイルの行の値、bun test はテストの和（どちらも準備を含まない）。`node --test`（packages/ui）は含みません。", "");
  return out.join("\n");
}

function main() {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 1 || args[0].startsWith("--")) throw new Error("使い方: summarize-unit-test-times.mjs <ジョブのログ>");
    const result = parseTestLog(fs.readFileSync(args[0], "utf8"));
    if (result.ran && result.files.length === 0) throw new Error("pnpm test は流れていますが、テストの時間を 1 件も読めませんでした");
    process.stdout.write(formatMarkdown(result));
  } catch (e) {
    console.error(`[summarize-unit-test-times] ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
