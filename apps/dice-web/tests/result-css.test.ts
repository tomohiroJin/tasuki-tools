/**
 * 結果の CSS の契約（ログの行の色の印）。設計 §4.9: ログの行は、項ごとに色の印と色の名前を持つ。
 * 色は下ごしらえ（0a）の `--dice-*` のトークンを読み、生の色の値を書かない。
 */
import { describe, expect, it } from 'vitest';
import { DICE_COLORS } from '@tasuki/dice-core';
import { foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';

const css = read('src/result.css');
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');

describe('ログの見出しの行（#763）', () => {
  it('Given result.css / When 出力の箱の規則を読む / Then 外側の箱を作らず（display: contents）、ボタンと知らせを見出しの行の直接の子にする（高い箱の中央に見出しが落ちない）', () => {
    // Given（前提は無い。読み込み済みの result.css を見る）

    // When
    const body = foundBody(rulesOf(css, '.dice-log-export'), '.dice-log-export');

    // Then
    expect(body).toMatch(/display:\s*contents;/);
  });

  it('Given result.css / When 見出しの規則を探す / Then 見出しに 1 行を丸ごと使わせない（切り替えが見出しのすぐ隣に並ぶ）', () => {
    // Given（前提は無い。読み込み済みの result.css を見る）

    // When
    const rules = rulesOf(css, '.dice-log-head > h2');

    // Then
    expect(rules).toEqual([]);
  });

  it('Given result.css / When 書き出しの行と「リセット」の規則を読む / Then 書き出しは次の行を丸ごと使い、「リセット」は行の右端に寄る', () => {
    // Given
    const take = foundBody(rulesOf(css, '.dice-log-take'), '.dice-log-take');

    // When
    const reset = foundBody(rulesOf(css, '.dice-log-clear'), '.dice-log-clear');

    // Then
    expect(take).toMatch(/flex:\s*1 1 100%;/);
    expect(reset).toMatch(/margin-inline-start:\s*auto;/);
  });
});

/** @requirements #909（確かめは一覧を押し下げない） */
describe('リセットの確かめの置き方', () => {
  it('Given result.css / When 確かめの規則を読む / Then 見出しの行を基準に重ね、行の高さ以上を覆う', () => {
    // Given
    const head = foundBody(rulesOf(css, '.dice-log-head'), '.dice-log-head');

    // When
    const confirm = foundBody(rulesOf(css, '.dice-log-clear-confirm'), '.dice-log-clear-confirm');

    // Then
    expect(head).toMatch(/position:\s*relative;/);
    expect(confirm).toMatch(/position:\s*absolute;/);
    expect(confirm).toMatch(/min-block-size:\s*100%;/);
  });

  it('Given 見出しの行の中身 / When 遷移の規則を読む / Then 部品のボタンを除いて遷移させない（動きを減らす設定で表示の切り替えに遷移が付くと、隠れたままの操作へフォーカスを移せない）', () => {
    // Given
    const selector = '.dice-log-head :not(.ui-button)';

    // When
    const rule = foundBody(rulesOf(css, selector), selector);

    // Then
    expect(rule).toMatch(/transition-property:\s*none;/);
  });

  it('Given 確かめ中 / When 下の操作の規則を読む / Then 隠して、押せず・Tab も止まらないようにする', () => {
    // Given
    const selector = '.dice-log-head:has(.dice-log-clear-confirm) > :not(.dice-log-clear-slot)';

    // When
    const rule = foundBody(rulesOf(css, selector), selector);

    // Then
    expect(rule).toMatch(/visibility:\s*hidden;/);
  });
});

/** @requirements #899・#910（ログを「自分の振り」に絞る。1 つの切り替えとして見せ、選んだ側は色だけに頼らず示す） */
describe('ログの切り替え', () => {
  const option = '.dice-log-scope-option';
  const pressed = ".dice-log-scope-option[aria-pressed='true']";

  it('Given 切り替えの枠 / When 規則を読む / Then 1 つの枠で囲み、高さを取らない線（outline）で描く', () => {
    // Given（前提は無い。読み込み済みの result.css を見る）

    // When
    const body = foundBody(rulesOf(css, '.dice-log-scope'), '.dice-log-scope');

    // Then
    expect(body).toMatch(/outline:\s*1px solid var\(--gold-deep\);/);
    expect(body).not.toMatch(/(^|[;{\s])border:/);
    expect(body).not.toMatch(/gap:/);
  });

  it('Given 脇の区画の上端に接する切り替え / When 枠とフォーカスの輪の規則を読む / Then どちらも内側に描く（区画の overflow に上の線を切られない）', () => {
    // Given
    const focused = `${option}:focus-visible`;

    // When
    const frame = foundBody(rulesOf(css, '.dice-log-scope'), '.dice-log-scope');
    const ring = foundBody(rulesOf(css, focused), focused);

    // Then
    expect(frame).toMatch(/outline-offset:\s*-1px;/);
    expect(ring).toMatch(/outline-offset:\s*calc\(var\(--space-1\) \* -1\);/);
  });

  it('Given 地を塗った側 / When フォーカスの輪の規則を読む / Then 塗った地と違う墨色にする（金の地に金の輪は見えない）', () => {
    // Given
    const selector = `${pressed}:focus-visible`;

    // When
    const rule = foundBody(rulesOf(css, selector), selector);

    // Then
    expect(rule).toMatch(/outline-color:\s*var\(--coal\);/);
  });

  it('Given 2 つの側 / When 規則を読む / Then 当たりは 44px 以上で、角は書き出しの丸いボタンと違う四角寄り', () => {
    // Given（前提は無い。読み込み済みの result.css を見る）

    // When
    const body = foundBody(rulesOf(css, option), option);

    // Then
    expect(body).toMatch(/min-inline-size:\s*var\(--tap-target\);/);
    expect(body).toMatch(/min-block-size:\s*var\(--tap-target\);/);
    expect(body).toMatch(/border-radius:\s*var\(--radius-sm\);/);
    expect(body).toMatch(/background:\s*transparent;/);
  });

  it('Given 選んだ側 / When 規則を読む / Then 地を塗り、字の色と太さも変える', () => {
    // Given（前提は無い。読み込み済みの result.css を見る）

    // When
    const body = foundBody(rulesOf(css, pressed), pressed);

    // Then
    expect(body).toMatch(/background:\s*var\(--gold\);/);
    expect(body).toMatch(/color:\s*var\(--coal\);/);
    expect(body).toMatch(/font-weight:\s*700;/);
  });

  it('Given 強制カラー / When 選んだ側の規則を読む / Then 字に下線を引く（地の色は消えて、両方が同じに見える）', () => {
    // Given
    const underlined = /@media\s*\(forced-colors:\s*active\)\s*\{\s*\.dice-log-scope-option\[aria-pressed='true'\]\s*\{\s*text-decoration:\s*underline 2px;/;

    // When
    const rules = code;

    // Then
    expect(rules).toMatch(underlined);
  });
});

/** @requirements #896（件数の知らせは書き出しの知らせと同じ 1 行に重ねる。高さを 2 行ぶん取らない） */
describe('知らせの行', () => {
  it('Given result.css / When 知らせの行と中身の規則を読む / Then 中身は同じ格子の場所に重ね、読み上げの置き場が 1 行の高さを持つ', () => {
    expect(foundBody(rulesOf(css, '.dice-log-status-line'), '.dice-log-status-line')).toMatch(/display:\s*grid;/);
    expect(foundBody(rulesOf(css, '.dice-log-status-line > *'), '.dice-log-status-line > *')).toMatch(/grid-area:\s*1 \/ 1;/);
    expect(foundBody(rulesOf(css, '.dice-log-export-status'), '.dice-log-export-status')).toMatch(/min-block-size:\s*1lh;/);
  });
});

describe('脇の一覧の末尾（#769）', () => {
  it('Given 脇の一覧が自分で送る形 / When 規則を読む / Then 末尾に 1px の余白を持つ（Chrome は送った位置を整数に丸め、行の高さが小数だと最後の行の下端が 0.7px ほど見える範囲の外に残る。送る中ほどの形では持たない）', () => {
    const body = foundBody(rulesOf(css, '.dice-rail-panel .dice-log-scroll'), '.dice-rail-panel .dice-log-scroll');
    expect(body).toMatch(/padding-block-end:\s*1px;/);
    const mid = foundBody(rulesOf(css, ".dice-rail-panel[data-log-scroll='mid'] .dice-log-scroll"), ".dice-rail-panel[data-log-scroll='mid'] .dice-log-scroll");
    expect(mid).toMatch(/padding-block-end:\s*0;/);
  });
});

describe('ログの行の色の印', () => {
  it.each(DICE_COLORS)('Given result.css / When %s の規則を集める / Then .dice-entry-die[data-color] にトークン var(--dice-%s) が当たる', (color) => {
    const body = foundBody(rulesOf(css, `.dice-entry-die[data-color='${color}']`), `.dice-entry-die[data-color='${color}']`);
    expect(body).toContain(`var(--dice-${color})`);
  });

  it('Given result.css / When 色の値を探す / Then 生の色（#・rgb・hsl・oklch）を書かない', () => {
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/);
  });

  /** @requirements #899（積む幅のシートは件数で高さが変わらず、一覧が残りを取って本文が溢れない） */
  it('Given ログの領域 / When 規則を読む / Then 自分の中でスクロールし、ブラウザの錨は切り、脇では残りの高さを取り（flex）、シートの中では固定の高さのシートの残りを取る（件数で変わらず、溢れない。生の px を書かない）', () => {
    const body = foundBody(rulesOf(css, '.dice-log-scroll'), '.dice-log-scroll');
    expect(body).toMatch(/overflow-y:\s*auto;/);
    expect(body).toMatch(/overflow-anchor:\s*none;/);
    expect(body).toMatch(/position:\s*relative;/);
    expect(body).toMatch(/flex:\s*1 1 auto;/);
    expect(body).toMatch(/min-block-size:\s*0;/);
    expect(body).not.toMatch(/max-block-size/);
    // シートの高さを決め、本文を縦の flex にして、一覧が残りを取る。どれが欠けても、一覧が縮まずに本文が溢れるか、件数でシートの高さが変わる
    const sheet = foundBody(rulesOf(css, '.dice-log-sheet'), '.dice-log-sheet');
    expect(sheet).toMatch(/(?<![-\w])block-size:\s*85dvh;/);
    const sheetBody = foundBody(rulesOf(css, '.dice-log-sheet .ui-drawer-body'), '.dice-log-sheet .ui-drawer-body');
    expect(sheetBody).toMatch(/display:\s*flex;/);
    expect(sheetBody).toMatch(/flex-direction:\s*column;/);
    const sheetList = foundBody(rulesOf(css, '.dice-log-sheet .dice-log-scroll'), '.dice-log-sheet .dice-log-scroll');
    expect(sheetList).toMatch(/flex:\s*1 1 0;/);
    expect(sheetList).toMatch(/min-block-size:\s*7\.5rem;/);
    expect(code).not.toMatch(/(?:block-size|height):\s*[\d.]+px/);
  });

  it('Given ログの領域 / When 幅ごとの上書きを探す / Then 脇の高さを別の式で持たない（ログは手元の中ほどで残りの高さを取り、件数に依らず脇の箱を動かさない）', () => {
    expect(code).not.toMatch(/100dvh - 14rem/);
    expect(rulesOf(css, '.dice-log-scroll')).toHaveLength(1);
  });

  it('Given 色の印の本体 / When 規則を読む / Then 出目の札の枠線は変数 --dice-mark（トークンの色）で描き、札の中に出目の数字と面の種類の字が残る（色だけに頼らない）', () => {
    const body = foundBody(rulesOf(css, '.dice-entry-tile'), '.dice-entry-tile');
    expect(body).toMatch(/border:\s*2px solid var\(--dice-mark,\s*var\(--line-strong\)\);/);
    expect(rulesOf(css, '.dice-entry-die--hidden .dice-entry-tile')[0]).toMatch(/border-style:\s*dashed;/);
  });
});

describe('数字の盤の遷移', () => {
  it('Given 数字の盤 / When 規則を読む / Then 値の遷移を切る（動きを減らす設定の reset が遷移の長さを 0.01ms にしても、空の盤の余白と床が札の出たフレームに残らない。#743）', () => {
    const body = foundBody(rulesOf(css, '.dice-stage'), '.dice-stage');
    expect(body).toMatch(/transition-property:\s*none;/);
  });

  it('Given 数字の盤 / When 最初の規則（@media の外）を読む / Then 遷移を切る宣言はそこにある（幅で絞った規則へ移すと、広い画面で効かない）', () => {
    // `rulesOf` は `@media` の中の規則も集める。ファイルの順で最初の `.dice-stage` が、どの幅にも効く @media の外の規則
    const first = rulesOf(css, '.dice-stage')[0];
    expect(first).toMatch(/transition-property:\s*none;/);
    // 行頭から始まる規則（字下げが無い＝ @media の外）であること
    expect(css).toMatch(/^\.dice-stage \{/m);
  });
});

/** @requirements #769 レビュー 1 回目 1・8（ログの 1 行を詰める。内訳の印・書き出しの置き方） */
describe('ログの行の詰め方', () => {
  it('Given .dice-entry / When 格子を読む / Then 領域の名前は head・dice・total だけ（空の行の row-gap を積まない）。内訳と公開の操作は全幅の暗黙の行', () => {
    const body = foundBody(rulesOf(css, '.dice-entry'), '.dice-entry');
    expect(body).toMatch(/grid-template-areas:\s*'head total'\s*'dice total';/);
    expect(body).not.toMatch(/'more more'|'reveal reveal'/);
    expect(foundBody(rulesOf(css, '.dice-entry-more'), '.dice-entry-more')).toMatch(/grid-column:\s*1 \/ -1;/);
    expect(foundBody(rulesOf(css, '.dice-reveal'), '.dice-reveal')).toMatch(/grid-column:\s*1 \/ -1;/);
  });

  it('Given 内訳の summary / When 規則を読む / Then 開閉の印（▶）が消える flex にせず（list-item）、押せる範囲は ::before で上下へ広げる', () => {
    const summary = foundBody(rulesOf(css, '.dice-entry-more > summary'), '.dice-entry-more > summary');
    expect(summary).toMatch(/display:\s*list-item;/);
    expect(summary).not.toMatch(/display:\s*flex;/);
    const hit = foundBody(rulesOf(css, '.dice-entry-more > summary::before'), '.dice-entry-more > summary::before');
    expect(hit).toMatch(/position:\s*absolute;/);
    expect(hit).toMatch(/inset-block:\s*-0\.4375rem;/);
  });

  /** @requirements #763（コピー・CSV の 2 つのボタンは、他の道具のボタンと同じ 44px・同じ字の大きさ。小さい変種・高さ・字の大きさは上書きしない。左右の余白と字間だけは #910 で詰めた）・#769 6 回目（7 回目で、36px＋::before の作りを #763 の約束に合わせて直した） */
  it('Given 書き出しの行 / When 規則を読む / Then 2 つのボタンは行の幅を超えず、部品の高さと字の大きさを上書きせず、左右の余白だけを詰める', () => {
    // Given（前提は無い。読み込み済みの result.css を見る）

    // When
    const button = foundBody(rulesOf(css, '.dice-log-take > .ui-button'), '.dice-log-take > .ui-button');
    const row = foundBody(rulesOf(css, '.dice-log-export'), '.dice-log-export');

    // Then
    // 行の幅（シートの幅）を超えない。字は行に収まるときは折れず、文字 200% の狭い幅では折れて収まる（#769 レビュー 8 回目 1）
    expect(button).toMatch(/max-inline-size:\s*100%;/);
    expect(button).not.toMatch(/white-space:\s*nowrap/);
    // 語の途中では折れない（シートの overflow-wrap: anywhere を継がない。「Markdown」が「Markdow／n」に折れない・#769 レビュー 9 回目 2）
    expect(button).toMatch(/overflow-wrap:\s*normal;/);
    expect(button).toMatch(/word-break:\s*normal;/);
    expect(button).not.toMatch(/min-height|min-block-size|font-size|padding-block|padding:/);
    // 脇の幅の 1 行に 2 つを収める（#910）
    expect(button).toMatch(/padding-inline:\s*var\(--space-2\);/);
    expect(rulesOf(css, '.dice-log-take > .ui-button::before')).toEqual([]);
    // 外側の箱は作らず（見出しの行の直接の子として並べる。折り返しと間は見出しの行 `.ui-section-head` が持つ・#763）
    expect(row).toMatch(/display:\s*contents;/);
    expect(row).not.toMatch(/flex-wrap/);
  });

  it('Given 修正値 / When 規則を読む / Then 出目の札の行の中にある（合計の上に浮かせる格子の置き場を持たない）', () => {
    expect(foundBody(rulesOf(css, '.dice-entry-mod'), '.dice-entry-mod')).not.toMatch(/grid-area/);
    expect(foundBody(rulesOf(css, '.dice-entry-row'), '.dice-entry-row')).toMatch(/grid-area:\s*dice;/);
  });
});

/**
 * @requirements #769 レビュー 2 回目 4・5（続きの手がかり・面の種類の字は札の枠に重ねない）
 */
describe('ログの続きの手がかりと面の種類の字', () => {
  it("Given 続きがあるログ / When .dice-log-scroll[data-more-below='true'] を読む / Then 下端を薄く消す（mask-image の線形グラデーション）", () => {
    const body = foundBody(rulesOf(css, ".dice-log-scroll[data-more-below='true']"), ".dice-log-scroll[data-more-below='true']");
    expect(body).toMatch(/mask-image:\s*linear-gradient\(to bottom,/);
  });

  it('Given 面の種類の字 / When 規則を読む / Then 札の枠の外に置く（絶対配置で枠に重ねない）。出目の札の組は横に並べる（flex）', () => {
    expect(foundBody(rulesOf(css, '.dice-entry-kind'), '.dice-entry-kind')).not.toMatch(/position:\s*absolute/);
    expect(foundBody(rulesOf(css, '.dice-entry-die'), '.dice-entry-die')).toMatch(/display:\s*flex;/);
  });
});

describe('直前の札の公開の操作', () => {
  it('Given 確かめと操作の規則 / When 読む / Then 確かめは流れに入れず札の上に重ね（札の高さを変えない）、操作は押せる大きさを持つ', () => {
    // Given
    const code = css;

    // When
    const confirm = foundBody(rulesOf(code, '.dice-last > .dice-reveal-confirm'), '.dice-last > .dice-reveal-confirm');
    const button = foundBody(rulesOf(code, '.dice-last > .dice-reveal'), '.dice-last > .dice-reveal');
    const card = foundBody(rulesOf(code, '.dice-last'), '.dice-last');

    // Then
    expect(confirm).toMatch(/position:\s*absolute;/);
    expect(card).toMatch(/position:\s*relative;/);
    expect(button).toMatch(/min-block-size:\s*var\(--tap-target\);/);
  });
});

describe('直前の札の 1 行と、確かめの置き場', () => {
  it('Given 公開の操作と行の規則 / When 読む / Then 部品の下限の幅を打ち消し、行が狭い時は操作を下の段へ送る', () => {
    // Given
    const meta = '.dice-rail-meta';

    // When
    const button = foundBody(rulesOf(css, '.dice-last > .dice-reveal'), '.dice-last > .dice-reveal');
    const row = foundBody(rulesOf(css, meta), meta);

    // Then
    expect(button).toMatch(/min-inline-size:\s*var\(--tap-target\);/);
    expect(row).toMatch(/container-type:\s*inline-size;/);
    expect(code).toMatch(/@container \(width < 14rem\) \{\s*\.dice-last\[data-reveal='true'\] \{[^}]*'action action';/);
  });

  it('Given 見出しの行と式の行の規則 / When 読む / Then どちらも折り返さず、入らない分は省略する（札の高さが変わらない）', () => {
    // Given
    const selectors = ['.dice-last-kicker', '.dice-last-expr'];

    // When
    const bodies = selectors.map((selector) => foundBody(rulesOf(css, selector), selector));

    // Then
    for (const body of bodies) {
      expect(body).toMatch(/white-space:\s*nowrap;/);
      expect(body).toMatch(/text-overflow:\s*ellipsis;/);
    }
  });

  it('Given 直前の札の名前の規則 / When 読む / Then 名前を式より明るくし、同じ行の字のままにする（行の高さを変えない）', () => {
    // Given
    const selector = '.dice-last-roll';

    // When
    const body = foundBody(rulesOf(css, selector), selector);

    // Then
    expect(body).toMatch(/color:\s*var\(--ivory\);/);
    expect(body).not.toMatch(/display|font-size|line-height|padding|margin|border/);
  });

  it('Given 名前のある式の行の規則 / When 読む / Then 名前の側が先に縮み、式は縮まず名前の下限を残す。どちらも「…」で省く', () => {
    // Given
    const read = (selector: string) => foundBody(rulesOf(css, selector), selector);

    // When
    const line = read(".dice-last-expr[data-named]");
    const name = read('.dice-last-roll');
    const formula = read('.dice-last-formula');

    // Then
    expect(line).toMatch(/display:\s*flex;/);
    expect(name).toMatch(/flex:\s*0 1 auto;/);
    expect(name).toMatch(/min-inline-size:\s*0;/);
    expect(formula).toMatch(/flex:\s*0 0 auto;/);
    expect(formula).toMatch(/max-inline-size:\s*calc\(100% - min\(3\.25em, 50%\)\);/);
    for (const body of [name, formula]) {
      expect(body).toMatch(/overflow:\s*hidden;/);
      expect(body).toMatch(/text-overflow:\s*ellipsis;/);
    }
  });

  it.each(['.dice-last-roll', '.dice-entry-head .dice-entry-name'])(
    'Given %s の規則 / When 読む / Then 右書きの名前が式の並びを崩さないよう、向きを分ける',
    (selector) => {
      // Given（規則は表の値）
      // When
      const body = foundBody(rulesOf(css, selector), selector);
      // Then
      // plaintext は名前だけで向きを決める（分けたうえで、省く時は名前の末尾の側が切れる）
      expect(body).toMatch(/unicode-bidi:\s*plaintext;/);
    },
  );

  it('Given 積む幅の行の規則 / When 読む / Then 確かめは行の全幅に重ね（狭い札でも高さに収まる）、下になる「ログ N」は隠す', () => {
    // Given
    const meta = '.dice-rail-meta';

    // When
    const row = foundBody(rulesOf(css, meta), meta);
    const card = foundBody(rulesOf(css, '.dice-rail-meta > .dice-last'), '.dice-rail-meta > .dice-last');
    const hidden = '.dice-rail-meta:has(.dice-reveal-confirm) > .dice-log-button';

    // Then
    expect(row).toMatch(/position:\s*relative;/);
    expect(card).toMatch(/position:\s*static;/);
    expect(foundBody(rulesOf(css, hidden), hidden)).toMatch(/visibility:\s*hidden;/);
  });
});
