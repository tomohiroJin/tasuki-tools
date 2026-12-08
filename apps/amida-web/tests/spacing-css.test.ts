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
  it('Given あみだの CSS / When @media を探す / Then 幅の境目は共通の 2 つ（40rem・64rem）の範囲構文だけで、ほかは動きと色の設定だけ', () => {
    const queries = [...code.matchAll(/@media\s*([^{]+)\{/g)].map((m) => (m[1] ?? '').trim());
    const allowed = ['(width < 40rem)', '(width >= 40rem)', '(width >= 64rem)', '(prefers-reduced-motion: reduce)', '(forced-colors: active)'];
    expect(queries.filter((query) => !allowed.includes(query))).toEqual([]);
    expect(queries.length).toBeGreaterThan(3);
  });

  it('Given あみだの CSS / When 色と字の大きさを探す / Then 生の色と px・rem の字の大きさを書かない', () => {
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/);
    const fontSizes = [...code.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]);
    expect(fontSizes.length).toBeGreaterThan(2);
    expect(fontSizes.filter((value) => !/^var\(--font-size-(xs|sm|base|lg|xl)\)$/.test(value ?? ''))).toEqual([]);
  });

  it('Given 押せる部品（割り振る人の札・切り替え・回数・名前の札の置き場） / When 規則を読む / Then 押せる大きさ（--tap-target）を下回らない', () => {
    expect(foundBody(rulesOf(css, '.su-member'), '.su-member')).toMatch(/min-block-size:\s*var\(--tap-target\);/);
    expect(foundBody(rulesOf(css, '.amida-view'), '.amida-view')).toMatch(/min-block-size:\s*var\(--tap-target\);/);
    expect(foundBody(rulesOf(css, '.su-switch'), '.su-switch')).toMatch(/min-block-size:\s*var\(--tap-target\);/);
    expect(foundBody(rulesOf(css, '.su-step'), '.su-step')).toMatch(/block-size:\s*var\(--tap-target\);/);
  });

  it('Given 盤 / When 規則を読む / Then 横には送らない（盤の置き場は横にはみ出さない）・縦の送りだけを許す', () => {
    const host = foundBody(rulesOf(css, '.amida-board-host'), '.amida-board-host');
    expect(host).toMatch(/overflow-x:\s*hidden;/);
    expect(host).toMatch(/overflow-y:\s*auto;/);
    expect(host).toMatch(/scrollbar-gutter:\s*stable;/);
  });

  it('Given 舞台 / When 規則を読む / Then 高さは画面の高さから決める（段で変わらない）・用意の段だけ狭い幅で自然に伸びる', () => {
    expect(foundBody(rulesOf(css, '.amida-stage'), '.amida-stage')).toMatch(/block-size:\s*clamp\(20rem, calc\(100dvh - var\(--amida-chrome\)\), 54rem\);/);
    expect(code).toMatch(/\.amida-frame\[data-step='setup'\] \.amida-stage\s*\{\s*block-size:\s*auto;/);
  });

  it('Given たどる線 / When 規則を読む / Then 動かすのは修飾のときだけで、長さと遅れは変数から読む（既定は描き終えた姿）', () => {
    expect(foundBody(rulesOf(css, '.bd-trace--run'), '.bd-trace--run')).toMatch(/stroke-dashoffset:\s*0;/);
    expect(foundBody(rulesOf(css, '.bd-trace--run'), '.bd-trace--run')).not.toMatch(/animation/);
    expect(foundBody(rulesOf(css, '.bd-trace--moving'), '.bd-trace--moving')).toMatch(
      /animation:\s*amida-trace var\(--amida-trace-ms\) linear var\(--amida-trace-delay\) both;/,
    );
  });

  it('Given 知らせ・帯 / When 規則を読む / Then 知らせは高さが固定・帯は押せる大きさの 1 段分を常に確保する（段の間で枠が動かない）', () => {
    expect(foundBody(rulesOf(css, '.amida-readout'), '.amida-readout')).toMatch(/block-size:\s*3\.5rem;/);
    expect(foundBody(rulesOf(css, '.amida-actions'), '.amida-actions')).toMatch(/min-block-size:\s*var\(--tap-target\);/);
  });

  it('Given 結果の「誰がどれか」 / When 規則を読む / Then 「入れ替える」の欄は折り返さない（折り返すと狭い幅で札が崩れる。#735 の実画面）', () => {
    expect(foundBody(rulesOf(css, '.amida-table-swap'), '.amida-table-swap')).toMatch(/white-space:\s*nowrap;/);
  });

  it('Given 知らせの置き場 / When 規則を読む / Then 文言が無いときも 1 行分の高さを持つ', () => {
    expect(foundBody(rulesOf(css, '.amida-notice'), '.amida-notice')).toMatch(/min-block-size:\s*1lh;/);
  });
});
