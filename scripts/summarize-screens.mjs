#!/usr/bin/env node
/**
 * PR ごとの撮影（`ci.yml` の `screens` ジョブ・#806）の結果を、job summary 用の Markdown と、成果物の中で開ける `index.html` にする。
 *
 * 使い方: `node scripts/summarize-screens.mjs <画像のディレクトリ> --artifact-name <名前> [--artifact-url <URL>] [--html-out <ファイル>] [--apps <撮るはずのアプリ,…>]`
 * - 画像は `<アプリ>/<状態>-<幅>.png`（`e2e/screenshots/capture.shots.ts` が書く）。
 * - Markdown を標準出力へ書く（ワークフローは `$GITHUB_STEP_SUMMARY` へ流す）。
 * - **見せるだけで、PR を赤くしない。** 画像が 1 枚も無くても、無いと書いて終了コード 0（撮影が落ちたかどうかは撮影の段が示す）。
 *   PR へのコメントは書かない（`GITHUB_TOKEN` の権限は read を既定にする。ADR 0012 D8）。PR の Checks から、この要約と成果物に届く。
 */
import fs from "node:fs";
import path from "node:path";
import { loadTargets } from "./lib/ci-screens.mjs";
import { isDirectRun } from "./lib/direct-run.mjs";

const SHOT = /^([^/]+)\/([a-z][a-z0-9-]*)-(\d+)\.png$/;

/** `<アプリ>/<状態>-<幅>.png` を読む。形が違えば null。 */
export function parseShotPath(file) {
  const m = SHOT.exec(file);
  return m ? { app: m[1], state: m[2], width: Number(m[3]), file } : null;
}

/** ディレクトリの 1 階層下の画像を、アプリ・状態・幅の順で返す。ディレクトリが無ければ空。 */
export function collectShots(dir) {
  if (!fs.existsSync(dir)) return [];
  const found = [];
  for (const app of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!app.isDirectory()) continue;
    for (const name of fs.readdirSync(path.join(dir, app.name))) {
      const shot = parseShotPath(`${app.name}/${name}`);
      if (shot) found.push(shot);
    }
  }
  return found.sort((a, b) => a.app.localeCompare(b.app) || a.state.localeCompare(b.state) || a.width - b.width);
}

const unique = (values) => [...new Set(values)];

/**
 * job summary の Markdown。`expectedApps` は撮るはずだったアプリ（`screen_apps`）。
 * 1 枚も無いアプリを「撮れなかった」として並べる（一部のアプリだけ落ちても、撮れたアプリの陰で見落とさない）。省略（空）なら見ない。
 */
export function renderSummary(shots, { artifactName, artifactUrl, expectedApps = [] }) {
  const lines = ["## 画面の撮影（見せるだけ・合否に使わない）", ""];
  const shot = new Set(shots.map((s) => s.app));
  const missing = expectedApps.filter((a) => !shot.has(a));
  if (shots.length === 0) {
    lines.push("撮れた画像がありません。撮影の段の記録を見てください（この段は必須の検査に関わりません）。");
    if (missing.length > 0) lines.push("", `撮れなかった: ${missing.join("・")}`);
    return `${lines.join("\n")}\n`;
  }
  const artifact = artifactUrl ? `[${artifactName}](${artifactUrl})` : `\`${artifactName}\``;
  lines.push(
    `${shots.length} 枚（アプリ: ${unique(shots.map((s) => s.app)).join("・")} / 幅: ${unique(shots.map((s) => s.width)).join("・")}）を撮りました。`,
    "",
    `**開き方**: この実行の画面下の「Artifacts」にある ${artifact} をダウンロードして解凍し、\`index.html\` を開きます（画像は \`<アプリ>/<状態>-<幅>.png\`）。`,
    "",
    ...(missing.length > 0 ? [`**撮れなかった**: ${missing.join("・")}（撮影の段の記録を見てください）`, ""] : []),
    "| アプリ | 状態 | 幅 |",
    "|---|---|---|",
  );
  for (const app of unique(shots.map((s) => s.app))) {
    for (const state of unique(shots.filter((s) => s.app === app).map((s) => s.state))) {
      const widths = shots.filter((s) => s.app === app && s.state === state).map((s) => s.width);
      lines.push(`| ${app} | ${state} | ${widths.join("・")} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}

const escapeHtml = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** 成果物の中で開く `index.html`（アプリ・状態ごとに、幅の順で画像を並べる）。 */
export function renderIndexHtml(shots) {
  const body = [];
  for (const app of unique(shots.map((s) => s.app))) {
    body.push(`<h2>${escapeHtml(app)}</h2>`);
    for (const state of unique(shots.filter((s) => s.app === app).map((s) => s.state))) {
      body.push(`<h3>${escapeHtml(state)}</h3>`, '<div class="row">');
      for (const s of shots.filter((x) => x.app === app && x.state === state)) {
        body.push(`<figure><figcaption>${String(s.width)}px</figcaption><img src="${escapeHtml(s.file)}" alt="${escapeHtml(`${app} ${state} ${String(s.width)}px`)}" loading="lazy"></figure>`);
      }
      body.push("</div>");
    }
  }
  return [
    "<!doctype html>",
    '<html lang="ja"><head><meta charset="utf-8"><title>画面の撮影</title>',
    "<style>body{font-family:sans-serif;margin:1rem}.row{display:flex;gap:1rem;align-items:flex-start;overflow-x:auto}figure{margin:0}img{max-width:none;height:auto;border:1px solid #888}</style>",
    "</head><body>",
    "<h1>画面の撮影（見せるだけ・合否に使わない）</h1>",
    ...body,
    "</body></html>",
    "",
  ].join("\n");
}

function main() {
  const args = process.argv.slice(2);
  const option = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const dir = args[0];
  const artifactName = option("--artifact-name");
  if (!dir || dir.startsWith("--") || !artifactName) {
    console.error("使い方: node scripts/summarize-screens.mjs <画像のディレクトリ> --artifact-name <名前> [--artifact-url <URL>] [--html-out <ファイル>] [--apps <撮るはずのアプリ,…>]");
    process.exitCode = 2;
    return;
  }
  const shots = collectShots(dir);
  // --apps は撮るはずだったアプリ（カンマ区切り）。空文字は「全アプリ」（ci-scope.mjs が絞らなかったとき）。付けなければ見ない
  const appsOption = option("--apps");
  const expectedApps = appsOption === undefined ? [] : appsOption.trim() === "" ? loadTargets().apps.map((a) => a.app) : appsOption.split(",").map((a) => a.trim()).filter((a) => a !== "");
  const htmlOut = option("--html-out");
  if (htmlOut && shots.length > 0) fs.writeFileSync(htmlOut, renderIndexHtml(shots));
  process.stdout.write(renderSummary(shots, { artifactName, artifactUrl: option("--artifact-url") ?? "", expectedApps }));
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
