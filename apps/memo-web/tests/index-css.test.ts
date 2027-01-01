/**
 * 画面の CSS の契約（ADR 0035・設計 §5）。配置の結果は E2E が見る。
 */
import { describe, expect, it } from 'vitest';
import { collectRules, foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';

const css = read('src/index.css');
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');

describe('余白の持ち主の約束', () => {
  it('Given メモの CSS / When 規則を読む / Then 子に縦の外側の余白を持たせない', () => {
    const rules = collectRules(code);
    expect(rules.filter((rule) => /margin-(block|top|bottom)/.test(rule.body))).toEqual([]);
    const shorthand = rules.flatMap((rule) => [...rule.body.matchAll(/(?:^|[;\s])margin:\s*([^;]+);/g)].map((m) => m[1]));
    expect(shorthand.filter((value) => value !== '0')).toEqual([]);
    expect(rules.length).toBeGreaterThan(8);
  });

  it('Given 色と字の大きさ / When 探す / Then 生の色と 5 段のほかの字の大きさを書かない', () => {
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/);
    const fontSizes = [...code.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]);
    expect(fontSizes.length).toBeGreaterThan(0);
    expect(fontSizes.filter((value) => !/^var\(--font-size-(xs|sm|base|lg|xl)\)$/.test(value ?? ''))).toEqual([]);
  });
});

describe('入力欄の位置を動かさない組み方', () => {
  it('Given 一覧の面 / When 規則を読む / Then 大きさを中身から決めず（件数や残った 1 件で入力欄を押し下げない）、下限だけを持つ', () => {
    const stage = foundBody(rulesOf(code, '.memo-stage'), '.memo-stage');
    expect(stage).toMatch(/contain:\s*size;/);
    expect(stage).toMatch(/flex:\s*1 1 0;/);
    expect(stage).toMatch(/min-block-size:\s*var\(--memo-stage-min\);/);
  });

  it('Given 入力欄 / When 規則を読む / Then 固定や張り付きで一覧に重ねない（足りない画面では流れる）', () => {
    expect(code).not.toMatch(/position:\s*(fixed|sticky)/);
    expect(foundBody(rulesOf(code, '.memo-scroll'), '.memo-scroll')).toMatch(/overflow-y:\s*auto;/);
  });
});

describe('ほかの人の操作で送り位置を動かさない', () => {
  it('Given ページと一覧 / When 規則を読む / Then ブラウザの自動の補正を切る（一覧の読んでいる位置は自前で保つ。WebKit は補正を持たない）', () => {
    expect(foundBody(rulesOf(code, 'html'), 'html')).toMatch(/overflow-anchor:\s*none;/);
    expect(foundBody(rulesOf(code, '.memo-scroll'), '.memo-scroll')).toMatch(/overflow-anchor:\s*none;/);
  });
});

describe('状態の行の大きさ', () => {
  const rule = (selector: string) => foundBody(rulesOf(code, selector), selector);

  it('Given 状態の行 / When 規則を読む / Then 中身が無くても 1 行分を取り（出入りで欄を動かさない）、「見る」は折らない', () => {
    expect(rule('.memo-status')).toMatch(/min-block-size:\s*1lh;/);
    expect(rule('.ui-button.memo-see')).toMatch(/block-size:\s*1lh;/);
    expect(rule('.ui-button.memo-see')).toMatch(/white-space:\s*nowrap;/);
  });
});

describe('直す時に動かさない組み方', () => {
  const rule = (selector: string) => foundBody(rulesOf(code, selector), selector);

  it('Given 下端の操作の列 / When 規則を読む / Then 幅を固定し（「保存」と「新しく足す」の差で内容の欄を動かさない）、上の段の下へ揃える', () => {
    expect(rule('.memo-actions')).toMatch(/inline-size:\s*6rem;/);
    expect(rule('.memo-actions')).toMatch(/flex-direction:\s*column;/);
    expect(rule('.memo-body-row')).toMatch(/align-items:\s*flex-end;/);
  });

  it('Given 行の「直す」と編集中の印 / When 規則を読む / Then 印は書いた人と同じ場所に重ね（列を増やさない）、行の高さを変えない', () => {
    expect(rule('.ui-button.memo-edit')).toMatch(/block-size:\s*1lh;/);
    expect(rule('.memo-editors')).toMatch(/block-size:\s*1lh;/);
    expect(rule('.memo-editors')).toMatch(/white-space:\s*nowrap;/);
    expect(rule('.memo-who > *')).toMatch(/grid-area:\s*1 \/ 1;/);
    expect(code).not.toMatch(/grid-template-areas:[^;]*editors/);
    // 書いた人は見えなくするだけ（読み上げに残し、大きさも変えない）
    expect(rule('.memo-who:has(.memo-editors) > .memo-by')).toMatch(/opacity:\s*0;/);
  });

  it('Given 「このメモを消す」 / When 規則を読む / Then 状態の行の右端に置き、行の高さに収めて折らない', () => {
    expect(rule('.ui-button.memo-remove')).toMatch(/margin-inline-start:\s*auto;/);
    expect(rule('.ui-button.memo-remove')).toMatch(/block-size:\s*1lh;/);
    expect(rule('.ui-button.memo-remove')).toMatch(/white-space:\s*nowrap;/);
  });

  it('Given 字を大きくした狭い幅 / When 規則を読む / Then 状態の行は文の 2 行とボタンの 1 行を常に取る（文や操作の出入りで欄を動かさない）', () => {
    expect(code).toMatch(/@container \(width < 16rem\)\s*\{\s*\.memo-status\s*\{[^}]*min-block-size:\s*3lh;/);
  });
});

describe('知らせの受け皿の大きさ', () => {
  const rule = (selector: string) => foundBody(rulesOf(code, selector), selector);

  it('Given 一覧と受け皿 / When 規則を読む / Then 一覧は面の半分以上、受け皿は半分までで中で送り、空なら出さない', () => {
    expect(rule('.memo-scroll')).toMatch(/min-block-size:\s*50%;/);
    expect(rule('.memo-tray')).toMatch(/max-block-size:\s*50%;/);
    expect(rule('.memo-tray')).toMatch(/min-block-size:\s*0;/);
    expect(rule('.memo-tray')).toMatch(/overflow-y:\s*auto;/);
    expect(rule('.memo-tray:empty')).toMatch(/display:\s*none;/);
  });
});

describe('入力欄の見た目の約束', () => {
  it('Given 内容の欄 / When 規則を読む / Then 部品の resize に勝つ詳細度で、大きさ変更のつまみを消す', () => {
    // 部品層の複数行の欄の規則（0,1,1）に勝つには、クラス 2 つが要る
    expect(foundBody(rulesOf(code, '.ui-input.memo-body'), '.ui-input.memo-body')).toMatch(/resize:\s*none;/);
  });
});

describe('動かす帯・切り替え・入れ子の組み方', () => {
  const rule = (selector: string) => foundBody(rulesOf(code, selector), selector);

  it('Given 動かす帯 / When 規則を読む / Then 面の中で縮まず、4 つの升は字に合う幅で、字を折らない', () => {
    expect(rule('.memo-movebar')).toMatch(/flex:\s*none;/);
    expect(rule('.memo-moves')).toMatch(/grid-template-columns:\s*repeat\(4, max-content\);/);
    // 出さない操作の升は、見えない字で幅を保つ
    expect(rule('.memo-move-gap')).toMatch(/visibility:\s*hidden;/);
    expect(rule('.memo-move-gap::after')).toMatch(/content:\s*attr\(data-label\);/);
    expect(rule('.memo-moves > .ui-button')).toMatch(/white-space:\s*nowrap;/);
  });

  it('Given 「ぶら下げる」の切り替え / When 規則を読む / Then 状態の行の高さに収め、入り切りを色のほかに塗りでも分ける', () => {
    expect(rule('.ui-button.memo-child')).toMatch(/block-size:\s*1lh;/);
    expect(rule(".memo-child[aria-pressed='true'] > .memo-check")).toMatch(/background:\s*currentColor;/);
    expect(rule('.memo-clip')).toMatch(/text-overflow:\s*ellipsis;/);
  });

  it('Given 狭い幅で状態の行に操作と切り替え（か「このメモを消す」）が並ぶ / When 規則を読む / Then 段を分け、行の高さの合計は変えない', () => {
    expect(code).toMatch(
      /\.memo-status:has\(> \.memo-see\):has\(> \.memo-child, > \.memo-remove\)\s*\{\s*grid-template-rows:\s*1lh 1lh 1lh;\s*\}/,
    );
    expect(code).toMatch(/\.memo-status:has\(> \.memo-see\) > \.memo-child,\s*\.memo-status:has\(> \.memo-see\) > \.memo-remove\s*\{\s*grid-area:\s*3 \/ 1 \/ 4 \/ -1;/);
  });

  it('Given 子の列 / When 規則を読む / Then 字下げと縦の線で示す（色だけに頼らない）', () => {
    expect(rule('.memo-children')).toMatch(/padding-inline-start:\s*var\(--space-3\);/);
    expect(rule('.memo-children')).toMatch(/border-inline-start:\s*2px solid/);
  });
});

describe('字を切る箱', () => {
  it('Given 足す先の 1 行 / When 行の高さを詰めて長い題を切る / Then 横だけを切る（縦も切ると g・p・y の下が欠ける）', () => {
    const rule = /\n\.memo-destination \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/line-height: 1;/);
    expect(rule).toMatch(/overflow-x: clip;/);
    expect(rule).not.toMatch(/overflow: hidden|overflow-y:/);
  });

  it('Given 2 行で切る見出しの題 / When 行の高さを見る / Then 字の下が欠けない高さを持つ', () => {
    const rule = /\n\.memo-section-name \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/line-height: 1\.4;/);
  });
});

describe('持ち出しと送りの約束', () => {
  const rule = (selector: string) => foundBody(rulesOf(code, selector), selector);

  it('Given 一覧と受け皿 / Then 端で送りをページへ渡さない。画面が収まらない時だけ渡す', () => {
    expect(rule('.memo-scroll')).toMatch(/overscroll-behavior:\s*contain;/);
    expect(rule('.memo-tray')).toMatch(/overscroll-behavior:\s*contain;/);
    expect(rule('.memo-page[data-flow] :is(.memo-scroll, .memo-tray)')).toMatch(/overscroll-behavior:\s*auto;/);
  });

  it('Given コピーの結果の文 / Then 空でも 1 行分を先に取る（下の「持ち帰りに入れる」を動かさない）', () => {
    expect(rule('.memo-copy-status')).toMatch(/flex:\s*1 0 100%;/);
    expect(rule('.memo-copy-status')).toMatch(/min-block-size:\s*1lh;/);
  });
});

describe('狭い時の区切りの名前と、切り替えの相手', () => {
  const rule = (selector: string) => foundBody(rulesOf(code, selector), selector);

  it('Given 名前が読めない行 / Then 名前と括弧と助詞は見た目だけから外す（消さない）', () => {
    const hidden = rule('.memo-status > p[data-tight] > :is(.memo-quoted, .memo-particle)');
    expect(hidden).toMatch(/position:\s*absolute;/);
    expect(hidden).toMatch(/clip-path:\s*inset\(50%\);/);
    expect(hidden).not.toMatch(/display:\s*none/);
  });

  it('Given 切り替えの相手 / Then 狭い幅では出さず、広い幅で出して長い名前は切る', () => {
    expect(rule('.memo-child-to')).toMatch(/display:\s*none;/);
    expect(code).toMatch(/@container \(width >= 34rem\)\s*\{\s*\.memo-child-to\s*\{\s*display:\s*inline-flex;/);
    expect(rule('.memo-child-name')).toMatch(/max-inline-size:\s*8em;/);
    expect(rule('.memo-child-name')).toMatch(/text-overflow:\s*ellipsis;/);
    expect(rule('.ui-button.memo-child')).toMatch(/gap:\s*0;/);
    // 見た目は 1 行分のまま、押せる高さは当たりを広げて保つ
    expect(rule('.ui-button.memo-child::before')).toMatch(/inset-block:\s*calc\(\(100% - var\(--tap-target\)\) \/ 2\);/);
    expect(rule('.ui-button.memo-see::before')).toMatch(/inset-block:\s*calc\(\(100% - var\(--tap-target\)\) \/ 2\);/);
  });
});
