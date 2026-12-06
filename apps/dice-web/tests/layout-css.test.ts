/**
 * ダイスの段組みの CSS の契約（#725 設計 §12.2 の改定・2026-12-06）。
 * 広い幅（64rem 以上）は、盤を左・入力を右の列・ログを下に置く。積む幅（64rem 未満）は 盤 → 入力 → ログ の 1 列（2026-12-06 の積む幅の決め）。
 * どちらも DOM の順（入力 → 盤 → ログ）は変えず、格子の置き場だけで見た目を変える。
 * 配置の結果（盤と入力の並び・1 画面に収まること）は E2E（`dice-input.spec.ts`・`dice-stage.spec.ts`・`dice-result.spec.ts`）が測る。
 */
import { describe, expect, it } from 'vitest';
import { foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';

const css = read('src/index.css');
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
const stageCss = read('src/stage.css');

describe('広い幅の段組み（盤を左・入力を右の列・ログを下）', () => {
  it('Given 64rem 以上 / When .dice-workspace の規則を読む / Then 格子の置き場は 盤・入力 の 1 段目と、全幅のログの 2 段目', () => {
    const body = foundBody(rulesOf(css, '.dice-workspace'), '.dice-workspace');
    expect(body).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\) var\(--dice-form-w\);/);
    expect(body).toMatch(/'stage form'\s+'log log'/);
    expect(foundBody(rulesOf(css, '.dice-workspace > .dice-form'), 'form')).toMatch(/grid-area:\s*form;/);
    expect(foundBody(rulesOf(css, '.dice-workspace > .dice-stage-area'), 'stage')).toMatch(/grid-area:\s*stage;/);
    expect(foundBody(rulesOf(css, '.dice-workspace > .dice-log'), 'log')).toMatch(/grid-area:\s*log;/);
  });

  it('Given 盤の区画 / When 高さを読む / Then 入力の列と同じ変数（--dice-stage-h）で決め、画面の高さから引く式に下限と上限を付ける（生の px を書かない）', () => {
    const body = foundBody(rulesOf(css, '.dice-workspace'), '.dice-workspace');
    expect(body).toMatch(/--dice-stage-h:\s*clamp\(\d+rem,\s*calc\(100dvh - \d+rem\),\s*\d+rem\);/);
    expect(foundBody(rulesOf(css, '.dice-workspace > .dice-stage-area'), 'stage')).toMatch(/block-size:\s*var\(--dice-stage-h\);/);
    expect(code).not.toMatch(/(?:block-size|height):\s*[\d.]+px/);
  });

  it('Given 積む幅（64rem 未満） / When 規則を読む / Then 見た目の順は 盤 → 入力 → ログの 1 列で、格子の置き場は基本の規則に書く（64rem 以上の @media だけでない）', () => {
    // @media の外の規則（積む幅）で、列は 1 列・置き場は 盤 → 入力 → ログ。広い幅の変数（列の幅・盤の区画の高さ）は持たない
    const outside = code.replace(/@media[^{]*\{[\s\S]*?\n\}/g, '');
    const base = /\.dice-workspace\s*\{([^}]*)\}/.exec(outside)?.[1] ?? '';
    expect(base).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\);/);
    expect(base).toMatch(/grid-template-areas:\s*'stage'\s+'form'\s+'log';/);
    expect(base).not.toMatch(/--dice-stage-h|--dice-form-w/);
    expect(/\.dice-workspace > \.dice-stage-area\s*\{([^}]*)\}/.exec(outside)?.[1]).toMatch(/grid-area:\s*stage;/);
    expect(/\.dice-workspace > \.dice-form\s*\{([^}]*)\}/.exec(outside)?.[1]).toMatch(/grid-area:\s*form;/);
    expect(/\.dice-workspace > \.dice-log\s*\{([^}]*)\}/.exec(outside)?.[1]).toMatch(/grid-area:\s*log;/);
  });

  it('Given 積む幅の盤の高さ / When 変数を読む / Then 画面の高さの割合に下限と上限を付けた式で決める（生の px を書かない）', () => {
    const base = /\.dice-workspace\s*\{([^}]*)\}/.exec(code.replace(/@media[^{]*\{[\s\S]*?\n\}/g, ''))?.[1] ?? '';
    expect(base).toMatch(/--dice-board-h:\s*clamp\(\d+rem,\s*\d+dvh,\s*\d+rem\);/);
  });

  it('Given 3D の盤 / When 規則を読む / Then 積む幅は盤の高さの変数（--dice-board-h）、広い幅は高さを盤の区画に任せる（縦横比は決めない）', () => {
    const bodies = rulesOf(stageCss, '.dice-stage3d-board');
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toMatch(/block-size:\s*var\(--dice-board-h\);/);
    expect(bodies[0]).not.toMatch(/aspect-ratio/);
    expect(bodies[1]).toMatch(/block-size:\s*auto;/);
  });

  it('Given 積む幅の数字の盤 / When 規則を読む / Then 3D の盤と同じ最低の高さを持ち、空のときは同じ床と縁の箱になる（3D へ替わる前後で入力が跳ねない）', () => {
    const resultCss = read('src/result.css');
    const stage = foundBody(rulesOf(resultCss, '.dice-stage'), '.dice-stage');
    expect(stage).toMatch(/min-block-size:\s*var\(--dice-board-h\);/);
    const empty = foundBody(rulesOf(resultCss, '.dice-stage:has(> .dice-hint)'), '.dice-stage:has(> .dice-hint)');
    expect(empty).toMatch(/background:\s*var\(--felt-800\);/);
    expect(empty).toMatch(/border:\s*var\(--space-3\) solid var\(--felt-950\);/);
  });

  it('Given まだ振られていない盤 / When 空の盤の規則を読む / Then 床と縁は語彙のトークンで描く（生の色を書かない）', () => {
    const body = foundBody(rulesOf(stageCss, '.dice-stage3d-board--empty'), '.dice-stage3d-board--empty');
    expect(body).toMatch(/background:\s*var\(--felt-800\);/);
    expect(body).toMatch(/border:\s*var\(--space-3\) solid var\(--felt-950\);/);
    expect(body).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});
