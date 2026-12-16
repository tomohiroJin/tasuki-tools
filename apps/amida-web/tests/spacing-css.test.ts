/**
 * 画面の CSS の契約（ADR 0035・`packages/ui/README.md`「画面を組む」）。部品の CSS の契約は `packages/ui` の試験、
 * 配置の結果は E2E が見る。アプリ自身の試験が自分の CSS を読む（部品の試験がアプリを読むと依存の向きが逆になる）。
 */
import { describe, expect, it } from 'vitest';
import { collectRules, foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';
import { CARD_GAP, COLUMN_MIN, FOLDED_FOOT, ROW_MIN, layoutBoard } from '../src/ladder/geometry';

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

  it('Given 広い幅（64rem 以上）の規則 / When 舞台の高さの予算を読む / Then サイトのフッターと持ち帰りの帯の高さを予算に入れ、舞台の最小は 20rem から帯の分を引いた高さ（文書を縦に送らせない・#784）', () => {
    const wide = /@media \(width >= 64rem\) \{\s*\.amida-frame \{([^}]*)\}/.exec(code)?.[1] ?? '';
    expect(wide).toMatch(/--amida-takeaway-reserve:\s*calc\(4\.7rem \+ var\(--space-3\)\);/);
    expect(wide).toMatch(/--amida-chrome:\s*calc\(16rem \+ var\(--site-footer-block-size\) \+ var\(--amida-takeaway-reserve\)\);/);
    expect(wide).toMatch(/--amida-stage-min:\s*calc\(20rem - var\(--amida-takeaway-reserve\) \+ 9 \* \(1rem - 16px\)\);/);
  });

  it('Given 広い幅（64rem 以上）の規則 / When 帯を読む / Then 知らせと操作を左右 2 列に並べる（持ち帰りの帯は帯の中に置かない・#784）', () => {
    expect(code).toMatch(/\.amida-frame:not\(\[data-step='setup'\]\) \.amida-strip \{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) auto;/);
    expect(code).not.toContain('amida-strip-extra');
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
    // 溝は両側に取る（右だけだと、盤が左に寄って見える。左右の内側の余白の差は E2E が 8px 以内で見る）
    expect(host).toMatch(/scrollbar-gutter:\s*stable both-edges;/);
  });

  it('Given 枠 / When 規則を読む / Then 面（地・縁・影）は盤（.amida-stage-main）が持ち、舞台は持たない（結果の文と操作は枠の外・盤の下）', () => {
    const surface = /\.amida-frame:not\(\[data-step='setup'\]\) \.amida-stage-main\s*\{[^}]*background:\s*var\(--felt-900\);[^}]*box-shadow:/;
    expect(code).toMatch(surface);
    expect(code).not.toMatch(/\.amida-frame:not\(\[data-step='setup'\]\) \.amida-stage\s*\{[^}]*(background|box-shadow|border-radius):/);
    // 帯は面を持たない（沈めた地・罫を持たない）。用意の段だけ罫で区切る
    const strip = foundBody(rulesOf(css, '.amida-strip'), '.amida-strip');
    expect(strip).not.toMatch(/background|border/);
  });

  it('Given 所有と注目 / When 規則を読む / Then 太い真鍮の縁（自分）は選ぶ段だけ。たどる・結果の所有は「自分」の札が示し、強い縁と二重枠は選んだ札だけ', () => {
    expect(code).toMatch(/\.bd\[data-state='picking'\] \.bd-head\.is-own\s*\{\s*border:\s*3px solid var\(--gold\);/);
    expect(code).not.toMatch(/(^|\})\s*\.bd-head\.is-own\s*\{/);
  });

  it('Given たどる局面の道 / When 規則を読む / Then 抑える道は細く（太さでも差をつける）、追う道は太く暗い縁を持つ', () => {
    const dim = foundBody(rulesOf(css, '.bd-trace--dim'), '.bd-trace--dim');
    const mine = foundBody(rulesOf(css, '.bd-trace--mine'), '.bd-trace--mine');
    expect(dim).toMatch(/stroke-width:\s*2px;/);
    expect(dim).toMatch(/opacity:\s*0\.55;/);
    expect(mine).toMatch(/stroke-width:\s*clamp\(5px,/);
    expect(foundBody(rulesOf(css, '.bd-trace--halo'), '.bd-trace--halo')).toMatch(/stroke:\s*var\(--felt-950\);/);
  });

  it('Given 無効のボタン / When 規則を読む / Then 字を暗くする filter を使わず（部品の既定は 4.5:1 を割る）、字は象牙の控えめ・塗りと枠でも無効を示す', () => {
    const disabled = foundBody(rulesOf(css, '.amida-frame .ui-button:disabled'), '.amida-frame .ui-button:disabled');
    expect(disabled).toMatch(/filter:\s*none;/);
    expect(disabled).toMatch(/color:\s*var\(--ivory-dim\);/);
    expect(disabled).toMatch(/background:\s*var\(--felt-sink\);/);
    expect(disabled).toMatch(/border-color:\s*var\(--line\);/);
  });

  it('Given 象牙の札の中の押せない「入れ替える」 / When 規則を読む / Then 暗い面用の沈めた地（felt-sink）を使わず、字は石炭の薄い色で札の地に置く（1.4:1 にならない・#766 の 11 回目）', () => {
    const onCard = foundBody(rulesOf(css, '.amida-frame .amida-table-swap .ui-button:disabled'), '札の中の無効のボタン');
    expect(onCard).toMatch(/color:\s*var\(--coal-soft\);/);
    expect(onCard).toMatch(/background:\s*transparent;/);
    expect(onCard).not.toMatch(/felt-sink|ivory/);
  });

  it('Given 結果の持ち帰りの帯 / When 規則を読む / Then 枠と帯は格子で縦に積み（外側の余白は使わない）、帯は枠の帯の外にある', () => {
    expect(foundBody(rulesOf(css, '.amida-revealed'), '.amida-revealed')).toMatch(/display:\s*grid;[^}]*gap:\s*var\(--space-3\);/);
    expect(foundBody(rulesOf(css, '.amida-takeaway'), '.amida-takeaway')).toMatch(/display:\s*flex;/);
  });

  it('Given 選ばれていない切り替えと進み具合 / When 規則を読む / Then 字は象牙（控えめにしない）', () => {
    expect(foundBody(rulesOf(css, '.amida-view'), '.amida-view')).toMatch(/color:\s*var\(--ivory\);/);
    expect(foundBody(rulesOf(css, '.amida-steps'), '.amida-steps')).toMatch(/color:\s*var\(--ivory\);/);
  });

  it('Given 舞台 / When 規則を読む / Then 高さは画面の高さから決める（段で変わらない）・知らせと帯は舞台の中に置く・用意の段だけ狭い幅で自然に伸びる', () => {
    expect(foundBody(rulesOf(css, '.amida-stage'), '.amida-stage')).toMatch(/block-size:\s*clamp\(var\(--amida-stage-min\), calc\(100dvh - var\(--amida-chrome\)\), 54rem\);/);
    expect(foundBody(rulesOf(css, '.amida-stage'), '.amida-stage')).toMatch(/grid-template-rows:\s*minmax\(0, 1fr\) auto;/);
    expect(code).toMatch(/\.amida-frame\[data-step='setup'\] \.amida-stage\s*\{\s*block-size:\s*auto;/);
  });

  it('Given たどる線 / When 規則を読む / Then 動かすのは修飾のときだけで、長さと遅れは変数から読む（既定は描き終えた姿）', () => {
    expect(foundBody(rulesOf(css, '.bd-trace--run'), '.bd-trace--run')).toMatch(/stroke-dashoffset:\s*0;/);
    expect(foundBody(rulesOf(css, '.bd-trace--run'), '.bd-trace--run')).not.toMatch(/animation/);
    expect(foundBody(rulesOf(css, '.bd-trace--moving'), '.bd-trace--moving')).toMatch(
      /animation:\s*amida-trace var\(--amida-trace-ms\) linear var\(--amida-trace-delay\) both;/,
    );
  });

  it('Given 知らせ・帯 / When 規則を読む / Then 知らせは高さを固定せず（切らない）最低 2 行分を確保し、帯は押せる大きさの 1 段分を常に確保して下端に留めない（段の間で盤の高さが動かず、字を拡大しても舞台を覆わない）', () => {
    const readout = foundBody(rulesOf(css, '.amida-readout'), '.amida-readout');
    expect(readout).toMatch(/min-block-size:\s*calc\(2 \* var\(--font-size-lg\) \* var\(--amida-readout-lh\)\);/);
    expect(readout).not.toMatch(/(^|[^-])block-size:/m);
    expect(readout).not.toMatch(/overflow:\s*hidden/);
    expect(foundBody(rulesOf(css, '.amida-actions'), '.amida-actions')).toMatch(/min-block-size:\s*var\(--tap-target\);/);
    // 狭い幅は 3 行分に、字を拡大した分（1rem - 16px）の 4 倍を足す（字 200% の幅 320 で、選ぶ段の知らせが結果の段と同じ高さに収まる）
    expect(code).toMatch(/@media \(width < 40rem\) \{\s*\.amida-readout \{\s*min-block-size:\s*calc\(3 \* var\(--font-size-lg\) \* var\(--amida-readout-lh\) \+ 4 \* \(1rem - 16px\)\);/);
    // 下端に留まる帯（`ui-actions--dock`）は、用意の段の「始める」だけ（枠の部品が段で付け外しする）
    expect(code).not.toMatch(/position:\s*sticky/);
  });

  it('Given 盤の札 / When 規則を読む / Then 名前の札も行き先の札も、どの幅・列数でも 44px 以上を下回らない（札の置き場が持つ最小の幅と高さ）', () => {
    expect(COLUMN_MIN).toBeGreaterThanOrEqual(44);
    expect(ROW_MIN).toBeGreaterThanOrEqual(44);
    // 札の置き場（`.bd-head-item`・`.bd-foot-item`）は、札の間の余白を内側の余白（padding）で持つ。余白は札の大きさから引かれるので、
    // 置き場の大きさから余白を引いた「札そのもの」が 44px 以上でなければならない（畳んだ行き先の札が 41px だった）
    expect(foundBody(rulesOf(css, '.bd-foot-item'), '.bd-foot-item')).toMatch(new RegExp(`padding:\\s*${CARD_GAP / 2}px;`));
    expect(FOLDED_FOOT - CARD_GAP).toBeGreaterThanOrEqual(44);
    // 縦の盤の列は、字の大きさ 100% で 47px（札の間の 3px を引いて 44px）より細くしない。30 列・幅 1920 でもこの下限に収まる
    for (const scale of [1, 2]) {
      for (const width of [320, 390, 768, 1280, 1920]) {
        for (const count of [2, 5, 10, 30]) {
          const board = layoutBoard({ width: width - 32, height: 480, count, scale });
          const where = `${width}px・${count} 列・字 ${scale * 100}%`;
          // 縦の盤は列の幅・横倒しは行の高さが札の短い辺
          expect(board.colSize - CARD_GAP, where).toBeGreaterThanOrEqual(44);
          if (board.orient === 'h') {
            expect(board.foot - CARD_GAP, `${where}: 行き先の札の幅`).toBeGreaterThanOrEqual(44);
            expect(board.head - CARD_GAP, `${where}: 名前の札の幅`).toBeGreaterThanOrEqual(44);
          }
        }
      }
    }
  });

  it('Given 見えない写し / When 規則を読む / Then 中の要素も全部 visibility: hidden（持ち帰りのボタンは字の入れ物に visible を直に書くので、!important で隠す）', () => {
    expect(code).toMatch(/\.amida-ghost \* \{\s*visibility:\s*hidden !important;/);
  });

  it('Given 結果の「誰がどれか」 / When 規則を読む / Then 「入れ替える」の欄は折り返さない（折り返すと狭い幅で札が崩れる。#735 の実画面）', () => {
    expect(foundBody(rulesOf(css, '.amida-table-swap'), '.amida-table-swap')).toMatch(/white-space:\s*nowrap;/);
  });

  it('Given 知らせの置き場 / When 規則を読む / Then 文言が無いときも 1 行分の高さを持つ', () => {
    expect(foundBody(rulesOf(css, '.amida-notice'), '.amida-notice')).toMatch(/min-block-size:\s*1lh;/);
  });
});

/**
 * @requirements #764 4 回目の直し（所有の印は縁で描く・「自分」と ◆ は札の角・説明の文は本文の太さ・スマホの縦の詰め）
 */
describe('札の所有の印・角の印・説明の文・縦の詰め', () => {
  it('Given 狭い幅（tight）の自分の札 / When 規則を読む / Then 所有は縁（border-inline-start）で描き、影（box-shadow）に頼らない（強制カラーでも残る）', () => {
    const own = foundBody(rulesOf(css, ".bd[data-tight='true'] .bd-head.is-own"), "tight の自分の札");
    expect(own).toMatch(/border-inline-start:\s*5px solid var\(--coal\);/);
    expect(own).not.toMatch(/box-shadow/);
    // 「自分」の札は狭くても畳まない（番号だけ畳む）
    expect(code).not.toMatch(/data-tight='true'\] \.bd-head-tag/);
    expect(foundBody(rulesOf(css, ".bd[data-tight='true'] .bd-head-no"), 'tight の番号')).toMatch(/display:\s*none;/);
  });

  it('Given 「自分」の札と ◆ / When 規則を読む / Then どちらも札の角に絶対配置し、名前・行き先の字の幅を取らない', () => {
    const tag = foundBody(rulesOf(css, '.bd-head-tag'), '.bd-head-tag');
    expect(tag).toMatch(/position:\s*absolute;/);
    expect(tag).toMatch(/inset-block-start:\s*0;/);
    expect(tag).toMatch(/white-space:\s*nowrap;/);
    expect(foundBody(rulesOf(css, ".bd:not([data-fold='true']):not(.bd--v[data-narrow='true']) .bd-foot-mark"), '◆')).toMatch(/position:\s*absolute;/);
  });

  it('Given 行き先の札の字 / When 規則を読む / Then 語のまとまりで折る（keep-all・strict）。「朝会の進／行 3」と語の途中で折らない', () => {
    const name = foundBody(rulesOf(css, '.bd-foot-name'), '.bd-foot-name');
    expect(name).toMatch(/word-break:\s*keep-all;/);
    expect(name).toMatch(/line-break:\s*strict;/);
  });

  it('Given 結果の説明の文 / When 規則を読む / Then 本文の太さ（400）・大きさに戻し、明るさ（色）は結果の宣言のまま保つ', () => {
    const hint = foundBody(rulesOf(css, ".amida-frame[data-step='result'] .amida-readout[data-tone='hint']"), '説明の文');
    expect(hint).toMatch(/font-weight:\s*400;/);
    expect(hint).toMatch(/font-size:\s*var\(--font-size-base\);/);
    expect(hint).not.toMatch(/color:/);
  });

  it('Given 幅 40rem 未満 / When 規則を読む / Then 盤と知らせの間・知らせと操作の間・操作の下の余白を詰める', () => {
    expect(code).toMatch(/@media \(width < 40rem\) \{\s*\.amida-frame:not\(\[data-step='setup'\]\) \.amida-stage \{\s*row-gap:\s*var\(--space-2\);\s*\}\s*\.amida-strip \{\s*gap:\s*var\(--space-1\);/);
    expect(code).toMatch(/@media \(width < 40rem\) \{\s*\.amida-page \{\s*padding-block-end:\s*var\(--space-5\);/);
  });
});

/**
 * @requirements #764 5 回目の直し（狭い幅の自分の札の名前の幅・広い幅の自分の札の名前の高さ）
 */
describe('自分の札の名前は、他人の札と同じ幅・同じ高さに並ぶ', () => {
  it('Given 狭い幅（tight）の自分の札 / When 規則を読む / Then 縁が太った分（5px − 1px = 4px）だけ左の内側の余白（6px）を減らし、2px にする', () => {
    const own = foundBody(rulesOf(css, ".bd[data-tight='true'] .bd-head.is-own"), 'tight の自分の札');
    expect(own).toMatch(/border-inline-start:\s*5px solid var\(--coal\);/);
    expect(own).toMatch(/padding-inline-start:\s*2px;/);
  });

  it('Given 広い幅の自分の札 / When 規則を読む / Then 「自分」の札の分だけ上を空ける余白を持たない（名前が下へ押されない。札が低い狭い幅（tight）だけが空ける）', () => {
    expect(code).not.toMatch(/\.bd:not\(\.bd--v\[data-narrow='true'\]\) \.bd-head\.is-own\s*\{/);
    expect(foundBody(rulesOf(css, ".bd[data-tight='true'] .bd-head.is-own"), 'tight の自分の札')).toMatch(/padding-block-start:/);
    expect(foundBody(rulesOf(css, '.bd-head-tag'), '.bd-head-tag')).toMatch(/position:\s*absolute;/);
  });
});

/**
 * @requirements #764 6 回目の直し（「自分」の札と名前の字の重なり）
 */
describe('「自分」の札は、横倒しの盤と広い幅の低い札でも名前の字に重ならない', () => {
  it('Given 横倒しの盤（幅 640〜1023・文字 200% など `tight` でない形）の自分の札 / When 規則を読む / Then 上を空ける余白は `tight` でなく横倒しの盤（.bd--h）が持つ', () => {
    const own = foundBody(rulesOf(css, '.bd--h .bd-head.is-own'), '横倒しの盤の自分の札');
    expect(own).toMatch(/padding-block-start:\s*calc\(var\(--font-size-xs\) \* 1\.25\);/);
  });

  it('Given 広い幅の低い札（高さ 53px・名前が 1 行で札の中央）/ When 「自分」の札の規則を読む / Then 札の高さは字の大きさと同じ（line-height: 1）で、中央の名前の字に触れない', () => {
    expect(foundBody(rulesOf(css, '.bd-head-tag'), '.bd-head-tag')).toMatch(/line-height:\s*1;/);
  });
});

describe('狭い幅の帯の操作（画面の CSS）', () => {
  it('Given 狭い幅の帯の規則 / When 読む / Then 伸ばして字を詰める対象から外すのは「持ち帰りに入れる」だけで、先頭のボタン一般ではない', () => {
    const narrow = code.match(/\.amida-actions:not\(\.ui-actions--dock\) > \.ui-button([^{]*)\{/);
    expect(narrow?.[1]?.trim()).toBe(':not([data-takeaway-put])');
  });
});
