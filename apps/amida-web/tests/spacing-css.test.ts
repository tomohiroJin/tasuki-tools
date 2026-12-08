/**
 * 画面の CSS の契約（ADR 0035・`packages/ui/README.md`「画面を組む」）。部品の CSS の契約は `packages/ui` の試験、
 * 配置の結果は E2E が見る。アプリ自身の試験が自分の CSS を読む（部品の試験がアプリを読むと依存の向きが逆になる）。
 */
import { describe, expect, it } from 'vitest';
import { collectRules, foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';

const css = read('src/index.css');
/** コメントを除いた CSS（説明の字を規則と取り違えない） */
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');

describe('余白の持ち主の約束（画面の CSS）', () => {
  it('Given あみだの CSS / When 規則を読む / Then 縦の間は親の gap が持ち、子に縦の外側の余白を持たせない（例外は共通の見出し 1 つ）', () => {
    const rules = collectRules(css);
    const withBlockMargin = rules.filter((rule) => /margin-(block|top|bottom)/.test(rule.body)).map((rule) => rule.selectors.join(', '));
    expect(withBlockMargin).toEqual(['.ui-room-header']);
    expect(rules.length).toBeGreaterThan(10);
  });

  it('Given 区画の並び / When 規則を読む / Then 画面の骨組みは、区画どうしの間（--space-5）を gap で持つ', () => {
    expect(foundBody(rulesOf(css, '.amida-room'), '.amida-room')).toMatch(/gap:\s*var\(--space-5\);/);
  });
});

describe('幅の段とトークンの約束', () => {
  it('Given あみだの CSS / When @media を探す / Then 幅の境目を自前で持たない', () => {
    expect([...code.matchAll(/@media\s*([^{]+)\{/g)]).toEqual([]);
  });

  it('Given あみだの CSS / When 色と字の大きさを探す / Then 生の色と px・rem の字の大きさを書かない', () => {
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/);
    const fontSizes = [...code.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]);
    expect(fontSizes.length).toBeGreaterThan(2);
    expect(fontSizes.filter((value) => !/^var\(--font-size-(xs|sm|base|lg|xl)\)$/.test(value ?? ''))).toEqual([]);
  });

  it('Given 押せる部品（チェック・列のボタン） / When 規則を読む / Then 押せる大きさ（--tap-target）を下回らない', () => {
    expect(foundBody(rulesOf(css, '.amida-check'), '.amida-check')).toMatch(/min-height:\s*var\(--tap-target\);/);
    expect(foundBody(rulesOf(css, '.amida-line'), '.amida-line')).toMatch(/min-height:\s*var\(--tap-target\);/);
  });

  it('Given 列の並び・図・表 / When 規則を読む / Then 狭い幅で横に送れる（横のスクロール）', () => {
    expect(foundBody(rulesOf(css, '.amida-scroll'), '.amida-scroll')).toMatch(/overflow-x:\s*auto;/);
  });

  it('Given たどる線 / When 規則を読む / Then 動かすのは修飾のときだけで、長さと遅れは変数から読む（既定は描き終えた姿）', () => {
    expect(foundBody(rulesOf(css, '.amida-ladder-trace'), '.amida-ladder-trace')).toMatch(/stroke-dashoffset:\s*0;/);
    expect(foundBody(rulesOf(css, '.amida-ladder-trace'), '.amida-ladder-trace')).not.toMatch(/animation/);
    expect(foundBody(rulesOf(css, '.amida-ladder-trace--moving'), '.amida-ladder-trace--moving')).toMatch(
      /animation:\s*amida-trace var\(--amida-trace-ms\) linear var\(--amida-trace-delay\) both;/,
    );
  });

  it('Given 結果の表 / When 規則を読む / Then 見出しと「入れ替える」の列は折り返さない（折り返すと 320px で行き先とメンバーの列が 1 字ずつの幅に縮む。#735 の実画面）', () => {
    expect(foundBody(rulesOf(css, '.amida-table thead th'), '.amida-table thead th')).toMatch(/white-space:\s*nowrap;/);
    expect(foundBody(rulesOf(css, '.amida-table-swap'), '.amida-table-swap')).toMatch(/white-space:\s*nowrap;/);
  });

  it('Given 知らせの置き場 / When 規則を読む / Then 文言が無いときも 1 行分の高さを持つ', () => {
    expect(foundBody(rulesOf(css, '.amida-notice'), '.amida-notice')).toMatch(/min-block-size:\s*1lh;/);
  });
});
