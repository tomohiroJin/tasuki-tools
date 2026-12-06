/**
 * ダイスの段組みの CSS の契約（#725 設計 §12.2 の改定・2026-12-06）。
 * 広い幅（64rem 以上）は、盤を左・入力を右の列・ログを下に置く。DOM の順（入力 → 盤 → ログ）は変えず、格子の置き場だけで見た目を変える。
 * 配置の結果（盤と入力が横に並び、1 画面に収まること）は E2E（`dice-input.spec.ts`・`dice-stage.spec.ts`・`dice-result.spec.ts`）が測る。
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

  it('Given 積む幅（64rem 未満） / When 規則を読む / Then 格子の置き場は 64rem 以上の @media の中だけ（DOM の順の 1 列のまま）', () => {
    // @media の外の `.dice-workspace`（基本の規則）には、列・置き場・高さの指定が無い
    const outside = code.replace(/@media[^{]*\{[\s\S]*?\n\}/g, '');
    const base = /\.dice-workspace\s*\{([^}]*)\}/.exec(outside)?.[1] ?? '';
    expect(base).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\);/);
    expect(base).not.toMatch(/grid-template-areas|--dice-stage-h|--dice-form-w/);
    expect(outside).not.toMatch(/grid-area/);
  });

  it('Given 3D の盤 / When 広い幅の規則を読む / Then 縦横比と高さの上限を外し、箱の大きさは盤の区画が決める（積む幅は 4:3・画面の 7 割まで）', () => {
    const bodies = rulesOf(stageCss, '.dice-stage3d-board');
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toMatch(/aspect-ratio:\s*4 \/ 3;/);
    expect(bodies[0]).toMatch(/max-block-size:\s*70dvh;/);
    expect(bodies[1]).toMatch(/aspect-ratio:\s*auto;/);
    expect(bodies[1]).toMatch(/max-block-size:\s*none;/);
  });
});
