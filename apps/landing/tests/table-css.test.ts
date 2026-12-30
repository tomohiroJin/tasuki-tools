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
    // 3 つ目は #741 の持ち帰りの区画（main で足された）。読み込みの全部と順を固定する
    expect(imports).toEqual(['@tasuki/ui', './table/table.css', './takeaway.css']);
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
    const wide = only(rules(mediaBlocks(tableCss, '@media (width >= 40rem)')), '.felt-table');
    expect(wide).toMatch(/border-width:\s*var\(--space-3\)\s*;/);
    expect(wide).toMatch(/padding-inline:\s*var\(--space-4\)\s*;/);
    expect(only(rules(mediaBlocks(tableCss, '@media (width >= 64rem)')), '.felt-table')).toMatch(/padding-inline:\s*var\(--space-5\)\s*;/);
  });

  it('Given 卓の左右の内側の余白 / When 同じ要素に当たる .hub-tools の規則を読む / Then 横の余白を 0 に上書きしない（宣言が書いてあっても、後ろの規則に負けて 0px だった・#739）', () => {
    // `.felt-table` と `.hub-tools` は同じ要素（RoomChoice の section）。`.hub-tools` は同じ詳細度で index.css が後ろなので、
    // ここが padding の短縮形や padding-inline / left / right を持つと、卓の左右の余白（40rem 以上で --space-4・64rem 以上で --space-5）が効かなくなる
    for (const list of [rules(outsideMedia(indexCss)), ...['@media (width >= 40rem)', '@media (width >= 64rem)', '@media (width < 40rem)'].filter((head) => stripComments(indexCss).includes(head)).map((head) => rules(mediaBlocks(indexCss, head)))]) {
      for (const rule of list.filter((r) => r.selector === '.hub-tools')) {
        expect(rule.body, '.hub-tools は横の余白を決めない（縦は padding-block）').not.toMatch(/(?:^|[;\s])padding(?:-inline(?:-start|-end)?|-left|-right)?\s*:/);
      }
    }
    expect(only(rules(outsideMedia(indexCss)), '.hub-tools')).toMatch(/padding-block:\s*var\(--space-5\)\s*;/);
  });

  it('Given 区画 / When 規則を読む / Then .table-zone はコンテナ table-zone を名乗り、縦の並びで gap は --space-3', () => {
    const zone = only(rules(outsideMedia(tableCss)), '.table-zone');
    expect(zone).toMatch(/container:\s*table-zone\s*\/\s*inline-size\s*;/);
    expect(zone).toMatch(/flex-direction:\s*column\s*;/);
    expect(zone).toMatch(/gap:\s*var\(--space-3\)\s*;/);
  });

  it('Given 区画の並び / When 規則を読む / Then 既定は縦に積み、40rem 以上で 2 つの段（columns）・64rem 以上も 2 つの段のまま格子にしない（#766）', () => {
    const base = only(rules(outsideMedia(tableCss)), '.table-zones');
    expect(base).toMatch(/flex-direction:\s*column\s*;/);
    expect(base).not.toMatch(/grid-template-columns|columns:/);
    // 同じ頭の段は節ごとに分けて書いてあるので、全部つないで読む
    const mid = rules(mediaBlocks(tableCss, '@media (width >= 40rem)'));
    expect(only(mid, '.table-zones')).toMatch(/columns:\s*2\s+15rem\s*;/);
    expect(only(mid, '.table-zone')).toMatch(/break-inside:\s*avoid\s*;/);
    // 64rem 以上は段の最小の幅を 24rem に上げるだけ。2 × 2 の格子（行の高さを揃える）は使わない（札の少ない区画の下に空きが出た）
    const wide = rules(mediaBlocks(tableCss, '@media (width >= 64rem)'));
    expect(only(wide, '.table-zones')).toMatch(/columns:\s*2\s+24rem\s*;/);
    expect(only(wide, '.table-zones')).not.toMatch(/grid-template-columns|display:\s*grid/);
    expect(only(wide, '.table-zone')).toMatch(/border:\s*1px solid var\(--line\)\s*;/);
    expect(only(wide, '.table-zone')).toMatch(/outline:\s*1px dashed var\(--gold-veil\)\s*;/);
  });

  it('Given 在席のチップ / When 規則を読む / Then 真鍮の地・炭の字と輪郭・札の右に絶対配置で座り、札の流れの外（高さを変えない）', () => {
    const chip = only(rules(outsideMedia(tableCss)), '.presence-chip');
    expect(chip).toMatch(/position:\s*absolute\s*;/);
    expect(chip).toMatch(/background:\s*var\(--gold\)\s*;/);
    expect(chip).toMatch(/color:\s*var\(--coal\)\s*;/);
    expect(chip).toMatch(/border:\s*1px solid var\(--coal\)\s*;/);
    expect(chip).toMatch(/inline-size:\s*var\(--chip-size\)\s*;/);
    expect(chip).toMatch(/block-size:\s*var\(--chip-size\)\s*;/);
    // 縦の中央は上下 0＋余白 auto（`top: 50%` ＋ `translate` だと、translate 前の箱が親の下へはみ出し、段の最後の項目で境目をまたいで 2 つに切れる・#766 の 4 回目）
    expect(chip).toMatch(/inset-block:\s*0\s*;/);
    expect(chip).toMatch(/margin-block:\s*auto\s*;/);
    expect(chip).not.toMatch(/translate:/);
    // 札の右の余白が同じ変数の幅を空けておく（0 人でも）
    const card = only(rules(outsideMedia(indexCss)), '.tool-card');
    expect(card).toMatch(/--chip-size:\s*2\.5rem\s*;/);
    expect(card).toMatch(/padding:\s*var\(--space-3\)\s+calc\(var\(--chip-size\)\s*\+\s*var\(--space-3\)\)/);
    expect(card).toMatch(/position:\s*relative\s*;/);
  });

  it('Given 区画が段（columns）に流れる / When 札・小道具の規則を読む / Then どちらも段の境目で切れない（break-inside: avoid）。1000〜1023px で在席のチップが 2 つに切れた（#766 の 4 回目のレビュー）', () => {
    const outside = rules(outsideMedia(indexCss));
    expect(only(outside, '.hub-prop')).toMatch(/break-inside:\s*avoid\s*;/);
    expect(only(outside, '.tool-card')).toMatch(/break-inside:\s*avoid\s*;/);
  });

  it('Given 区画が段（columns）に流れる / When 持ち帰りの受け皿の規則を読む / Then 受け皿も段の境目で切れない（break-inside: avoid）。幅 1000 前後で左の段の下と右の段の上に割れうる（#766 の 8 回目）', () => {
    expect(only(rules(outsideMedia(tableCss)), '.tray')).toMatch(/break-inside:\s*avoid\s*;/);
  });

  it('Given 40rem 未満 / When 規則を読む / Then チップは高さ 1.75rem の角の丸い札で「3 人」と読め（「人」を隠さない）、札の右の空けも同じ変数で詰まる', () => {
    const narrow = rules(mediaBlocks(tableCss, '@media (width < 40rem)'));
    expect(only(narrow, '.presence-chip')).toMatch(/inset-block-start:\s*var\(--space-2\)\s*;/);
    // 幅は中身に合わせる（高さは `--chip-size` のまま）。「人」を display: none にすると数だけに見える（#766 の 2 回目のレビュー）
    expect(only(narrow, '.presence-chip')).toMatch(/inline-size:\s*auto\s*;/);
    expect(only(narrow, '.presence-chip')).toMatch(/min-inline-size:\s*var\(--chip-size\)\s*;/);
    expect(rules(mediaBlocks(tableCss, '@media (width < 40rem)')).filter((r) => r.selector === '.presence-chip small')).toEqual([]);
    const card = rules(mediaBlocks(indexCss, '@media (width < 40rem)'));
    expect(only(card, '.tool-card')).toMatch(/--chip-size:\s*1\.75rem\s*;/);
  });

  it('Given 40rem 未満の小道具（ダイス） / When 規則を読む / Then チップは札と同じ 1.75rem で、規則は `.hub-prop` の本体より後ろにある（前だと 2.5rem に負けて、ダイスのチップだけ大きい）', () => {
    const narrow = rules(mediaBlocks(indexCss, '@media (width < 40rem)'));
    expect(only(narrow, '.hub-prop')).toMatch(/--chip-size:\s*1\.75rem\s*;/);
    expect(only(narrow, '.hub-prop')).toMatch(/padding-inline-end:\s*calc\(var\(--chip-size\)\s*\+\s*var\(--space-2\)\)\s*;/);
    // 同じ詳細度の規則は後ろが勝つ。本体（--chip-size: 2.5rem）より後ろの 40rem 未満の規則が、小道具を詰める
    const css = stripComments(indexCss);
    const body = css.indexOf('.hub-prop {');
    const narrowAt = [...css.matchAll(/@media \(width < 40rem\) \{\s*\.hub-prop \{/g)].map((m) => m.index);
    expect(body).toBeGreaterThan(-1);
    expect(narrowAt).toHaveLength(1);
    expect(narrowAt[0]!).toBeGreaterThan(body);
  });

  it('Given 受け皿 / When 幅の規則を読む / Then 64rem 未満は開くを下の行へ回す 3 列（2 つの段の細い帯で字の列が潰れ、名前が折れない）', () => {
    const narrow = rules(mediaBlocks(tableCss, '@media (width < 64rem)'));
    expect(only(narrow, '.tray')).toMatch(/grid-template-columns:\s*auto minmax\(0,\s*1fr\)\s*auto\s*;/);
    expect(only(narrow, '.tray-open')).toMatch(/grid-column:\s*2\s*\/\s*-1\s*;/);
    expect(stripComments(tableCss)).not.toMatch(/@media \(width < 40rem\) \{\s*\.tray \{/);
  });

  it('Given 持ち帰りの入口（受け皿） / When 規則を読む / Then 沈んだ地・破線の真鍮の縁・押せる大きさ 44px 以上（--tap-target）・件数は真鍮の札', () => {
    const list = rules(outsideMedia(tableCss));
    const tray = only(list, '.tray');
    expect(tray).toMatch(/background:\s*var\(--felt-sink\)\s*;/);
    expect(tray).toMatch(/border:\s*1px dashed var\(--gold-deep\)\s*;/);
    expect(tray).toMatch(/min-block-size:\s*var\(--tap-target\)\s*;/);
    const count = only(list, '.tray-count');
    expect(count).toMatch(/background:\s*var\(--gold\)\s*;/);
    expect(count).toMatch(/color:\s*var\(--on-gold\)\s*;/);
    expect(only(list, '.tray:focus-visible')).toMatch(/box-shadow:[\s\S]*var\(--gold\)/);
  });

  it('Given 64rem 以上の札の下の並び / When 規則を読む / Then 列の最小の幅を rem で持つ（文字を大きくして足りなければ 1 列。2 列に固定しない）', () => {
    const wide = rules(mediaBlocks(indexCss, '@media (width >= 64rem)'));
    expect(only(wide, '.hub-room')).toMatch(/grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(min\(100%,\s*24rem\),\s*1fr\)\)\s*;/);
  });

  it('Given 件数の札 / When 規則を読む / Then 数と「件」は 1 行（flex）で、札は中身の高さのまま上下中央に座る（縦に伸びて数と「件」が離れない）', () => {
    const count = only(rules(outsideMedia(tableCss)), '.tray-count');
    expect(count).toMatch(/display:\s*flex\s*;/);
    expect(count).toMatch(/align-items:\s*baseline\s*;/);
    expect(count).toMatch(/align-self:\s*center\s*;/);
    expect(count).not.toMatch(/display:\s*grid|row-gap|place-items/);
  });

  it('Given 細い区画（文字を大きくした狭い幅） / When 区画の幅の規則を読む / Then 受け皿は 1 列に積み、開くも左から始まる（名前が 1 字ずつ折れない）', () => {
    const narrow = rules(mediaBlocks(tableCss, '@container table-zone (width < 14rem)'));
    expect(only(narrow, '.tray')).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s*;/);
    expect(only(narrow, '.tray-open')).toMatch(/justify-self:\s*start\s*;/);
    // 64rem 未満の 3 列の規則（開くを下の行へ回す）より後ろに置く（同じ詳細度は後ろが勝つ）
    const css = stripComments(tableCss);
    expect(css.indexOf('@container table-zone (width < 14rem)')).toBeGreaterThan(css.indexOf('@media (width < 64rem)'));
  });

  it('Given 細い区画（15rem 未満・文字 200% の 320〜390px） / When 小道具（Dice）の規則を読む / Then 絵を上・字を下の行へ回し、右の空けを外す。チップは右上の角のまま（字の列が 1 字幅にならず、チップと字が重ならない・#766 の 3 回目のレビュー）', () => {
    const css = stripComments(indexCss);
    const head = '@container table-zone (width < 15rem)';
    const narrow = rules(mediaBlocks(indexCss, head));
    expect(only(narrow, '.hub-prop')).toMatch(/flex-wrap:\s*wrap\s*;/);
    expect(only(narrow, '.hub-prop')).toMatch(/padding-inline-end:\s*var\(--space-4\)\s*;/);
    expect(only(narrow, '.hub-prop-text')).toMatch(/flex:\s*1 1 100%\s*;/);
    expect(only(narrow, '.hub-prop .presence-chip')).toMatch(/inset-block-start:\s*var\(--space-2\)\s*;/);
    expect(only(narrow, '.hub-prop .presence-chip')).toMatch(/translate:\s*none\s*;/);
    // 同じ詳細度の規則（40rem 未満の右の空け）より後ろに置く
    expect(css.indexOf(head)).toBeGreaterThan(css.indexOf('@media (width < 40rem) {\n  .hub-prop {'));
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

describe('札の持ち上げ（#766 の 13 回目）', () => {
  it('Given 札に手をかざす / When 規則を読む / Then 持ち上げは動かない外側の li の :hover で決め、札そのものの :hover では動かさない（下端のすぐ内側で揺れ続けない）', () => {
    const body = only(rules(outsideMedia(indexCss)), '.hand li:hover .tool-card, .hand li .tool-card:focus-visible');
    expect(body).toMatch(/transform:\s*translateY\(-8px\)\s*;/);
    // 札の `:hover` に transform を持たせる規則（持ち上げが札の下のポインタを外す形）を置かない
    expect(indexCss).not.toMatch(/\.tool-card:hover\s*[,{]/);
  });
});

describe('小道具の面（押せる板に見せる）', () => {
  const outside = rules(outsideMedia(indexCss));
  const layout = only(outside, '.hub-prop');
  // 面は、玄関の帯と「Tasuki について」の Dice の札が同じ 1 つの規則を読む
  const base = only(outside, '.hub-prop, .site-tool-card.site-tool-card--loose');

  it('Given 「Tasuki について」の Dice の札 / When site.css を読む / Then 面・縁・影を持たない（玄関の帯と同じ規則だけが決める）', () => {
    const loose = rules(read('site/site.css')).filter((r) => r.selector.includes('.site-tool-card--loose'));
    expect(loose.length).toBeGreaterThan(0);
    for (const rule of loose) expect(rule.body).not.toMatch(/(?:^|[;\s])(?:background|border|box-shadow)[a-z-]*\s*:/);
  });

  it('Given 小道具 / When 面の規則を読む / Then 卓より明るい緑の地・真鍮の細い縁・下の厚みと影を持つ', () => {
    expect(base).toMatch(/background-color:\s*var\(--felt-700\)\s*;/);
    expect(base).toMatch(/background-image:\s*linear-gradient\(180deg,\s*var\(--felt-700\),\s*var\(--felt-800\)\)\s*;/);
    expect(base).toMatch(/border:\s*var\(--prop-edge\)\s+solid\s+var\(--gold-edge\)\s*;/);
    expect(base).toMatch(/box-shadow:\s*0 2px 0 var\(--gold-deep\),\s*var\(--shadow-button\)\s*;/);
  });

  it('Given 小道具 / When 縁の分の余白を読む / Then 上下の余白から縁の太さを引き、帯の高さを変えない', () => {
    expect(layout).toMatch(/padding:\s*calc\(var\(--space-2\) - var\(--prop-edge\)\)\s+calc\(var\(--chip-size\) \+ var\(--space-4\)\)\s+calc\(var\(--space-2\) - var\(--prop-edge\)\)\s+var\(--space-4\)\s*;/);
  });

  it('Given 手をかざす / When 規則を読む / Then 面が一段明るくなり、縁が明るい真鍮になる', () => {
    const hover = only(outside, '.hub-prop-slot:hover .hub-prop, .site-zone-list > li:hover .site-tool-card--loose');
    expect(hover).toMatch(/border-color:\s*var\(--gold-bright\)\s*;/);
    expect(hover).toMatch(/background-color:\s*var\(--felt-lift\)\s*;/);
    expect(hover).toMatch(/background-image:\s*linear-gradient\(180deg,\s*var\(--felt-lift\),\s*var\(--felt-700\)\)\s*;/);
  });

  it('Given 押している間 / When 規則を読む / Then 厚みが削れて沈む（動きを減らす設定でも影で分かる）', () => {
    expect(only(outside, '.hub-prop:active, .site-tool-card.site-tool-card--loose:active')).toMatch(/box-shadow:\s*0 0 0 var\(--gold-deep\),\s*var\(--shadow-button-pressed\)\s*;/);
    const moving = rules(mediaBlock(indexCss, '@media (prefers-reduced-motion: no-preference)'));
    expect(only(moving, '.hub-prop:active')).toMatch(/transform:\s*translateY\(2px\)\s*;/);
    expect(only(moving, '.hub-prop-slot:hover .hub-prop:active')).toMatch(/transform:\s*translateY\(-2px\)\s*;/);
  });

  it('Given キーボードでフォーカスした / When 規則を読む / Then 金の輪を持ち、影が消える強制カラーでも輪郭が出る（outline を none にしない）', () => {
    const focus = only(outside, '.hub-prop:focus-visible');
    expect(focus).toMatch(/outline:\s*3px solid transparent\s*;/);
    expect(focus).toMatch(/0 0 0 3px var\(--gold\)/);
    // 押した影より後ろ（同じ詳細度は後ろが勝つ。押している間も輪が消えない）
    const css = stripComments(indexCss);
    expect(css.indexOf('.hub-prop:focus-visible {')).toBeGreaterThan(css.indexOf('.hub-prop:active,'));
  });
});

describe('小道具の持ち上げ（#766 の 13 回目）', () => {
  it('Given 小道具（Dice）に手をかざす / When 規則を読む / Then 持ち上げは動かない外側の包み（.hub-prop-slot）の :hover で決め、小道具そのものの :hover に transform を置かない', () => {
    const block = mediaBlock(indexCss, '@media (prefers-reduced-motion: no-preference)');
    const body = only(rules(block), '.hub-prop-slot:hover .hub-prop, .hub-prop:focus-visible');
    expect(body).toMatch(/transform:\s*translateY\(-4px\)\s*;/);
    expect(indexCss).not.toMatch(/\.hub-prop:hover\s*[,{]/);
    expect(only(rules(outsideMedia(indexCss)), '.hub-prop-slot')).toMatch(/break-inside:\s*avoid\s*;/);
  });

  it('Given 小道具 / When 画面を描く / Then リンクは動かない包み（.hub-prop-slot）の中にある', () => {
    expect(read('table/TableZones.tsx')).toMatch(/<div key=\{tool\.id\} className="hub-prop-slot">\s*<a className="hub-prop"/);
  });
});

describe('動きを減らす設定（#739）', () => {
  it('Given 動きを減らす設定 / When 規則を読む / Then .hand li:hover .tool-card と .tool-card:focus-visible の transform が none', () => {
    const block = mediaBlock(indexCss, '@media (prefers-reduced-motion: reduce)');
    const body = only(rules(block), '.hand li:hover .tool-card, .hand li .tool-card:focus-visible');
    expect(body).toMatch(/transform:\s*none\s*;/);
  });
});

/**
 * 説明のページの札（`.site-tool-card`）の持ち上げ（#766 の 13 回目）。札そのものの `:hover` に置くと、ポインタが札の下端のすぐ内側にあるとき、
 * 持ち上げた札がポインタの下から外れてホバーが外れる（下端から 1px で、手をかざしても持ち上がらなかった）。動かない外側の `li` の `:hover` で決める。
 */
describe('説明のページの札の持ち上げ（#766 の 13 回目）', () => {
  const siteCss = read('site/site.css');
  it('Given 説明のページの札 / When 規則を読む / Then 持ち上げは li の :hover で決め、札そのものの :hover に transform を置かず、動きを減らす設定では none', () => {
    expect(only(rules(outsideMedia(siteCss)), '.site-zone-list > li:hover .site-tool-card')).toMatch(/transform:\s*translateY\(-2px\)\s*;/);
    expect(siteCss).not.toMatch(/\.site-tool-card:hover/);
    const block = mediaBlock(siteCss, '@media (prefers-reduced-motion: reduce)');
    expect(only(rules(block), '.site-zone-list > li:hover .site-tool-card')).toMatch(/transform:\s*none\s*;/);
  });
});
