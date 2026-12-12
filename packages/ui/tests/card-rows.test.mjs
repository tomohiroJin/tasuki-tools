/**
 * 札の並びの契約（#555・一覧 #4・#8・#9・#21・#27・#28・#30）。
 *
 * 見た目の合否は E2E（`e2e/specs/card-rows.spec.ts`）が矩形で測る。ここは、その前提になる画面の CSS の作り方を字面で固定する
 * （変異検査が走らせられるのは node:test と vitest だけなので、CSS の作り方を、ここで壊して確かめる）。
 * CSS は `@tasuki/test-css` で読む（規則がちょうど 1 つ見つかることを `only` が確かめる。コメントや字下げで範囲を決めない）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mediaBlock, mediaBlocks, only, outsideMedia, rules } from '@tasuki/test-css';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = (p) => readFileSync(root + p, 'utf8');

/** 規則の本体を `名前 → 値` にする（コメントは `rules` が落としている）。 */
function decls(body) {
  const map = new Map();
  for (const part of body.split(';')) {
    const i = part.indexOf(':');
    if (i === -1) continue;
    map.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
  }
  return map;
}

/** `list` から `selector` の規則をちょうど 1 つ取り、宣言の表にする。 */
const ruleDecls = (list, selector) => decls(only(list, selector));

/** 幅を固定する宣言の名前。`min-*` は 0（縮められる）だけを許す。 */
const WIDTH_FIXING = ['width', 'inline-size', 'flex-basis', 'max-width', 'max-inline-size'];

/** 幅を固定していないこと（固定すると右に端数の空きが残る）。 */
function assertNoFixedWidth(map, where) {
  for (const name of WIDTH_FIXING) assert.equal(map.has(name), false, `${where}: ${name} を持たない（幅は列が決める）`);
  for (const name of ['min-width', 'min-inline-size']) {
    if (map.has(name)) assert.equal(map.get(name), '0', `${where}: ${name} は 0 だけ`);
  }
}

const POKER = read('apps/poker-web/src/index.css');
const LANDING = read('apps/landing/src/index.css');
const TABLE = read('apps/landing/src/table/table.css');
const CHECKIN = read('apps/checkin-web/src/table.css');
const SEAT_COLUMNS = 'repeat(auto-fill, minmax(6.5rem, 1fr))';

test('Given poker の席の並び / When 規則を読む / Then 列は 6.5rem の下限で数え（main と同じ数）、幅を人数で絞らず、行の中は上に揃う（#9・#4）', () => {
  const d = ruleDecls(rules(outsideMedia(POKER)), '.participants');
  assert.equal(d.get('display'), 'grid');
  assert.equal(d.get('grid-template-columns'), SEAT_COLUMNS);
  assert.equal(d.get('align-items'), 'start');
  // 列が中身の幅で決まる `.room-main` の中で幅を人数で絞ると、列の数がいつも人数になり、3 人以上で席が 1 行に並んでルーム全体が横にはみ出す
  for (const name of ['max-width', 'max-inline-size', 'width', 'inline-size', 'margin-inline']) assert.equal(d.has(name), false, `.participants: ${name} を持たない`);
  assert.doesNotMatch(read('apps/poker-web/src/components/ParticipantList.tsx'), /--seat-count/);
});

test('Given poker の席 / When 規則を読む / Then 幅を固定しない（固定すると右に端数の空きが残る・#9）', () => {
  assertNoFixedWidth(ruleDecls(rules(outsideMedia(POKER)), '.participants li'), '.participants li');
});

test('Given poker の席の名前 / When 規則を読む / Then 3 行で省略し、省略された名前は押して全文に開ける・title は付けない（#4）', () => {
  const list = rules(outsideMedia(POKER));
  const d = ruleDecls(list, '.participants .name-text');
  assert.equal(d.get('-webkit-line-clamp'), '3');
  assert.equal(d.get('line-clamp'), '3');
  assert.equal(d.get('overflow'), 'hidden');
  const open = ruleDecls(list, ".participants .name-text[data-expanded]");
  assert.equal(open.get('overflow'), 'visible');
  assert.equal(open.get('line-clamp'), 'none');
  assert.equal(open.get('-webkit-line-clamp'), 'unset');
  const tsx = read('apps/poker-web/src/components/ParticipantList.tsx');
  assert.match(tsx, /<ClampedName className="name-text" label=\{label\} \/>/);
  assert.doesNotMatch(tsx, /title=\{label\}/, '名前に title を付けない（名前と説明で二度読まれる）');
  const part = read('packages/web-kit/src/room/clamped-name.tsx');
  assert.match(part, /role: 'button'/);
  assert.match(part, /'aria-expanded': expanded/);
  assert.match(part, /document\.fonts\.addEventListener\('loadingdone'/);
});

test('Given お題も記録も無い poker のルーム / When 規則を読む / Then 操作の面を細い列に絞らない（見出しと左右の端が揃う・#8）', () => {
  for (const { selector, body } of rules(POKER)) {
    assert.doesNotMatch(body, /max-width:\s*46rem/, `${selector}: 46rem に絞らない`);
    if (selector.split(',').some((part) => /(^|\s)\.room-main$/.test(part.trim()))) {
      assert.doesNotMatch(body, /margin-inline:\s*auto/, `${selector}: 中央に寄せない`);
    }
  }
});

test('Given poker の手札 / When 規則を読む / Then 操作の面が手札より広いとき中央に置く（1920px で左に寄らない・#8）', () => {
  assert.equal(ruleDecls(rules(outsideMedia(POKER)), '.card-hand').get('justify-content'), 'center');
  const narrow = rules(mediaBlock(POKER, '@container room-main (width < 39rem)'));
  assert.equal(ruleDecls(narrow, '.card-hand').get('justify-content'), 'center');
});

test('Given landing の道具の札 / When 幅の段の外の規則を読む / Then 札は縦長の比を外した横長（絵が左・文字が右）で、置かれたマスと同じ幅（#21・#684）', () => {
  // 横長が既定（#684）。縦長の実物大の扇は #739 でやめた
  const list = rules(outsideMedia(LANDING));
  const d = ruleDecls(list, '.tool-card');
  assert.equal(d.get('aspect-ratio'), 'auto');
  assert.equal(d.get('grid-template-columns'), 'auto minmax(0, 1fr)');
  assert.equal(d.get('width'), '100%');
  assert.equal(ruleDecls(list, '.hand li').get('container-type'), 'inline-size');
});

test('Given landing の道具の札 / When 札の幅が 18rem に満たない（文字を大きくした 320px など）/ Then 絵を上に回して文字の列に全幅を渡す（#21）', () => {
  const list = rules(mediaBlocks(LANDING, '@container (width < 18rem)'));
  assert.equal(ruleDecls(list, '.tool-card').get('grid-template-columns'), 'minmax(0, 1fr)');
  assert.equal(ruleDecls(list, '.tool-mark').get('grid-row'), 'auto');
  assert.equal(ruleDecls(list, '.tool-name, .tool-summary').get('grid-column'), '1');
});

test('Given landing の道具の札 / When 40rem 以上の幅の段で札の幅が 18.5rem に満たない（区画が半分の幅の 640〜722px）/ Then 同じく絵を上に回す（横長のままだと一行説明が折れる・#270）', () => {
  // 絵が 3.6rem に戻る 40rem 以上では、一行説明と名前が 1 行に収まる最小の札の幅は 18.5rem。16rem のままだと 16〜18.3rem の札が横長で字が折れる
  const wide = mediaBlocks(LANDING, '@media (width >= 40rem)');
  const list = rules(mediaBlocks(wide, '@container (width < 18.5rem)'));
  assert.equal(ruleDecls(list, '.tool-card').get('grid-template-columns'), 'minmax(0, 1fr)');
  assert.equal(ruleDecls(list, '.tool-mark').get('grid-row'), 'auto');
  assert.equal(ruleDecls(list, '.tool-name, .tool-summary').get('grid-column'), '1');
  assert.doesNotMatch(LANDING, /@container \(width < 16rem\)/);
});

test('Given landing の道具の札の並び / When 札の列の規則を読む / Then 区画の中の札は 1 列で、札の列を増やす規則（@container table-zone の 2 列・3 列）は置かない（#684・#739）', () => {
  // 区画は 40rem 以上で 2 つの段に流れる（table.css）ので、区画の中身が 2 列の最小（18.5rem × 2 + 間 = 37.75rem）に届く幅が無い。使われない規則は残さない
  assert.equal(ruleDecls(rules(outsideMedia(LANDING)), '.hand').get('grid-template-columns'), 'minmax(0, 1fr)');
  // 区画の幅で決める規則（`@container table-zone (width < 15rem)`）は、細い区画で小道具（`.hub-prop`）を積むための 1 つが #766 で入った。札の列は決めない:
  // その中に `.hand`・`.tool-card` の規則は置かない（かつては `@container table-zone` そのものを禁じていた。禁じる対象を、札の列を増やす規則に絞った）
  for (const [head] of LANDING.matchAll(/@container table-zone \([^)]*\)/g)) {
    assert.doesNotMatch(mediaBlocks(LANDING, head), /\.hand\b|\.tool-card\b|grid-template-columns:\s*repeat/, `${head} は札の列を決めない`);
  }
  assert.doesNotMatch(LANDING, /@container table-zone[^{]*\{[^}]*\.hand\b/);
  assert.doesNotMatch(LANDING, /--hand-start/);
  // 札の列の数は幅の段（@media）でも決めない
  for (const head of ['@media (width >= 40rem)']) {
    assert.doesNotMatch(mediaBlocks(LANDING, head), /\.hand\b/, `${head} は札の列を決めない`);
  }
});

test('Given landing の区画 / When 規則を読む / Then .table-zone は container: table-zone / inline-size を名乗り、区画の並びは 1 列が既定・40rem 以上で 2 つの段・64rem 以上で 2 × 2 の格子（#739）', () => {
  const zone = ruleDecls(rules(outsideMedia(TABLE)), '.table-zone');
  assert.equal(zone.get('container'), 'table-zone / inline-size');
  assert.equal(zone.get('flex-direction'), 'column');
  assert.equal(zone.get('gap'), 'var(--space-3)');
  const zones = ruleDecls(rules(outsideMedia(TABLE)), '.table-zones');
  assert.equal(zones.get('flex-direction'), 'column');
  assert.equal(zones.has('grid-template-columns'), false);
  assert.equal(zones.has('columns'), false);
  // 40rem 以上: 2 つの段に流し、区画は段をまたがない。段の高さは釣り合う（格子だと段の高い方に行が揃い、640px で 850px を越える）
  const mid = rules(mediaBlocks(TABLE, '@media (width >= 40rem)'));
  assert.equal(ruleDecls(mid, '.table-zones').get('display'), 'block');
  // 段の最小の幅は rem で持つ（文字を大きくすると rem が伸び、段が足りなければ 1 つの段になる）。`columns: 2` だけだと文字 200% の 640px で段が 8rem になる
  assert.equal(ruleDecls(mid, '.table-zones').get('columns'), '2 15rem');
  assert.equal(ruleDecls(mid, '.table-zones').get('column-gap'), 'var(--space-5)');
  assert.equal(ruleDecls(mid, '.table-zone').get('break-inside'), 'avoid');
  // 64rem 以上も 2 つの段のまま（#766。かつての 2 × 2 の格子は、札の少ない区画の下に約 170px の空きができたのでやめた）。
  // 格子（display: grid・grid-template-columns）には戻さない。段の最小の幅だけを rem で広げ（`2 24rem`。足りなければ自動で 1 つの段）、区画を細い線と内側の破線の縫い目で囲む
  const wide = rules(mediaBlocks(TABLE, '@media (width >= 64rem)'));
  assert.equal(ruleDecls(wide, '.table-zones').get('columns'), '2 24rem');
  assert.equal(ruleDecls(wide, '.table-zones').has('display'), false, '64rem 以上でも段（display: block）のまま');
  assert.equal(ruleDecls(wide, '.table-zones').has('grid-template-columns'), false, '2 × 2 の格子に戻さない');
  assert.equal(ruleDecls(wide, '.table-zone').has('margin-block-end'), false, '区画の下の間は 40rem 以上の規則のまま（2 × 2 の 0 に戻さない）');
  assert.equal(ruleDecls(wide, '.table-zone').get('border'), '1px solid var(--line)');
  assert.equal(ruleDecls(wide, '.table-zone').get('outline'), '1px dashed var(--gold-veil)');
  assert.equal(ruleDecls(mid, '.table-zone').get('margin-block-end'), 'var(--space-5)');
});

test('Given landing の CSS / When 扇の規則を探す / Then 扇の箱・段の端の印・実物大の札の傾きは無い（区画に分けたのでやめた・#739）', () => {
  assert.doesNotMatch(LANDING, /@container hub-tools/);
  assert.doesNotMatch(LANDING, /data-row-edge/);
  // 配る演出（@keyframes deal）の rotate(6deg) は残る。扇の傾き（±4deg）だけが無い
  assert.doesNotMatch(LANDING, /rotate\(-?4deg\)/);
  assert.doesNotMatch(LANDING, /--hand-start-4/);
  // 並びの最初と最後（段をまたいで離れた 2 枚）を傾ける決め打ちも置かない
  assert.doesNotMatch(LANDING, /\.hand li:(first|last|nth)-child/);
});

test('Given landing の札の下 / When 規則を読む / Then 参加者（左）と、招待の下に合言葉を積んだ側の列（右）の 2 列で、40rem 以上は 2 列・64rem 以上は列の最小の幅を rem で持つ。高さは中身なり（#766。かつては合言葉が全幅の行・#673）', () => {
  const base = ruleDecls(rules(outsideMedia(LANDING)), '.hub-room');
  assert.equal(base.get('grid-template-columns'), 'minmax(0, 1fr)');
  // 高さは中身なり（面を引き伸ばして中を空けない）。かつては既定の stretch で 2 枚の下端を揃えていたが、合言葉が招待の下に積まれて、右の列のほうが高くなる
  assert.equal(base.get('align-items'), 'start');
  const side = ruleDecls(rules(outsideMedia(LANDING)), '.hub-room-side');
  assert.equal(side.get('display'), 'grid');
  assert.equal(side.get('gap'), 'var(--space-4)');
  const wide = rules(mediaBlocks(LANDING, '@media (width >= 40rem)'));
  assert.equal(ruleDecls(wide, '.hub-room').get('grid-template-columns'), 'repeat(2, minmax(0, 1fr))');
  // 合言葉は全幅の行に置かない（招待の下の側の列に積む）
  assert.equal(wide.some((r) => /\.hub-passphrase\b/.test(r.selector ?? '')), false);
  assert.doesNotMatch(LANDING, /\.hub-passphrase\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  // 64rem 以上は、列の最小の幅を rem で持つ（文字を大きくして足りなければ自動で 1 列。2 列のままだと招待の URL が切れる）
  const wider = rules(mediaBlocks(LANDING, '@media (width >= 64rem)'));
  assert.equal(ruleDecls(wider, '.hub-room').get('grid-template-columns'), 'repeat(auto-fit, minmax(min(100%, 24rem), 1fr))');
});

test('Given checkin の席の並び / When 規則を読む / Then poker と同じ列（6.5rem の下限で数える）を、人数までに絞った幅で中央に置く（#9・#28）', () => {
  const d = ruleDecls(rules(outsideMedia(CHECKIN)), '.seat-list');
  assert.equal(d.get('display'), 'grid');
  assert.equal(d.get('grid-template-columns'), SEAT_COLUMNS);
  assert.equal(d.get('max-width'), 'calc(var(--seat-count, 1000) * (6.5rem + var(--space-4)))');
  assert.equal(d.get('margin-inline'), 'auto');
  assert.equal(d.get('width'), '100%');
  assert.equal(d.get('align-items'), 'start');
  assert.match(read('apps/checkin-web/src/components/SeatRow.tsx'), /'--seat-count': seats\.length/);
  assertNoFixedWidth(ruleDecls(rules(outsideMedia(CHECKIN)), '.seat'), '.seat');
});

test('Given checkin の人数の行 / When 規則を読む / Then 席の並びと同じく中央に置く（人数が少なくても中心が揃う・#28）', () => {
  const d = ruleDecls(rules(outsideMedia(CHECKIN)), '.seat-count');
  assert.equal(d.get('justify-content'), 'center');
  assert.equal(d.get('text-align'), 'center');
});

test('Given checkin の手札 / When 規則を読む / Then 行の幅を等分する grid で、親の幅いっぱいに取り、同じ行のボタンは高さを揃える（#27）', () => {
  const list = rules(outsideMedia(CHECKIN));
  const hand = ruleDecls(list, '.hand');
  assert.equal(hand.get('display'), 'grid');
  assert.equal(hand.get('grid-template-columns'), 'repeat(auto-fill, minmax(var(--hand-card-min), 1fr))');
  assert.equal(hand.get('align-self'), 'stretch');
  assert.equal(hand.get('align-items'), 'stretch');
  assert.equal(hand.get('--hand-card-min'), 'max(7rem, calc(var(--font-size-sm) * 8 + 0.25rem))');
});

test('Given checkin のやり方の説明 / When 規則を読む / Then 行の長さを揃え、文節の折り方は足さない（320・640 で最後の行が 2 字になった・#30）', () => {
  const d = ruleDecls(rules(outsideMedia(CHECKIN)), '.method-prompt');
  assert.equal(d.get('text-wrap'), 'balance');
  assert.equal(d.has('word-break'), false);
});

test('Given checkin の席の名前 / When 規則を読む / Then 2 行で省略し、押して全文に開ける・title は付けない（poker と同じ作り・#4）', () => {
  const list = rules(outsideMedia(CHECKIN));
  const d = ruleDecls(list, '.seat-name');
  assert.equal(d.get('-webkit-line-clamp'), '2');
  assert.equal(d.get('overflow'), 'hidden');
  const open = ruleDecls(list, '.seat-name[data-expanded]');
  assert.equal(open.get('overflow'), 'visible');
  assert.equal(open.get('line-clamp'), 'none');
  const tsx = read('apps/checkin-web/src/components/SeatRow.tsx');
  assert.match(tsx, /<ClampedName className="seat-name" label=\{seat\.name\} \/>/);
  assert.doesNotMatch(tsx, /title=/);
});

test('Given 要素層の札（.card） / When 手をかざす規則を読む / Then 持ち上げは札を包む動かない外箱（.card-slot）の :hover で決め、札そのものの :hover に transform を置かない（下端のすぐ内側で揺れ続けない・#766 の 13 回目）', () => {
  const card = read('packages/ui/src/elements/card.css');
  // 札そのものの `:hover` に持ち上げを置かない（持ち上げた札がポインタの下から外れて戻り、また乗って持ち上がる、を繰り返す）
  assert.doesNotMatch(card, /\.card:hover/);
  const slot = ruleDecls(rules(outsideMedia(card)), '.card-slot');
  assert.equal(slot.get('display'), 'grid', '外箱は札と同じ大きさ（行の余白を足さない）');
  const lift = ruleDecls(rules(outsideMedia(card)), '.card-slot:hover > .card:not(:disabled)');
  assert.equal(lift.get('transform'), 'translateY(-8px) rotate(-1.5deg)');
  assert.equal(lift.get('box-shadow'), 'var(--shadow-lift-near), var(--shadow-lift-far)');
  // 押せない札（:disabled）は持ち上げない（かつての `:hover:not(:disabled)` と同じ）
  assert.match(card, /\.card-slot:hover > \.card:not\(:disabled\)/);
});
