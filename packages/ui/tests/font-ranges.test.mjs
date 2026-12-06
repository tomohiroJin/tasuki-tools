/**
 * 書体の base 層と ext 層の `unicode-range` が重ならないことを検査する（#725）。
 *
 * ## なぜ必要か
 * 同じ family・太さの `@font-face` が複数あるとき、字が両方の範囲に入っていれば**後に書いた面（ext）が選ばれる**。
 * 実測（Chromium・2026-12-06）: 重なる字を 400・500 で 1 字描いただけで `zkgn-*-ext.woff2`（約 210KB）を引いた。
 * 重なりは base 層に字を足したのに ext の範囲を直し忘れたときにできる。ext を引かないはずの画面
 * （玄関・ダイスなど）で、E2E の「ext を引かない」が先に落ちるまで気づけない。範囲そのものをここで見る。
 *
 * 範囲の正本は `src/tokens/fonts.css`（base は `scripts/fonts/build-base-fonts.py` が生成し、ext は手で持つ）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FONTS_CSS = resolve(dirname(fileURLToPath(import.meta.url)), '../src/tokens/fonts.css');

/** `U+0020-007E,U+00A2` の形の範囲を、コードポイントの集合にする。 */
function parseRange(range) {
  const set = new Set();
  for (const part of range.split(',')) {
    const [from, to] = part.trim().replace(/^U\+/i, '').split('-');
    const start = Number.parseInt(from ?? '', 16);
    const end = to === undefined ? start : Number.parseInt(to, 16);
    for (let cp = start; cp <= end; cp += 1) set.add(cp);
  }
  return set;
}

/** `zkgn-<太さ>-<層>.woff2` の面ごとに、{ 太さ, 層, 字の集合 } を返す。 */
function zkgnFaces() {
  const css = readFileSync(FONTS_CSS, 'utf8');
  const faces = [];
  for (const [, block] of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const m = /url\('[^']*\/zkgn-(\d+)-(base|ext)\.woff2'\)/.exec(block ?? '');
    const range = /unicode-range:\s*([^;]+);/.exec(block ?? '')?.[1];
    if (m === null || range === undefined) continue;
    faces.push({ weight: m[1], layer: m[2], chars: parseRange(range) });
  }
  return faces;
}

test('base 層と ext 層の面が、太さごとに見つかる（見つからないまま緑になる偽の合格を防ぐ）', () => {
  const faces = zkgnFaces();
  assert.deepEqual(faces.filter((f) => f.layer === 'base').map((f) => f.weight).sort(), ['400', '500', '700']);
  assert.deepEqual(faces.filter((f) => f.layer === 'ext').map((f) => f.weight).sort(), ['400', '500']);
});

test('base 層と ext 層の unicode-range は、同じ太さで 1 字も重ならない', () => {
  const faces = zkgnFaces();
  for (const ext of faces.filter((f) => f.layer === 'ext')) {
    const base = faces.find((f) => f.layer === 'base' && f.weight === ext.weight);
    assert.ok(base !== undefined, `${ext.weight} の base 層が無い`);
    const both = [...ext.chars].filter((cp) => base.chars.has(cp)).sort((a, b) => a - b);
    assert.equal(
      both.length,
      0,
      `太さ ${ext.weight}: base と ext の両方に入る字（ext が選ばれて約 210KB を引く）: ${both.map((cp) => String.fromCodePoint(cp)).join('')}`,
    );
  }
});
