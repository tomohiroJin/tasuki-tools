/**
 * サイトのフッター（`.ui-site-footer`・#738）の CSS の契約。
 *
 * 見た目の合否は E2E が測る。ここは、リンクの当たりが 44px を割らないこと・
 * 部品層から読まれていること・フッターの高さのトークンが実際の高さと合うこと・
 * 器（`.ui-page`）が 64rem 以上でフッターの分を下の余白から引くことを字面で固定する。
 * 規則が見つからないまま緑にならないよう、`foundBody` で件数を見る。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { foundBody, rulesOf } from '@tasuki/test-css/css-rules';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = (p) => readFileSync(root + p, 'utf8');
const css = read('packages/ui/src/components/site-footer.css');
const shape = read('packages/ui/src/tokens/shape.css');
const layout = read('packages/ui/src/components/layout.css');

/** `--name: 1.25rem;` の rem 値（トークンの宣言から読む）。 */
function remOf(name) {
  const m = new RegExp(`${name}:\\s*([0-9.]+)rem;`).exec(shape);
  assert.ok(m, `${name} が shape.css に見つからない`);
  return Number(m[1]);
}

/** 宣言の値が `var(--token)` のとき、そのトークンの rem 値。 */
function declaredRem(body, prop) {
  const m = new RegExp(`${prop}:\\s*var\\((--[a-z0-9-]+)\\);`).exec(body);
  assert.ok(m, `${prop} が var(--…) で書かれていない`);
  return remOf(m[1]);
}

test('Given site-footer.css / When リンクの規則を読む / Then min-block-size・min-inline-size が --tap-target（2.75rem）', () => {
  const body = foundBody(rulesOf(css, '.ui-site-footer a'), '.ui-site-footer a');
  assert.match(body, /min-block-size:\s*var\(--tap-target\);/);
  // 「使い方」のような短い字は、幅が 44px に届かない（320px の E2E で 39×44 だった）
  assert.match(body, /min-inline-size:\s*var\(--tap-target\);/);
});

test('Given site-footer.css / When 並びの規則を読む / Then リンクは ul に入れず、nav の中で折り返し、行の間を空ける', () => {
  const body = foundBody(rulesOf(css, '.ui-site-footer nav'), '.ui-site-footer nav');
  assert.match(body, /display:\s*flex;/);
  assert.match(body, /flex-wrap:\s*wrap;/);
  // 行の間（row-gap）が 0 だと、320px で折り返した行どうしが接する（隣り合うブロックの間の下限 4px を割る）
  assert.match(body, /gap:\s*var\(--space-[2-9]\)\s+var\(--space-\d\);/);
  assert.equal(rulesOf(css, '.ui-site-footer ul').length, 0);
});

test('Given site-footer.css と shape.css / When 1 行の高さを足す / Then --site-footer-block-size（3.75rem）に等しい', () => {
  const footer = foundBody(rulesOf(css, '.ui-site-footer'), '.ui-site-footer');
  const link = foundBody(rulesOf(css, '.ui-site-footer a'), '.ui-site-footer a');
  const total = declaredRem(footer, 'margin-block-start') + 2 * declaredRem(footer, 'padding-block') + declaredRem(link, 'min-block-size');
  assert.equal(remOf('--site-footer-block-size'), total);
});

test('Given layout.css / When 器の規則を読む / Then 64rem 以上で、下の余白（4rem）からフッターの高さを引く', () => {
  const bodies = rulesOf(layout, '.ui-page');
  assert.ok(
    bodies.some((b) => /padding-block-end:\s*calc\(var\(--space-6\) \* 2 - var\(--site-footer-block-size, 0rem\)\);/.test(b)),
    `.ui-page の padding-block-end がフッターの高さを引いていない:\n${bodies.join('\n---\n')}`,
  );
  // 引く規則は 64rem 以上の @media の中だけ（64rem 未満は、ページが伸びてよいので引かない）
  assert.match(layout, /@media \(width >= 64rem\) \{\s*\.ui-page \{\s*padding-block-end:/);
  assert.equal(remOf('--space-6') * 2, 4);
});

test('Given components/index.css / When import を読む / Then site-footer.css を読む', () => {
  assert.match(read('packages/ui/src/components/index.css'), /@import '\.\/site-footer\.css';/);
});
