/**
 * DOM の環境（jsdom・happy-dom）で単体を流すパッケージは、どれも testTimeout を 20 秒にそろえる。
 *
 * 単体は turbo の cache を使わず、`pnpm test` のたびに全パッケージが並んで走る（turbo.json の "//"）。
 * 並ぶと jsdom の描画と userEvent が CPU を取り合い、単独では 0.3 秒の試験が既定の 5 秒を超えて落ちる
 * （2026-12-13 の実測: 同じ機械で別の作業ツリーの全件の単体が同時に走っていた時、main で 2 回流して 1 回、poker-web の 1 件が 5000ms で落ちた。別の枝でも landing・poker-web が同じ形で落ちた。
 * 1 本だけで流した 3 回では落ちず、いちばん遅い試験は 1.6 秒で、単独の約 8 倍だった。並列で作業する運用では、同時に走る全件は起きる）。
 * これまでは落ちたパッケージから 1 つずつ 20 秒を足してきた（timer-web・dice-web・track-web ほか 7 つ）。
 * 足していないパッケージが次に落ちるのを待たず、ここで全部にそろえて、新しいパッケージにも求める。
 * 試験の中身（何を確かめるか）は変えない。待つ上限だけをそろえる。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DOM_TEST_TIMEOUT_MS = 20000;

/** vitest の設定の本文から、DOM の環境か・testTimeout の値を読む（コメントは除いて読む）。 */
export function readVitestConfig(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const dom = /environment:\s*['"](jsdom|happy-dom)['"]/.test(code);
  const m = code.match(/testTimeout:\s*(\d+)/);
  return { dom, testTimeout: m ? Number(m[1]) : null };
}

function vitestConfigs() {
  const out = [];
  for (const group of ["apps", "packages"]) {
    for (const name of fs.readdirSync(path.join(REPO_ROOT, group))) {
      for (const file of ["vitest.config.ts", "vitest.config.mts", "vitest.config.js", "vitest.config.mjs"]) {
        const p = path.join(REPO_ROOT, group, name, file);
        if (fs.existsSync(p)) out.push(`${group}/${name}/${file}`);
      }
    }
  }
  return out;
}

test("DOM の環境で流す vitest の設定は、どれも testTimeout が 20000（全パッケージが並んで走っても既定の 5 秒で落ちない）", () => {
  const configs = vitestConfigs().map((rel) => ({ rel, ...readVitestConfig(fs.readFileSync(path.join(REPO_ROOT, rel), "utf8")) }));
  const dom = configs.filter((c) => c.dom);
  // 拾い方の空振りを止める（いまは 14 本。ここが 0 なら読み方が壊れている）
  assert.ok(dom.length >= 10, `DOM の環境の設定が ${dom.length} 本しか見つからない`);
  const wrong = dom.filter((c) => c.testTimeout !== DOM_TEST_TIMEOUT_MS).map((c) => `${c.rel}（testTimeout: ${c.testTimeout ?? "未設定＝5000"}）`);
  assert.deepEqual(wrong, []);
});

test("readVitestConfig は DOM の環境と testTimeout を読み、コメントの中は読まない", () => {
  assert.deepEqual(readVitestConfig("test: { environment: 'jsdom', testTimeout: 20000 }"), { dom: true, testTimeout: 20000 });
  assert.deepEqual(readVitestConfig('test: { environment: "happy-dom" }'), { dom: true, testTimeout: null });
  assert.deepEqual(readVitestConfig("test: { environment: 'node', testTimeout: 20000 }"), { dom: false, testTimeout: 20000 });
  assert.deepEqual(readVitestConfig("test: {\n  // testTimeout: 20000,\n  environment: 'jsdom',\n}"), { dom: true, testTimeout: null });
  assert.deepEqual(readVitestConfig("/* environment: 'jsdom' */ test: {}"), { dom: false, testTimeout: null });
});
