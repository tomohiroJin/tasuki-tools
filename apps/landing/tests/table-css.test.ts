/**
 * 卓の部品の CSS（#739）。jsdom は @media も寸法も解かないので、書いてある宣言そのものを読む。
 * 実際の見え方（重なり・はみ出し・コントラスト）は E2E が見る。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { mediaBlock, mediaBlocks, only, outsideMedia, rules, stripComments } from '@tasuki/test-css';

const read = (file: string): string => readFileSync(path.resolve(__dirname, '../src', file), 'utf8');
const indexCss = read('index.css');
const tableCss = read('table/table.css');

describe('玄関の CSS の読み込み（#739）', () => {
  it('Given index.css / When 読み込みを読む / Then @tasuki/ui の次に ./table/table.css を読む', () => {
    const imports = [...stripComments(indexCss).matchAll(/@import\s+['"]([^'"]+)['"]\s*;/g)].map((m) => m[1]);
    expect(imports).toEqual(['@tasuki/ui', './table/table.css']);
  });
});

describe('起伏の層（#739）', () => {
  const relief = only(rules(outsideMedia(tableCss)), 'body::before');

  it('Given 起伏の層 / When body::before の規則を読む / Then 空の content・absolute・inset 0・z-index -1・pointer-events none', () => {
    expect(relief).toMatch(/content:\s*""/);
    expect(relief).toMatch(/position:\s*absolute\s*;/);
    expect(relief).toMatch(/inset:\s*0\s*;/);
    expect(relief).toMatch(/z-index:\s*-1\s*;/);
    expect(relief).toMatch(/pointer-events:\s*none\s*;/);
  });

  it('Given 起伏の層 / When 色とマスクを読む / Then 地はトークン・background-image は無く、マスクは feDiffuseLighting と stitchTiles を含む SVG のデータ URL', () => {
    expect(relief).toMatch(/background-color:\s*var\(--felt-sink\)\s*;/);
    expect(relief).not.toMatch(/background-image/);
    const mask = /mask-image:\s*url\("(data:image\/svg\+xml,[^"]+)"\)/.exec(relief)?.[1];
    expect(mask, 'マスクが SVG のデータ URL').toBeDefined();
    expect(mask).toContain('feDiffuseLighting');
    expect(mask).toContain("stitchTiles='stitch'");
    // 色は SVG の中に書かない（CSS のトークンで当てる）
    expect(decodeURIComponent(mask ?? '')).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i);
  });

  it('Given 玄関の CSS（2 ファイル） / When 全部の宣言を読む / Then position: fixed と background-attachment が無い', () => {
    for (const css of [indexCss, tableCss]) {
      const plain = stripComments(css);
      expect(plain).not.toMatch(/position:\s*fixed/);
      expect(plain).not.toMatch(/background-attachment/);
    }
  });

  it('Given 印刷・強制カラー・コントラストを上げる設定 / When 規則を読む / Then どれも body::before を display: none にする', () => {
    for (const head of ['@media print', '@media (forced-colors: active)', '@media (prefers-contrast: more)']) {
      expect(only(rules(mediaBlock(tableCss, head)), 'body::before'), head).toMatch(/display:\s*none\s*;/);
    }
  });
});

describe('レール・象嵌・縫い目（#739）', () => {
  it('Given 40rem 未満の卓 / When 規則を読む / Then 左右のレールと左右の内側の余白を持たない', () => {
    const base = only(rules(outsideMedia(tableCss)), '.felt-table');
    expect(base).toMatch(/border-inline-width:\s*0\s*;/);
    expect(base).toMatch(/padding-inline:\s*0\s*;/);
    expect(base).toMatch(/border-block-width:\s*var\(--space-1\)\s*;/);
    // 40rem 以上で四辺のレールと内側の余白を持つ（下の段で足される）
    const wide = only(rules(mediaBlock(tableCss, '@media (width >= 40rem)')), '.felt-table');
    expect(wide).toMatch(/border-width:\s*var\(--space-3\)\s*;/);
    expect(wide).toMatch(/padding-inline:\s*var\(--space-4\)\s*;/);
  });

  it('Given 区画 / When 規則を読む / Then .table-zone はコンテナ table-zone を名乗り、縦の並びで gap は --space-3', () => {
    const zone = only(rules(outsideMedia(tableCss)), '.table-zone');
    expect(zone).toMatch(/container:\s*table-zone\s*\/\s*inline-size\s*;/);
    expect(zone).toMatch(/flex-direction:\s*column\s*;/);
    expect(zone).toMatch(/gap:\s*var\(--space-3\)\s*;/);
  });

  it('Given 区画の並び / When 規則を読む / Then 既定は縦に積み、64rem 以上で 2 列の格子（40rem の段では 2 列にしない）', () => {
    const base = only(rules(outsideMedia(tableCss)), '.table-zones');
    expect(base).toMatch(/flex-direction:\s*column\s*;/);
    expect(base).not.toMatch(/grid-template-columns/);
    // 64rem の段は節ごとに分けて書いてあるので、同じ頭を全部つないで読む
    expect(only(rules(mediaBlocks(tableCss, '@media (width >= 64rem)')), '.table-zones')).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)\s*;/);
    expect(rules(mediaBlock(tableCss, '@media (width >= 40rem)')).map((r) => r.selector)).not.toContain('.table-zones');
  });

  it('Given 在席の行 / When 規則を読む / Then 札の中は --coal-soft・小道具の中は --ivory-dim で、字の大きさは --font-size-xs', () => {
    const list = rules(outsideMedia(tableCss));
    const card = only(list, '.tool-presence');
    const prop = only(list, '.hub-prop-presence');
    expect(card).toMatch(/color:\s*var\(--coal-soft\)\s*;/);
    expect(prop).toMatch(/color:\s*var\(--ivory-dim\)\s*;/);
    for (const body of [card, prop]) expect(body).toMatch(/font-size:\s*var\(--font-size-xs\)\s*;/);
  });

  it('Given 卓の部品の規則 / When 色と余白を読む / Then 生の色も生の余白も無く、トークンだけ', () => {
    // マスクのデータ URL は別の検査で読む。ここでは宣言の値だけを見る
    const plain = stripComments(tableCss).replace(/mask-image:\s*url\([^)]*\)\s*;/g, '');
    const bodies = [...plain.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1] ?? '');
    const declarations = bodies.flatMap((body) => body.split(';').map((d) => d.trim()).filter((d) => d !== ''));
    expect(declarations.length).toBeGreaterThan(20);
    for (const declaration of declarations) {
      const [property = '', ...rest] = declaration.split(':');
      const value = rest.join(':').trim();
      expect(declaration, '生の色').not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch)\(/i);
      if (/^(?:color|background(?:-color)?|border(?:-[a-z]+)?-color|fill|stroke|outline-color)$/.test(property.trim())) {
        expect(value, `${property} はトークンか、色を持たない語`).toMatch(/^(?:var\(--[a-z0-9-]+\)|currentColor|none|transparent|inherit)$/);
      }
      if (/^(?:margin|padding|gap|row-gap|column-gap)(?:-[a-z]+)*$/.test(property.trim())) {
        const left = value
          .replace(/var\(--[a-z0-9-]+\)/g, '')
          .replace(/\b(?:auto|0|calc)\b/g, '')
          .replace(/[\s*+\-()]/g, '');
        expect(left, `${property} の生の値`).toBe('');
      }
    }
  });
});

describe('動きを減らす設定（#739）', () => {
  it('Given 動きを減らす設定 / When 規則を読む / Then .hand li .tool-card の :hover と :focus-visible の transform が none', () => {
    const block = mediaBlock(indexCss, '@media (prefers-reduced-motion: reduce)');
    const body = only(rules(block), '.hand li .tool-card:hover, .hand li .tool-card:focus-visible');
    expect(body).toMatch(/transform:\s*none\s*;/);
  });
});
