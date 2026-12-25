#!/usr/bin/env node
/**
 * 第三者のライセンスの検査と、サイトに置く表記の生成（#740）。
 *
 * ## 何を見るか
 *
 * - 実行時の依存（推移的なものを含む）のライセンスが、許可した一覧（`ALLOWED_LICENSES`）に入っていること
 * - どの依存もライセンス文を同梱していること（MIT・ISC は、配布物に著作権表示と許諾文を添えることを求める）
 * - サイトの表記（`NOTICES_PATH`）が、いまの依存・書体・写した CSS から作った内容と一致すること
 *
 * `--write` を付けると、表記を作り直す。一覧の権威は `pnpm licenses list --prod`（ロックファイルを自前で読まない）。
 *
 * ## 何を見ていないか
 *
 * - **配信物に実際に入ったか**は見ない。サーバーだけで使う依存も載るが、載せすぎは害にならない
 * - 開発時だけの依存は、配信物に補助のコードを差し込むビルド道具（`BUILD_TOOLS`）だけを載せる。
 *   別の道具がコードを差し込むようになっても、自動では気づかない
 * - 依存の `package.json` の申告が正しいかは見ない（申告と同梱の文が食い違っても分からない）
 * - 自作の画像と効果音は対象外。読み上げの音声（AivisSpeech で合成）は、出所と条件を表記の冒頭と README に書く
 *
 * 表記に版は書かない。書くと、中身が変わらない版上げのたびに Renovate の PR が赤くなる。
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isDirectRun } from "./lib/direct-run.mjs";
import { findEmptyScanDimensions } from "./lib/scan-targets.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NOTICES_PATH = "apps/landing/public/third-party-licenses.txt";
const FONTS_DIR = "packages/ui/src/fonts";
const RESET_CSS_PATH = "apps/timer-web/src/styles/reset.css";

/**
 * 配信する JS に自分の補助のコードを差し込むビルド道具（Vite の先読み・Rolldown のモジュール変換）。
 * devDependencies なので `pnpm licenses list --prod` には出ない。
 */
const BUILD_TOOLS = ["vite", "rolldown"];

/**
 * Rolldown のモジュール変換の補助は esbuild のコードを元にしている。esbuild は依存に入らないので、
 * 公式の文（github.com/evanw/esbuild の LICENSE.md・2026-12-25 に取得）を写して置く。
 */
const ESBUILD_LICENSE_PATH = "scripts/licenses/LICENSE-esbuild.txt";

/** 依存に許すライセンス。足すときは、本体の MIT と一緒に配れるかを確かめてから足す。 */
const ALLOWED_LICENSES = new Set(["MIT", "ISC"]);

const RULE = "=".repeat(72);
const LICENSE_FILE = /^(licen[sc]e|copying)([-.]|$)/i;

/**
 * @typedef {{ name: string, license: string, text: string | null, platformBinary: boolean }} LicenseEntry
 */

/** `pnpm licenses list --json` の出力を、置き場 1 つにつき 1 件へ開く。JSON でなければ投げる。 */
export function parseLicensesOutput(stdout) {
  return Object.entries(JSON.parse(stdout)).flatMap(([license, packages]) =>
    packages.flatMap(({ name, paths }) => paths.map((dir) => ({ name, license, dir }))),
  );
}

/** 許可していないライセンスと、ライセンス文の欠けを挙げる。 */
export function findLicenseProblems(entries) {
  return entries.flatMap(({ name, license, text }) => {
    const problems = [];
    if (!ALLOWED_LICENSES.has(license)) problems.push(`${name}: 許可していないライセンスです（${license}）`);
    if (!text?.trim()) problems.push(`${name}: ライセンス文が同梱されていません`);
    return problems;
  });
}

/** ビルド道具のライセンス文から、本体の MIT の文だけを取り出す。
 * 道具が抱える依存の一覧は落とす。配信物に入る補助のコードの元になったもの（esbuild）は、別に載せる（`ESBUILD_LICENSE_PATH`）。 */
export function extractCoreLicense(text) {
  const [core] = text.replaceAll("\r\n", "\n").split(/^# Licenses of bundled dependencies$/m);
  const start = core.indexOf("MIT License\n");
  if (start < 0) throw new Error("ビルド道具のライセンス文に MIT License が見つかりません");
  return core.slice(start).trim();
}

/** CSS のコメントに写した MIT の許諾文を取り出す。 */
export function extractLicenseComment(css) {
  const m = /^ \* (MIT License\n[\s\S]*?)\s*\*\//m.exec(css.replaceAll("\r\n", "\n"));
  if (!m) throw new Error("CSS のコメントに MIT License の許諾文が見つかりません");
  return m[1].replace(/^ \* ?/gm, "");
}

/**
 * 表記の本文を作る。同じ入力なら並びに依らず同じ字になる。
 * OS ごとの実行ファイル（`platformBinary`）は入れた環境で顔ぶれが変わり、配信もしないので載せない。
 */
export function renderNotices(entries) {
  const sections = entries
    .filter((e) => !e.platformBinary)
    .map((e) => `${RULE}\n${e.name} (${e.license})\n${RULE}\n\n${(e.text ?? "").replaceAll("\r\n", "\n").trim()}\n`);
  const unique = [...new Set(sections)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return [
    "Tasuki が使っているソフトウェアと書体のライセンス\n" +
      "Third-party software and fonts used by Tasuki\n\n" +
      "Tasuki 本体のライセンスは MIT です: https://github.com/tomohiroJin/tasuki-tools/blob/main/LICENSE\n\n" +
      "読み上げの音声は AivisSpeech で合成しました。音声モデルのライセンスは ACML 1.0 です（禁止事項があります）:\n" +
      "https://github.com/Aivis-Project/ACML/blob/master/ACML-1.0.md\n",
    ...unique,
  ].join("\n");
}

/** 置き場から、同梱のライセンス文と、OS を限る実行ファイルかどうかを読む。 */
function readPackage({ name, license, dir }) {
  const files = fs.readdirSync(dir).filter((f) => LICENSE_FILE.test(f)).sort();
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  return {
    name,
    license,
    text: files.length > 0 ? files.map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n") : null,
    platformBinary: Boolean(manifest.os ?? manifest.cpu),
  };
}

function readDependencies() {
  const stdout = execFileSync("pnpm", ["-r", "licenses", "list", "--prod", "--json"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return parseLicensesOutput(stdout).map(readPackage);
}

/** ビルド道具のライセンス。Rolldown は Vite の依存なので、Vite の実体の隣から読む。 */
function readBuildTools() {
  const viteDir = fs.realpathSync(path.join(REPO_ROOT, "apps/landing/node_modules/vite"));
  const esbuild = {
    name: "esbuild (Rolldown の補助のコードの元)",
    license: "MIT",
    text: fs.readFileSync(path.join(REPO_ROOT, ESBUILD_LICENSE_PATH), "utf8"),
    platformBinary: false,
  };
  const tools = BUILD_TOOLS.map((name) => {
    const { license, text } = readPackage({ name, license: "MIT", dir: path.join(viteDir, "..", name) });
    return { name, license, text: extractCoreLicense(text ?? ""), platformBinary: false };
  });
  return [...tools, esbuild];
}

/** 依存としては現れない同梱物（自己ホストの書体・写した CSS）。 */
function readBundled() {
  const fontsDir = path.join(REPO_ROOT, FONTS_DIR);
  const fonts = fs
    .readdirSync(fontsDir)
    .map((f) => ({ f, name: /^LICENSE-(.+)-OFL\.txt$/.exec(f)?.[1] }))
    .filter(({ name }) => name !== undefined)
    .map(({ f, name }) => ({
      name,
      license: "OFL-1.1",
      text: fs.readFileSync(path.join(fontsDir, f), "utf8"),
      platformBinary: false,
    }));
  const css = fs.readFileSync(path.join(REPO_ROOT, RESET_CSS_PATH), "utf8");
  return {
    fonts,
    styles: [{ name: "Tailwind CSS (preflight.css)", license: "MIT", text: extractLicenseComment(css), platformBinary: false }],
  };
}

function main() {
  const dependencies = readDependencies();
  const { fonts, styles } = readBundled();
  const summary = `実行時の依存 ${dependencies.length} 件 / 書体 ${fonts.length} 件`;
  console.log(`[audit-third-party-licenses] 走査対象: ${summary}`);

  const empty = findEmptyScanDimensions([
    { label: "実行時の依存", count: dependencies.length },
    { label: "書体", count: fonts.length },
  ]);
  if (empty.length > 0) {
    console.error(`[audit-third-party-licenses] 走査対象が 0 件です（${empty.join(" / ")}）。検査が空振りしています`);
    process.exitCode = 1;
    return;
  }

  const omitted = dependencies.filter((d) => d.platformBinary).map((d) => d.name);
  if (omitted.length > 0) console.log(`[audit-third-party-licenses] OS ごとの実行ファイルとして表記から除く: ${omitted.join(", ")}`);

  const problems = findLicenseProblems(dependencies);
  const expected = renderNotices([...dependencies, ...readBuildTools(), ...fonts, ...styles]);
  const noticesFile = path.join(REPO_ROOT, NOTICES_PATH);
  if (problems.length === 0 && process.argv.includes("--write")) fs.writeFileSync(noticesFile, expected);

  const actual = fs.existsSync(noticesFile) ? fs.readFileSync(noticesFile, "utf8") : null;
  if (actual !== expected) {
    problems.push(
      `${NOTICES_PATH}: いまの依存と一致しません。\`node scripts/audit-third-party-licenses.mjs --write\` で作り直してください`,
    );
  }

  if (problems.length > 0) {
    console.error(`[audit-third-party-licenses] 問題があります（${problems.length} 件）`);
    for (const p of problems) console.error(`  ${p}`);
    process.exitCode = 1;
    return;
  }
  console.log(`[audit-third-party-licenses] OK（${summary}）`);
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
