/**
 * ダイスの段組みの CSS の契約（#769 で、2026-12-09 に「盤と手元（脇）の 2 区画」へ組み直し。以前は #725 設計 §12.2 の改定・2026-12-06）。
 * 広い幅（64rem 以上）は 盤｜手元（19rem の脇）。積む幅（64rem 未満）は 盤 → 手元の 1 列。
 * DOM の順（盤 → 手元）は変えない（広い幅も積む幅も同じ順で、Tab と読み上げの順と見た目の順が一致する）。
 * 配置の結果（盤の大きさ・1 画面に「振る」が収まること・段の高さの差）は E2E（`dice-layout.spec.ts`・`dice-stage.spec.ts`・`block-gaps.spec.ts`）が測る。
 */
import { describe, expect, it } from 'vitest';
import { foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';

const css = read('src/index.css');
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
const stageCss = read('src/stage.css');

/** 指した @media の中身（波括弧の対応で切り出す）。無ければ空文字。 */
function mediaBlock(source: string, query: string): string {
  const start = source.indexOf(`@media ${query} {`);
  if (start < 0) return '';
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') depth -= 1;
    if (depth === 0) return source.slice(source.indexOf('{', start) + 1, i);
  }
  return '';
}

const WIDE = '(width >= 64rem)';

describe('ページの骨組み（見出し → 段組みの 2 行が画面いっぱいの高さ）', () => {
  it('Given ダイスの部屋のページ / When 規則を読む / Then 見出しと段組みの 2 行の格子で、段組みが残りの高さを取り、ページの高さの下限は画面の高さ（100dvh）', () => {
    const body = foundBody(rulesOf(code, '.dice-screen'), '.dice-screen');
    expect(body).toMatch(/grid-template-rows:\s*auto minmax\(0,\s*1fr\);/);
    expect(body).toMatch(/min-block-size:\s*100dvh;/);
    expect(body).toMatch(/gap:\s*var\(--space-3\);/);
  });

  it('Given 積む幅 / When ページの下の余白を読む / Then 帯（式と「振る」）が画面の下端に付くよう持たず、広い幅だけ var(--space-4) を持つ', () => {
    const outside = foundBody(rulesOf(code, '.dice-screen'), '.dice-screen');
    expect(outside).toMatch(/padding-block:\s*var\(--space-3\) 0;/);
    const wide = mediaBlock(code, WIDE);
    expect(wide).toMatch(/\.dice-screen\s*\{[^}]*min-block-size:\s*calc\(100dvh - var\(--space-4\)\);/);
  });

  it('Given main（.ui-page） / When ページ自身の余白を読む / Then 上は 0、下だけ space-4 を持つ（上の余白は .dice-screen、帯のすぐ下の余白はページ）', () => {
    const page = foundBody(rulesOf(code, '.ui-page:has(.dice-screen)'), '.ui-page:has(.dice-screen)');
    expect(page).toMatch(/padding-block:\s*0 var\(--space-4\);/);
  });
});

describe('段組み（盤と手元の 2 区画）', () => {
  it('Given 積む幅（64rem 未満） / When 基本の規則を読む / Then 1 列で、盤が残りの高さを取り（下限は 12rem）、手元は中身の高さ', () => {
    const base = foundBody(rulesOf(code, '.dice-workspace'), '.dice-workspace');
    expect(base).toMatch(/--dice-board-min:\s*12rem;/);
    expect(base).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\);/);
    expect(base).toMatch(/grid-template-rows:\s*minmax\(var\(--dice-board-min\),\s*1fr\) auto;/);
    expect(base).not.toMatch(/grid-template-areas/);
  });

  it('Given 64rem 以上 / When .dice-workspace の規則を読む / Then 盤｜手元（19rem）の 1 段で、段組みの高さの下限は 30rem（脇の部品が収まる高さ。これより低い画面はページが伸びる）', () => {
    const wide = mediaBlock(code, WIDE);
    const body = foundBody(rulesOf(wide, '.dice-workspace'), '.dice-workspace');
    expect(body).toMatch(/--dice-rail-w:\s*19rem;/);
    expect(body).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\) var\(--dice-rail-w\);/);
    // #769 レビュー 9: 下限は固定の 30rem でなく脇の中身の高さ（文字を大きくしても「振る」が最初の画面に入る）
    expect(body).toMatch(/grid-template-rows:\s*minmax\(min-content,\s*1fr\);/);
    expect(body).toMatch(/min-block-size:\s*min-content;/);
  });

  it('Given 盤の区画 / When 規則を読む / Then 中身の高さで段組みを押し広げず（contain: size）、下限は --dice-board-min。生の px を書かない', () => {
    const body = foundBody(rulesOf(code, '.dice-stage-area'), '.dice-stage-area');
    expect(body).toMatch(/contain:\s*size;/);
    expect(body).toMatch(/min-block-size:\s*var\(--dice-board-min\);/);
    expect(code).not.toMatch(/(?:block-size|height):\s*[\d.]+px/);
  });

  it('Given 手元（.dice-rail） / When 広い幅の規則を読む / Then 行は 直前の札 → タブ → 中ほど（残り・下限 8rem）→ 式と「振る」で、左に縦の仕切りの縁', () => {
    const wide = mediaBlock(code, WIDE);
    const body = foundBody(rulesOf(wide, '.dice-rail'), '.dice-rail');
    expect(body).toMatch(/grid-template-rows:\s*auto auto minmax\(min\(8rem,\s*20vh\),\s*1fr\) auto;/);
    expect(body).toMatch(/border-inline-start:\s*1px solid var\(--line\);/);
  });

  it('Given 手元の中ほど（.dice-rail-panel） / When 規則を読む / Then 札やログの行の数で脇の高さを押し広げず（contain: size）、下限は 8rem。札の一覧（.dice-pattern-cards）は中だけがスクロールする', () => {
    const input = read('src/input.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const panel = foundBody(rulesOf(input, '.dice-rail-panel'), '.dice-rail-panel');
    expect(panel).toMatch(/contain:\s*size;/);
    expect(panel).toMatch(/min-block-size:\s*min\(8rem,\s*20vh\);/);
    const cards = foundBody(rulesOf(input, '.dice-pattern-cards'), '.dice-pattern-cards');
    expect(cards).toMatch(/overflow-y:\s*auto;/);
  });

  it('Given 積む幅の 40rem 未満 / When 盤の区画を読む / Then 盤を器の左右の余白まで広げる（負の margin-inline）', () => {
    const narrow = mediaBlock(code, '(width < 40rem)');
    expect(narrow).toMatch(/\.dice-stage-area\s*\{[^}]*margin-inline:\s*calc\(/);
  });

  it('Given 3D の盤 / When 規則を読む / Then 高さは盤の区画の箱に任せ（auto）、箱の中で 4:3 に収まるのは描画側。盤の高さの変数（--dice-board-h・--dice-stage-h）は持たない', () => {
    const bodies = rulesOf(stageCss, '.dice-stage3d-board');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatch(/block-size:\s*auto;/);
    expect(bodies[0]).not.toMatch(/aspect-ratio/);
    expect(code + stageCss).not.toMatch(/--dice-board-h|--dice-stage-h/);
  });

  it('Given 数字の盤 / When 規則を読む / Then 区画の中で縮められ（min-block-size: 0）、収まらない札は盤の中でスクロールする。空のときは 3D の空の盤と同じ床と縁の箱', () => {
    const resultCss = read('src/result.css');
    const stage = foundBody(rulesOf(resultCss, '.dice-stage-area > .dice-stage'), '.dice-stage-area > .dice-stage');
    expect(stage).toMatch(/min-block-size:\s*0;/);
    expect(stage).toMatch(/overflow-y:\s*auto;/);
    const empty = foundBody(rulesOf(resultCss, '.dice-stage:has(> .dice-hint)'), '.dice-stage:has(> .dice-hint)');
    expect(empty).toMatch(/background:\s*var\(--felt-800\);/);
    expect(empty).toMatch(/border:\s*var\(--space-3\) solid var\(--felt-950\);/);
  });

  it('Given 数字の盤の理由の一言（#785 直し 4） / When 規則を読む / Then 格子の全幅を使う最初の行（1 行目）に置き、一言があるときだけ札を 1 行ずつ下げる（盤のスクロールが上端のとき見える）。sticky は使わない', () => {
    const resultCss = read('src/result.css');
    const note = foundBody(rulesOf(resultCss, '.dice-stage-note'), '.dice-stage-note');
    expect(note).toMatch(/grid-column:\s*1\s*\/\s*-1;/);
    expect(note).toMatch(/grid-row:\s*1;/);
    expect(note).not.toMatch(/position:\s*(absolute|fixed|sticky)/);
    const rows: Record<string, string> = { '0': '2', '1': '2', '2': '3', '3': '3' };
    for (const [slot, row] of Object.entries(rows)) {
      const sel = `.dice-stage:has(> .dice-stage-note) > .dice-tray[data-slot='${slot}']`;
      expect(foundBody(rulesOf(resultCss, sel), sel), sel).toMatch(new RegExp(`grid-row:\\s*${row};`));
    }
  });

  it('Given 数字の盤の知らせ（#898） / When 規則を読む / Then 字は本文の大きさ（指定しない）と本文の色。空の盤では全幅で、文と知らせが盤より高くても上が切れない', () => {
    const resultCss = read('src/result.css');
    const note = foundBody(rulesOf(resultCss, '.dice-stage-note'), '.dice-stage-note');
    expect(note).not.toMatch(/font-size/);
    expect(note).toMatch(/justify-self:\s*stretch;/);
    const text = foundBody(rulesOf(resultCss, '.dice-stage-note-text'), '.dice-stage-note-text');
    expect(text).not.toMatch(/font-size|opacity/);
    expect(text).toMatch(/color:\s*var\(--ivory\);/);
    const empty = foundBody(rulesOf(resultCss, '.dice-stage:has(> .dice-hint)'), '.dice-stage:has(> .dice-hint)');
    expect(empty).toMatch(/align-content:\s*safe center;/);
  });

  it('Given まだ振られていない盤 / When 空の盤の規則を読む / Then 床と縁は語彙のトークンで描く（生の色を書かない）', () => {
    const body = foundBody(rulesOf(stageCss, '.dice-stage3d-board--empty'), '.dice-stage3d-board--empty');
    expect(body).toMatch(/background:\s*var\(--felt-800\);/);
    expect(body).toMatch(/border:\s*var\(--space-3\) solid var\(--felt-950\);/);
    expect(body).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});

/** @requirements #769 レビュー 1 回目 2・6・8（選択の印は形で・帯を低く・つまみ・札） */
describe('選択の印と手元の帯（#769 レビュー 1）', () => {
  const input = read('src/input.css');
  const inputCode = input.replace(/\/\*[\s\S]*?\*\//g, '');

  it('Given タブ / When 規則を読む / Then 選ばれていない側は下線そのものを描かない（透明の線にしない）。選ばれた側だけが solid の線', () => {
    const tab = foundBody(rulesOf(inputCode, '.dice-tab'), '.dice-tab');
    expect(tab).toMatch(/border-block-end-style:\s*none;/);
    expect(tab).not.toMatch(/solid transparent/);
    const selected = foundBody(rulesOf(inputCode, ".dice-tab[aria-selected='true']"), ".dice-tab[aria-selected='true']");
    expect(selected).toMatch(/border-block-end:\s*var\(--space-1\) solid var\(--gold-bright\);/);
  });

  it('Given 伏せて振るのつまみ / When 規則を読む / Then 札の縁はオンのときだけ（透明の線にしない）。オンはチェックの印を出す', () => {
    const base = foundBody(rulesOf(inputCode, '.dice-secret'), '.dice-secret');
    expect(base).toMatch(/border:\s*0;/);
    expect(base).not.toMatch(/transparent/);
    expect(foundBody(rulesOf(inputCode, '.dice-secret::after'), '.dice-secret::after')).toMatch(/display:\s*none;/);
    expect(foundBody(rulesOf(inputCode, '.dice-secret:has(input:checked)::after'), '.dice-secret:has(input:checked)::after')).toMatch(/display:\s*block;/);
    expect(foundBody(rulesOf(inputCode, '.dice-secret:has(input:checked)'), '.dice-secret:has(input:checked)')).toMatch(/border:\s*1px solid var\(--gold-bright\);/);
  });

  it('Given 押せないボタン（aria-disabled） / When 規則を読む / Then 強制カラーでも分かるよう縁が破線（フィルターの暗さだけに頼らない）', () => {
    const body = foundBody(rulesOf(inputCode, ".dice-form .ui-button[aria-disabled='true']"), ".dice-form .ui-button[aria-disabled='true']");
    expect(body).toMatch(/border-style:\s*dashed;/);
  });

  it('Given 積む幅の帯 / When 規則を読む / Then 余白は詰める', () => {
    const narrow = mediaBlock(inputCode, '(width < 64rem)');
    expect(narrow).toMatch(/padding:\s*var\(--space-2\) clamp\(/);
  });

  it('Given 名前の無いパターンの札 / When 規則を読む / Then 式は名前のある札と同じ右寄せ（左寄せへ落とす規則を持たない）', () => {
    expect(inputCode).not.toMatch(/b:empty \+ code/);
    expect(foundBody(rulesOf(inputCode, '.dice-pattern-card code'), '.dice-pattern-card code')).toMatch(/grid-column:\s*-2\s*\/\s*-1;/);
  });
});

/**
 * @requirements #769 レビュー 2 回目 2・3・6（札 1 枚の高さの下限・札は暗い面・枠の面の行のまとまりと下の余白）
 */
describe('パターンのタブの下限と札・枠の面の行', () => {
  const inputCode = read('src/input.css').replace(/\/\*[\s\S]*?\*\//g, '');

  /** @requirements #769 レビュー 4 回目 1（行の下限はどのタブでも同じ。タブごとに変えると、切り替えるたびに脇の高さと盤の区画が動く） */
  it('Given 広い幅 / When パターンとログの手元（.dice-rail[data-tab]）を読む / Then 中ほどの行の下限は「札 1 枚と頭の操作が見える高さ」（--dice-cards-need）まで広がり、脇の縦の間は画面の高さで詰める。2 つのタブで同じ規則', () => {
    const wide = mediaBlock(code, WIDE);
    for (const tab of ['patterns', 'log']) {
      const rail = foundBody(rulesOf(wide, `.dice-rail[data-tab='${tab}']`), `.dice-rail[data-tab='${tab}']`);
      expect(rail, `${tab}: 札 1 枚の高さの変数`).toMatch(/--dice-cards-need:\s*calc\(/);
      expect(rail, `${tab}: 行の下限`).toMatch(/grid-template-rows:\s*auto auto minmax\(max\(min\(8rem,\s*20vh\),\s*var\(--dice-cards-need\)\),\s*1fr\) auto;/);
    }
    expect(foundBody(rulesOf(wide, '.dice-rail'), '.dice-rail')).toMatch(/gap:\s*min\(var\(--space-3\),\s*2vh\);/);
    // 規則が 1 つだけ（タブごとに別の下限を持たない）
    expect(wide).not.toMatch(/--dice-log-need/);
  });

  it('Given 中ほど（パターンもログも） / When 規則を読む / Then 下限は 8rem（画面の 2 割まで）と --dice-cards-need の大きいほうで、2 つのタブで同じ', () => {
    for (const tab of ['patterns', 'log']) {
      const panel = rulesOf(inputCode, `.dice-rail-panel[data-tab='${tab}']`).join('\n');
      expect(panel, `${tab}: 中ほどの下限`).toMatch(/min-block-size:\s*max\(min\(8rem,\s*20vh\),\s*var\(--dice-cards-need\)\);/);
    }
    expect(inputCode).not.toMatch(/--dice-log-need/);
  });

  /** @requirements #769 レビュー 4 回目 1・2（ログの「1 行が丸ごと見え、書き出しが切れない」高さは、脇の行を伸ばさず、中ほどの中で送って満たす） */
  it('Given ログのタブの中ほど / When 規則を読む / Then 自分の中で縦に送れる（overflow-y: auto）', () => {
    const panel = foundBody(rulesOf(inputCode, ".dice-rail-panel[data-tab='log']"), ".dice-rail-panel[data-tab='log']");
    expect(panel).toMatch(/overflow-y:\s*auto;/);
    expect(panel).toMatch(/overflow-x:\s*hidden;/);
  });

  it('Given 中ほどの中のログ / When 規則を読む / Then 一覧は基準 0 から伸び（flex: 1 1 0）、下限は 1 行（7.5rem）。ログ自身は中身の下限（auto）より縮まず、書き出しの下に押せる範囲のぶんの余白を持つ', () => {
    const resultCode = read('src/result.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const list = foundBody(rulesOf(resultCode, '.dice-rail-panel .dice-log-scroll'), '.dice-rail-panel .dice-log-scroll');
    expect(list).toMatch(/flex:\s*1 1 0;/);
    expect(list).toMatch(/min-block-size:\s*7\.5rem;/);
    const log = foundBody(rulesOf(resultCode, '.dice-rail-panel .dice-log'), '.dice-rail-panel .dice-log');
    expect(log).toMatch(/min-block-size:\s*auto;/);
    // 書き出しのボタンは 44px の本物の大きさ（#763）。押せる範囲を外へ広げる余白・間の詰めは持たない
    expect(rulesOf(resultCode, '.dice-rail-panel .dice-log-export')).toEqual([]);
    // 見出しの行（44px のボタンの段）は縮めない（低い送る形でボタンが潰れない）
    expect(foundBody(rulesOf(resultCode, '.dice-log-head'), '.dice-log-head')).toMatch(/flex:\s*none;/);
  });

  it('Given パターンの札 / When 規則を読む / Then 象牙でなく暗い緑の面・押せる大きさ・式は右寄せ（名前の有無にかかわらず）', () => {
    // Given（前提の段は無い。describe の外で読んだ input.css を見る）
    // When
    const card = foundBody(rulesOf(inputCode, '.dice-pattern-card'), '.dice-pattern-card');
    // Then
    expect(card).toMatch(/background:\s*linear-gradient\(180deg,\s*var\(--felt-700\),\s*var\(--felt-800\)\) var\(--felt-700\);/);
    expect(card).not.toMatch(/background:[^;]*var\(--ivory\)/);
    expect(card).toMatch(/min-block-size:\s*var\(--tap-target\);/);
    expect(foundBody(rulesOf(inputCode, '.dice-pattern-card code'), '.dice-pattern-card code')).toMatch(/justify-self:\s*end;/);
  });

  it('Given 枠の面の行 / When 規則を読む / Then 薄い地でひとまとまりにし、下端は本文の中なので、中身との間は本文の gap が持つ', () => {
    expect(foundBody(rulesOf(inputCode, '.dice-face-row'), '.dice-face-row')).toMatch(/background:\s*var\(--card-inline\);/);
    expect(foundBody(rulesOf(inputCode, '.dice-panel-body'), '.dice-panel-body')).toMatch(/gap:\s*var\(--space-4\);/);
    expect(foundBody(rulesOf(inputCode, '.dice-panel-body'), '.dice-panel-body')).toMatch(/padding-block-end:\s*0;/);
  });
});

/**
 * @requirements #769 レビュー 5 回目 1・3・4（中ほどが「一覧の下限＋間＋書き出し」を入れられない高さでは、送る場所を中ほどの 1 つにする。
 * 一覧は送らず・下限も持たない。続きの印は中ほどに付け、フォーカスの輪は中ほどの内側に描いて、消えの中でも輪の帯を残す）
 */
describe('広い幅のログのタブで、中ほどが送る形（data-log-scroll="mid"）', () => {
  const resultCode = read('src/result.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const MID = ".dice-rail-panel[data-log-scroll='mid']";

  it('Given 中ほどが送る形 / When 規則を読む / Then 一覧は自分で送らず（overflow: visible）、下限（min-block-size）も持たず、中身の高さで伸びる（flex: none）。ログも中身の高さ', () => {
    const list = foundBody(rulesOf(resultCode, `${MID} .dice-log-scroll`), `${MID} .dice-log-scroll`);
    expect(list).toMatch(/overflow:\s*visible;/);
    expect(list).toMatch(/min-block-size:\s*0;/);
    expect(list).toMatch(/flex:\s*none;/);
    expect(foundBody(rulesOf(resultCode, `${MID} .dice-log`), `${MID} .dice-log`)).toMatch(/flex:\s*none;/);
  });

  it('Given 中ほどが送る形 / When 規則を読む / Then 中ほどを絶対配置の基準にし（書き出しの隠した知らせが外へ出てページを伸ばさない）、押した後の送りは下端の消えのぶん余白を残す', () => {
    const panel = foundBody(rulesOf(resultCode, MID), MID);
    expect(panel).toMatch(/position:\s*relative;/);
    expect(panel).toMatch(/scroll-padding-block-end:\s*3rem;/);
  });

  /** @requirements #769 レビュー 6 回目 2（内側に描くフォーカスの輪が、行の字に重ならない。左右に輪の太さ＋間の余白。横だけ） */
  it('Given 送る領域（一覧・送る形の中ほど） / When 規則を読む / Then 左右に --space-2 の余白を持つ。送る形では一覧は 0（二重にしない）', () => {
    const list = '.dice-rail-panel .dice-log-scroll';
    expect(foundBody(rulesOf(resultCode, list), list)).toMatch(/padding-inline:\s*var\(--space-2\);/);
    expect(foundBody(rulesOf(resultCode, MID), MID)).toMatch(/padding-inline:\s*var\(--space-2\);/);
    expect(foundBody(rulesOf(resultCode, `${MID} .dice-log-scroll`), `${MID} .dice-log-scroll`)).toMatch(/padding-inline:\s*0;/);
    // 上に続きがあるとき（開いた時に見出しの行が上に隠れた）は、上端に細い線と影を描く。上端を薄く消すと、見せた先頭の行の名前と式の字を薄くする（#769 レビュー 10 回目 1）
    const above = `${MID}[data-more-above='true']`;
    const aboveBody = foundBody(rulesOf(resultCode, above), above);
    expect(aboveBody).toMatch(/border-block-start-color:\s*var\(--gold-deep\);/);
    expect(aboveBody).toMatch(/box-shadow:\s*inset 0 0\.375rem 0\.25rem -0\.25rem var\(--gold-deep\);/);
    expect(foundBody(rulesOf(resultCode, MID), MID)).toMatch(/border-block-start:\s*2px solid transparent;/);
    expect(aboveBody).not.toMatch(/mask-image/);
    expect(rulesOf(resultCode, `${MID}[data-more-above='true']:focus-visible`)).toEqual([]);
    // 見出しの行は中ほどの余白の内側に置く。余白を打ち消すと、見出しの字とボタンの左端がフォーカスの輪の内側の端に重なる（#769 レビュー 8 回目 2）
    expect(rulesOf(resultCode, `${MID} .dice-log-head`)).toEqual([]);
  });

  it('Given 続きがある送る中ほど / When 規則を読む / Then 下端が薄く消える（mask-image）', () => {
    const body = foundBody(rulesOf(resultCode, `${MID}[data-more-below='true']`), `${MID}[data-more-below='true']`);
    expect(body).toMatch(/mask-image:\s*linear-gradient\(to bottom,/);
  });

  it('Given 送る中ほどにフォーカス / When 規則を読む / Then 輪は中ほどの内側に描く（負のオフセット）。続きの印があっても、輪の帯（2 枚目のマスク）は消さない', () => {
    expect(foundBody(rulesOf(resultCode, `${MID}:focus-visible`), `${MID}:focus-visible`)).toMatch(/outline-offset:\s*calc\(var\(--space-1\) \* -1\);/);
    const carve = foundBody(rulesOf(resultCode, `${MID}[data-more-below='true']:focus-visible`), `${MID}[data-more-below='true']:focus-visible`);
    expect((carve.match(/linear-gradient\(/g) ?? []).length).toBe(2);
    expect(carve).toMatch(/mask-size:\s*100% 100%,\s*100% calc\(var\(--space-1\) \* 2 \+ 0\.25rem\);/);
  });

  it('Given 一覧が自分で送る形（文字 100% など）の一覧にフォーカス / When 規則を読む / Then 輪は内側に描き、続きの印があっても輪の帯は残す', () => {
    const list = '.dice-rail-panel .dice-log-scroll';
    expect(foundBody(rulesOf(resultCode, `${list}:focus-visible`), `${list}:focus-visible`)).toMatch(/outline-offset:\s*calc\(var\(--space-1\) \* -1\);/);
    const carve = foundBody(rulesOf(resultCode, `${list}[data-more-below='true']:focus-visible`), `${list}[data-more-below='true']:focus-visible`);
    expect((carve.match(/linear-gradient\(/g) ?? []).length).toBe(2);
  });
});

describe('パターンの札の並びは長い名前・式で横に広がらない（#785）', () => {
  const inputCode = read('src/input.css').replace(/\/\*[\s\S]*?\*\//g, '');

  it('Given 札の並び / When 規則を読む / Then 列は一覧の幅を上限にし（minmax(0, 1fr)）、横には送らない', () => {
    const cards = foundBody(rulesOf(inputCode, '.dice-pattern-cards'), '.dice-pattern-cards');
    expect(cards).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\);/);
    expect(cards).toMatch(/overflow-x:\s*hidden;/);
  });

  it('Given 札 / When 規則を読む / Then 名前と式は幅を分け合い（どちらも minmax(0, auto)。式が名前を 4 字に押し潰さない）、式は縮めて省略（…）し、名前も省略する。名前の無い札は式が全幅', () => {
    const card = foundBody(rulesOf(inputCode, '.dice-pattern-card'), '.dice-pattern-card');
    expect(card).toMatch(/grid-template-columns:\s*max-content minmax\(0,\s*auto\) minmax\(0,\s*auto\);/);
    expect(card).not.toMatch(/4ch/);
    const unnamed = foundBody(rulesOf(inputCode, '.dice-pattern-card:has(> b:empty)'), '.dice-pattern-card:has(> b:empty)');
    expect(unnamed).toMatch(/grid-template-columns:\s*max-content minmax\(0,\s*1fr\);/);
    const expr = foundBody(rulesOf(inputCode, '.dice-pattern-card code'), '.dice-pattern-card code');
    expect(expr).toMatch(/min-inline-size:\s*0;/);
    expect(expr).toMatch(/overflow:\s*hidden;/);
    expect(expr).toMatch(/text-overflow:\s*ellipsis;/);
    expect(expr).toMatch(/white-space:\s*nowrap;/);
  });
});

/** @requirements #897（積む幅は札の 1 列。列の中だけを横に送り、文字を大きくしても列が潰れない。配置の結果は E2E が測る） */
describe('積む幅の札の 1 列（.dice-pick）', () => {
  const inputCode = read('src/input.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const body = (selector: string): string => foundBody(rulesOf(inputCode, selector), selector);

  it('Given 札の列 / When 規則を読む / Then 同じ一覧を横に並べて列の中で送り、札は縮まず 1 枚の幅に上限がある（次の札が覗く）', () => {
    // When
    const list = body('.dice-pick .dice-pattern-cards');
    const item = body('.dice-pick .dice-pattern-cards > li');
    // Then
    expect(list).toMatch(/display:\s*flex;/);
    expect(list).toMatch(/overflow-x:\s*auto;/);
    expect(item).toMatch(/flex:\s*none;/);
    expect(item).toMatch(/max-inline-size:\s*min\(14rem,\s*100%\);/);
  });

  it('Given 「式を組む」と札の列 / When 規則を読む / Then 列が 10rem を取れなければ次の行へ回る', () => {
    expect(body('.dice-pick')).toMatch(/flex-wrap:\s*wrap;/);
    expect(body('.dice-pick-field')).toMatch(/flex:\s*1 1 10rem;/);
  });

  it('Given 押せない札 / When 規則を読む / Then 色だけでなく縁の破線でも分かる', () => {
    expect(body(".dice-pattern-card[aria-disabled='true']")).toMatch(/border-style:\s*dashed;/);
  });

  it('Given いちばん長い知らせが 1 行に入らない幅 / When 規則を読む / Then 見出しの行に 2 行ぶんを初めから確保する（打っている最中に札が下がらない）', () => {
    // When
    const narrow = mediaBlock(inputCode.replaceAll('@container', '@media'), '(width < 13.2rem)');
    // Then
    expect(body('.dice-pick')).toMatch(/container-type:\s*inline-size;/);
    expect(narrow).toMatch(/\.dice-pick-head\s*\{\s*min-block-size:\s*2lh;/);
    expect(body('.dice-pick-head')).toMatch(/font-size:\s*var\(--font-size-xs\);/);
    expect(narrow).toMatch(/\.dice-pick-head \.dice-notice-text\s*\{\s*scroll-margin:\s*0 0 3rem;/);
  });

  it('Given 送り棒が場所を取る環境 / When 規則を読む / Then 「式を組む」と札は上端でそろい、棒は卓の色', () => {
    // When
    const list = body('.dice-pick .dice-pattern-cards');
    // Then
    expect(body('.dice-pick')).toMatch(/align-items:\s*start;/);
    expect(list).toMatch(/scrollbar-width:\s*thin;/);
    expect(list).toMatch(/scrollbar-color:\s*var\(--gold-edge\) var\(--felt-900\);/);
  });

  it('Given 札のホバー / When 規則を読む / Then 縁が金色になるのは押せる札だけ', () => {
    // When
    const hover = body(".dice-pattern-card:hover:not([aria-disabled='true'])");
    // Then
    expect(hover).toMatch(/border-color:\s*var\(--gold-bright\);/);
    expect(hover).toMatch(/background:\s*linear-gradient\(180deg,\s*var\(--felt-lift\),\s*var\(--felt-700\)\) var\(--felt-lift\);/);
    expect(rulesOf(inputCode, '.dice-pattern-card:hover')).toHaveLength(0);
  });

  it('Given 広い幅の「押すと振る」 / When 規則を読む / Then `.dice-hint` の余白の打ち消しより強い選択子で、行の左端へ寄せる', () => {
    expect(body('.dice-rail-panel-head > .dice-tap-hint')).toMatch(/margin-inline-end:\s*auto;/);
  });

  it('Given 積む幅の知らせ / When 規則を読む / Then 見出しと同じ升に重ね、知らせがある間は見出しを隠す（行の高さは変わらず、押せる操作を覆わない）', () => {
    // When
    const cell = body('.dice-pick-head > *');
    const hidden = body('.dice-pick-head:has(.dice-notice-text) > .dice-pick-caption');
    // Then
    expect(cell).toMatch(/grid-area:\s*1\s*\/\s*1;/);
    expect(hidden).toMatch(/visibility:\s*hidden;/);
    expect(body('.dice-pick-head')).toMatch(/flex:\s*1 0 100%;/);
  });
});

/** @requirements #907（札の長押し。結果は E2E が指で測る） */
describe('パターンの札の長押し', () => {
  const inputCode = read('src/input.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const body = (selector: string): string => foundBody(rulesOf(inputCode, selector), selector);

  it('Given 札 / When 規則を読む / Then 文字の選択・呼び出し・2 度打ちの拡大を出さず、指の送りは許す', () => {
    // Given（前提の段は無い。describe の外で読んだ input.css を見る）
    // When
    const card = body('.dice-pattern-card');
    // Then
    expect(card).toMatch(/touch-action:\s*manipulation;/);
    expect(card).toMatch(/(?<!-)user-select:\s*none;/);
    expect(card).toMatch(/-webkit-touch-callout:\s*none;/);
  });

  it('Given 段の札の置き場 / When 規則を読む / Then 画面に対して固定し、下の操作を塞がない', () => {
    // Given（前提の段は無い。describe の外で読んだ input.css を見る）
    // When
    const float = body('.dice-hold-float');
    // Then
    expect(float).toMatch(/position:\s*fixed;/);
    expect(float).toMatch(/pointer-events:\s*none;/);
    expect(float).toMatch(/padding:\s*var\(--space-2\);/);
  });
});

/** @requirements #908（札は、文を読まなくても押せて振れると分かる。見た目の結果は実画面で撮って見る） */
describe('パターンの札はボタンに見える', () => {
  const inputCode = read('src/input.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const body = (selector: string): string => foundBody(rulesOf(inputCode, selector), selector);

  it('Given 押せる札 / When 規則を読む / Then 金の細い縁と下の厚みを持つ', () => {
    // Given（前提の段は無い。describe の外で読んだ input.css を見る）
    // When
    const card = body('.dice-pattern-card');
    // Then
    expect(card).toMatch(/border:\s*1px solid var\(--gold-edge\);/);
    expect(card).toMatch(/box-shadow:\s*0 2px 0 var\(--gold-deep\),\s*var\(--shadow-button\);/);
  });

  it('Given 押せる札を押している / When 規則を読む / Then 2px 沈んで厚みが減る。押せない札は沈まない', () => {
    // Given（前提の段は無い。describe の外で読んだ input.css を見る）
    // When
    const pressed = body(".dice-pattern-card:active:not([aria-disabled='true'])");
    // Then
    expect(pressed).toMatch(/transform:\s*translateY\(2px\);/);
    expect(pressed).toMatch(/box-shadow:\s*0 0 0 var\(--gold-deep\),\s*var\(--shadow-button-pressed\);/);
    expect(rulesOf(inputCode, '.dice-pattern-card:active')).toHaveLength(0);
  });

  it('Given 押せない札 / When 規則を読む / Then 厚みが無い', () => {
    // Given（前提の段は無い。describe の外で読んだ input.css を見る）
    // When
    const card = body(".dice-pattern-card[aria-disabled='true']");
    // Then
    expect(card).toMatch(/box-shadow:\s*none;/);
  });

  it('Given 横に送る 1 列 / When 規則を読む / Then 下に余白を取り、札の厚みが列の端で切れない', () => {
    // Given（前提の段は無い。describe の外で読んだ input.css を見る）
    // When
    const list = body('.dice-pick .dice-pattern-cards');
    // Then
    expect(list).toMatch(/padding:\s*0 var\(--dice-row-fade\) var\(--space-1\) 0;/);
  });

  it('Given ダイスの絵 / When 規則を読む / Then 金の色で、名前と式に幅を取られても縮まない', () => {
    // Given（前提の段は無い。describe の外で読んだ input.css を見る）
    // When
    const die = body('.dice-pattern-die');
    // Then
    expect(die).toMatch(/color:\s*var\(--gold-bright\);/);
    expect(die).toMatch(/inline-size:\s*1rem;/);
  });

  it('Given 強制カラー / When 規則を読む / Then 絵は字と同じシステム色にする（金は明るい地で見えにくい）', () => {
    // Given（前提の段は無い。describe の外で読んだ input.css を見る）
    // When
    const forced = mediaBlock(inputCode, '(forced-colors: active)');
    // Then
    expect(forced).toMatch(/\.dice-pattern-die\s*\{\s*color:\s*inherit;/);
  });

  it('Given 脇の狭い札 / When 規則を読む / Then 左右の余白と、絵と名前の間を詰めて、名前の幅を守る', () => {
    // Given（前提の段は無い。describe の外で読んだ input.css を見る）
    // When
    const card = body('.dice-pattern-card');
    const die = body('.dice-pattern-die');
    // Then
    expect(card).toMatch(/padding:\s*0 var\(--space-2\);/);
    expect(die).toMatch(/margin-inline-end:\s*calc\(var\(--space-1\) \* -1\);/);
  });

  it('Given 名前と式が横に並ばない幅 / When 規則を読む / Then 絵の右に 2 段で積み、さらに狭ければ絵を省いて名前と式を残す', () => {
    // Given（前提の段は無い。describe の外で読んだ input.css を見る）
    // When
    const narrow = mediaBlock(inputCode.replaceAll('@container', '@media'), '(width < 20rem)');
    const narrowest = mediaBlock(inputCode.replaceAll('@container', '@media'), '(width < 13.2rem)');
    // Then
    expect(narrow).toMatch(/\.dice-pick \.dice-pattern-card\s*\{\s*grid-template-columns:\s*max-content minmax\(0,\s*auto\);/);
    expect(narrow).toMatch(/\.dice-pick \.dice-pattern-die\s*\{\s*grid-row:\s*span 2;/);
    // 2 段でも札の高さ（44px）を超えない行の高さ
    expect(narrow).toMatch(/line-height:\s*var\(--line-tight\);/);
    expect(narrowest).toMatch(/\.dice-pick \.dice-pattern-die\s*\{\s*display:\s*none;/);
    expect(narrowest).toMatch(/\.dice-pick \.dice-pattern-card\s*\{\s*grid-template-columns:\s*minmax\(0,\s*auto\);/);
  });
});
