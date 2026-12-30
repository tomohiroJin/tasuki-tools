# 玄関を卓にする（場面の区画・札・小道具に分けて並べ、卓の部品を足す）設計と実装計画

> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書き、置き換えた古い節の末尾に改定の印を足す（`docs/guides/design-doc-revision.md`）。

> **改定（レビュー 1 回目・§13〜§14）**: 札の列を増やす並び（2 列・3 列）・`hand-rows.ts`・区画の並びが 64rem で 2 列になる決めは、§14 で置き換えた（本文の §1 の表・§2.5 の旧の表・§9〜§12 の該当の行は計画の時点の記録）。

- **日付**: 2026-12-07
- **関連**: [#739](https://github.com/tomohiroJin/tasuki-tools/issues/739) /
  [`docs/adr/0025`](../../adr/0025-responsive-layout.md)（幅の段・器） /
  [`docs/adr/0035`](../../adr/0035-spacing-owner-and-stack-components.md)（間の持ち主） /
  [`docs/adr/0022`](../../adr/0022-ui-components-layer.md)（部品層） /
  [`docs/adr/0018`](../../adr/0018-single-entry-and-url-scheme.md)（玄関・札に載せない道具） /
  [参加者とルームの設計正本 §5.7・§11](./2026-09-06-shared-identity-and-rooms-design.md)（札の並び #684・札の下 #673） /
  [`docs/guides/plan-writing.md`](../../guides/plan-writing.md)
- **この文書の位置づけ**: 設計の経緯・決めたこと・実装計画の正本。「まとめ役の決め」は並列の作業のまとめ役が利用者の委任（「判断はまとめ役に任せる」）を受けて決めたもの、
  「設計役の判断」は設計役（Claude）が置いたもの。後者で、まとめ役に確かめたい点は §12 に挙げる
- **作業ツリーと枝**: `/home/vscode/wt/739`・`feature/739-landing-table`（main `55ce9ca9` から）。変異 ID の帯は 4320〜4379

## 1. 何をするか・なぜ

玄関（`apps/landing`）の道具を選ぶ画面を、**卓の上の区画に札と小道具を置く**形に作り替え、背景に卓の部品（レール・象嵌・縫い目・起伏）を足す。
目的は ISSUE の 2 つ（増える道具を受け止める並べ方・のっぺりした背景を卓の物らしくする）。

いまの実態は、コードを読んで確かめた（2026-12-07・main `55ce9ca9`）。

| 項目 | 実測 |
|---|---|
| 札 | `apps/landing/src/tools.ts` の `TOOLS` が 7 件（timer・poker・roulette・topic・agenda・checkin・track） |
| 小道具 | `OFF_HAND_TOOLS` が 1 件（dice）。札の一覧（`ul.hand`）の直後に `a.hub-prop` で置く |
| 並び | `hand-rows.ts` の `handPlacements(TOOLS.length)` を 1 つの `ul.hand[aria-label="ツール"]` に渡す。幅の段 40rem で 2 列・64rem で 3 列、札の列の箱が 64.5rem 以上で縦長の扇（4 列・段の両端を ±4° 傾ける） |
| 背景 | `packages/ui/src/elements/reset.css` の `body`（`--felt-900` の地＋`radial-gradient` 2 枚・`background-attachment: fixed`）と `body::after`（`feTurbulence` の `baseFrequency='0.85'` のマスク＋`--felt-grain`）。`body::before` は空いている |
| 玄関の CSS | `apps/landing/src/index.css` の 1 ファイル（`node scripts/audit-ui-components.mjs` の出力「apps/landing の CSS 1 件」） |
| 単体 | `pnpm -C apps/landing test` は 38 ファイル・519 件が緑（5.9 秒）。`pnpm -C packages/ui test` は 105 件が緑（0.9 秒） |

## 2. 決めたこと

### 2.1 まとめ役の決め（写し）

1. 試作を見せて選ぶ段は省き、**A（区画＋レールの「卓」案）**で実装する。終わりに撮った画面を利用者に見せる
2. 区画は会の場面: **始める / 決める / 進める / 記録する**。1 つの道具は 1 つの区画にだけ置く（Check-in Cards は「始める」）。区画は `tools.ts` の項目で指定する
3. 札の情報: **在席の人数だけ足す**（名簿の `tools` から）。性質の印と裏の説明は今回入れない
4. 背景は CSS と SVG で描く。重いフィルタ（`feDiffuseLighting`）は静的な SVG のデータ URL として 1 回描く形に留めるか、使わない。`position: fixed`・`background-attachment: fixed` は使わない
5. 文字の乗る面の明るさは変えない。飾りは文字の無い場所（縁・区画線・四隅）に置く。コントラスト検査（`e2e/support/contrast.ts`）が読める形にする
6. **玄関だけ**変える。`packages/ui` の共有の背景（`reset.css` の `body`）は変えない。卓の部品は landing の CSS に置く
7. 設計文書に残す。ADR は、区画の決めが `docs/adr/0025` などの決定を変えるときだけ追記を Proposed で書く
8. フッターと説明のページへのリンクは #738 が置く。ルームを作る前の画面の下端にフッターの入る場所を空けておく
- 小道具（ダイス）の置き場。主役の札（大）の置き場は作らない（まとめ役の決め・2026-12-07: 主役の札の置き場は作らない。いま使う道具が無く、原則 X に当たるため。変異 4323・4329 は欠番）
- 動きを減らす設定で演出を省く。320px では区画を縦に積み、札は 2 列以下

### 2.2 区画と道具の割り当て（設計役の判断。決め 2 の細目）

区画の並びは下の表の上から。区画の中の並びは `TOOLS`（札）・`OFF_HAND_TOOLS`（小道具）の並びのまま（並びの正本を 2 つにしない）。

| 区画（ID・見出し） | 札（区画の中の順） | 小道具 |
|---|---|---|
| `start`・始める | Facilitator Roulette（roulette）・Check-in Cards（checkin） | — |
| `decide`・決める | Planning Poker（poker） | Dice（dice） |
| `run`・進める | TDD Mob Pro Timer（timer）・Topic Board（topic）・Agenda Timer（agenda） | — |
| `record`・記録する | Uchiwake（track） | — |

- 8 件（札 7・小道具 1）を全部置いた。ダイスは「決める」（順番・当番を出目で決める使い方が主で、札が 1 枚の区画を埋める）
- 区画に道具が 1 つも無いときは、その区画を描かない（見出しだけの空の区画を出さない）
- **画面の上での並びは区画の順になる**（roulette → checkin → poker → dice → timer → topic → agenda → track）。`TOOLS` の順（timer → … → track。#447 段 1 の「使う流れの順」）はデータの順として残し、
  「記録を見る」（`HistoryLink`）の道の順・`TOOL_DESTINATIONS` との突き合わせ（`tests/tools.test.ts`）は変えない。画面の札の順を見る単体（`tests/App.test.tsx` の「札のリンクが同じ順で並ぶ」）は区画の順へ書き換える（§6）

### 2.3 区画の見出しの文言

`始める`・`決める`・`進める`・`記録する` の 4 つ。設計の段で書体の常用の層（base）に当てて、4 つとも外れる字が無いことを確かめた
（`@tasuki/test-css/font-base` の `outsideBase`。`振り返る` は「返」が、`卓` は字そのものが base に無い。だから見出しは「記録する」にし、画面の文言に「卓」を使わない）。
**実装役は単体のテスト（Task 1）で同じ判定を流して固定する。** 在席の文言 `N 人がいます` も同じく外れる字が無いことを確かめた（Task 3 で固定）。

### 2.4 `tools.ts` の項目の形

```ts
// apps/landing/src/table/zones.ts（新しいファイル）
export const ZONES = [
  { id: 'start', title: '始める' },
  { id: 'decide', title: '決める' },
  { id: 'run', title: '進める' },
  { id: 'record', title: '記録する' },
] as const;
export type ZoneId = (typeof ZONES)[number]['id'];

// apps/landing/src/tools.ts（足すのは型の 2 項目と、各項目の 1 行）
interface ToolSpec {
  // …いまの項目…
  /** 置く区画（#739）。1 つの道具は 1 つの区画にだけ置く。 */
  readonly zone: ZoneId;
}
```

- `zone` は**必須**にする。`TOOLS` に足して区画を書き忘れると、`satisfies` で型検査が落ちる（ISSUE の「`tools.ts` に 1 件足して区画を指定するだけ」）
- 各項目の `zone` の行は **`href` の次（`mark` の前）**に置く。既存の変異パッチの文脈（3 行）を壊す数がこの位置で最も少ない（§10.1）
- `OFF_HAND_TOOLS` の型にも `zone` を足す。**ダイスの項目は 1 行のまま**にする（`e2e/specs/landing-design.spec.ts` は `tools.ts` の `^ {4}id: "` の行を数えて札の枚数を出す。複数行に割ると 8 と数えて赤くなる）

### 2.5 札の大きさの段（設計役の判断）

| 段 | 形 | いつ使うか |
|---|---|---|
| 横長（既定） | いまの横長の札（絵が左・名前と一行説明が右） | 札の幅が 16rem 以上 |
| 絵が上 | いまの `@container (width < 16rem)` の形（絵を上に回し、文字の列に全幅を渡す） | 札の幅が 16rem 未満（文字を大きくした 320px など） |

**縦長の実物大の扇（4 列・±4° の傾き）はやめる。** 区画に分けると 1 つの区画の幅は器（72rem）の半分以下になり、実物大（15rem）の札が 4 枚並ぶ幅が無い（§4 の計算で 1280px でも区画の中身は 27.9rem）。
扇を残すと、区画を縦に積むしかなく、高さが 4 区画 ×（札 336px＋見出し）で 1600px を超える。§11.1（#684）の扇の決めを置き換える（§6）。

**改定（#739 のレビュー 1 回目・§13）: 区画の中の札は 1 列。札の列を増やす並び（2 列・3 列）は置かない。**
当初は区画の中身の幅（コンテナクエリ・名前 `table-zone`）で 2 列（32.75rem 以上）・3 列（49.5rem 以上）にする設計だったが、実画面の測定で次の 2 点が分かり、取り下げた。

- 一行説明を 1 行に収める札の幅は 18.5rem 以上なので、2 列の境目は区画の中身 37.75rem（18.5rem × 2 + `--space-3`）、3 列は 57rem になる
- 卓の左右の内側の余白（40rem 以上で `--space-4`・64rem 以上で `--space-5`）を付け、640〜682px の 1 列が 1000px になる（旧の上限 800 を越える）のを避けるため、区画の並びを 40rem 以上で 2 つの段に流す（§13）と、
  区画の中身は 40rem 未満で 36.7rem 以下・40rem 以上で 28.4rem 以下になり、37.75rem に届く幅が無い

使われない規則は残さない（`hand-rows.ts`・`--hand-start-N`・`@container table-zone` の 2 列・3 列の規則を消した）。区画の中の絵を上に回す規則は残る（640px の区画の中身が 15.9rem）。境目はレビュー 2 回目の直し（§15 の G1）で、16rem から「40rem 未満で 18rem・40rem 以上で 18.5rem」に変えた。

### 2.6 在席の人数

- 数え方: 名簿（`RosterRoom`）の参加者のうち、`tools` にその道具の ID を持つ人の数。`tools` はサーバーが接続から作る（`apps/tasuki-sync/src/application/roster-dto.ts` の `toolsOf(p.connections)`）ので、切断中の人は数に入らない
- 出し方: 1 人以上のときだけ、札（と小道具）の中に 1 行 `N 人がいます` を足す。0 人のときは何も描かない（札の見える字が今と同じになる）
- 札のリンクの中に置く（読み上げの名前に入る。`aria-live` にはしない。人が動くたびに読み上げない）
- 字の色: 札の中は `--coal-soft`（象牙の札の上）、小道具の中は `--ivory-dim`。字の大きさは `--font-size-xs`
- 純粋な関数に置く（`src/table/presence.ts`。`presenceCounts(roster)`・`presenceLabel(count)`）。web の純粋判断の層（`docs/guides/architecture.md`）

### 2.7 小道具の置き場

- **小道具**は、その区画の札の一覧（`ul.hand`）の**直後**、区画の中に置く（札の一覧の外。`docs/adr/0018` の #725 の追記「札の一覧に載せない」はそのまま）。区画の右端に寄せる
- **主役の札の置き場は作らない**（`featured`・`ul.table-feature` は入れない）（まとめ役の決め・2026-12-07: 主役の札の置き場は作らない。いま使う道具が無く、原則 X に当たるため。変異 4323・4329 は欠番）
  いまは使う道具が無いので、置き場の仕組みは、合成の並び（テストの中で作る）でだけ描いて確かめる

> 改定: 小道具の見た目は末尾の「補遺: 小道具を押せる板に見せる」（2026-12-30・#920）

### 2.8 卓の部品の描き方

#### 層の重ね方（下から）

| 層 | 置き場 | 中身 | 文字の下に来るか・検査の読み方 |
|---|---|---|---|
| 0 地と照明 | `body`（`packages/ui`・変えない） | `--felt-900`＋`radial-gradient` 2 枚 | 来る。いまのまま |
| 1 織り目 | `body::after`（`packages/ui`・変えない） | `--felt-grain` × `feTurbulence` のマスク | 来る。いまのまま |
| 2 **起伏**（新） | `body::before`（玄関の CSS） | `background-color` は暗い色のトークン、`mask-image` は `feTurbulence`→`feDiffuseLighting`→`luminanceToAlpha`→α の反転の静的な SVG のデータ URL | 来る。持ち主の `body` が `isolation: isolate`・`position: absolute`・`z-index: -1`・`background-image: none`＋マスクなので、検査は「全面に乗る場合と乗らない場合の幅」で読む（`contrast.ts` の `paintOver` の `masked`） |
| 3 **レール・象嵌** | `.felt-table`（道具を選ぶ区画 `.hub-tools` に足すクラス）の `border`・`box-shadow` | レール＝`border`（`--coal`）、象嵌＝内側の `inset 0 0 0 1px var(--gold-deep)`、外の縁＝`0 0 0 1px var(--line)`、落ち影＝`--shadow-panel` | 来ない。`border` と `box-shadow` は地として読まれないが、文字の無いレールと縁にしか描かない |
| 4 **縫い目** | `.table-zone` の `border`・`outline` | 64rem 以上は区画を囲む細い線（`--line`）と、内側に破線の縫い目（`outline: 1px dashed var(--gold-veil)`・`outline-offset` は負の `--space-1`）。64rem 未満は区画の上辺の破線（`border-block-start`）だけ | 来ない（線だけ。区画に地を塗らない） |
| 5 札・小道具 | いまのまま | — | 札の地は札が持つ |

- **起伏は暗くする向きにしか描かない**（影の側だけをマスクで残す）。光の照り返し（明るくする層）は足さない。暗い羅紗に象牙の字を置く配色では、地が暗くなるほど比は上がる。
  ただし起伏は文字の下にも乗る（ページ全体）。決め 5 を「地を明るくしない（AA を守る）」と読んだ判断で、字義どおりに「文字の面の明るさを一切変えない」と読むなら、起伏は外す（§12 の 2）
- 起伏の強さの出発点: 色 `--felt-sink`（黒 22%）・擬似要素の `opacity` 0.6・`feTurbulence` の `baseFrequency` 0.018 前後・`numOctaves` 3・`stitchTiles='stitch'`・タイル 240px・`feDistantLight` の `azimuth` 270（上から）・`elevation` 55。
  値はまとめ役の撮影で詰める（データ URL の中の数値は監査の生の色の対象外だが、色は SVG の中に書かず CSS のトークンで当てる）
- `feDiffuseLighting` はマスクの画像の中で 1 タイル分だけ描かれ、繰り返しは画像として敷かれる（決め 4 の「静的な SVG のデータ URL として 1 回描く形」）。描画の重さはまとめ役が実画面で測る（§9.3）
- **レール**は `.felt-table` の `border` で描く（外へはみ出す `box-shadow` の広がりでは描かない。器の外の余白が 320px で 16px しか無い）。角は `calc(var(--radius-lg) * 3)`
- 区画（`.table-zone`）にも卓（`.felt-table`）にも**地を塗らない**（`background` を持たせない）。地を塗ると、検査がその地で止まり、下の羅紗を測らなくなる（暗い地なら楽観側に出る）
- 四隅の飾り（鋲など）は**足さない**。地として読まれる擬似要素に置くと、検査は幾何を見ないので、飾りの色の上に字があるものとして測り赤くなる。兄弟の要素に置くと検査から見えない（`contrast.ts` の「残っている穴」）

#### トークン

新しい色のトークンは足さない（ISSUE の調べ「新しい色を足すのでなく卓の部品を足す」・決め 6 で `packages/ui` を変えない）。玄関の CSS の中で、既存のトークンを指す名前だけを置く（例 `--table-rail: var(--coal)`）。生の色・トークンと同じ値の直書きはしない（`scripts/audit-ui-components.mjs`）。

#### 幅ごとの振る舞い

| 幅 | 卓（`.felt-table`） | 区画（`.table-zones`） |
|---|---|---|
| 40rem 未満 | レールは上下だけ（`border-block` に `--space-1`）。**左右のレールと内側の左右の余白を持たない**（札の左右を下の欄に揃える `e2e/specs/card-rows.spec.ts` の #21 を守る）。角は丸めない | 縦に積む。区画の上辺に縫い目の破線 |
| 40rem 以上 | 四辺のレール（`--space-3`）・内側の余白 `--space-4` | 縦に積む。区画の上辺に縫い目の破線 |
| 64rem 以上 | 内側の余白 `--space-5` | 2 × 2 の格子（間 `--space-5`）。区画を細い線と縫い目で囲む。同じ段の区画は高さが揃う |

#### 印刷・強制カラー・コントラストを上げる設定・動き

- `@media print`: 起伏（`body::before`）を `display: none`。レールの `box-shadow` を外す
- `@media (forced-colors: active)`: 起伏を `display: none`（`box-shadow` はブラウザが外す。線はシステムの色になる）
- `@media (prefers-contrast: more)`: 起伏を `display: none`
- 動き: 札を配る演出は今のまま（動きを減らす設定では `packages/ui` の `reset.css` が時間を 0.01ms にして止める）。**札に手をかざして持ち上げる動きは、動きを減らす設定では消す**:
  `@media (prefers-reduced-motion: reduce)` で `.hand li .tool-card:hover`（と `:focus-visible`）の `transform` を `none` にする。
  玄関の持ち上げを `no-preference` の中へ移すだけでは足りない（要素層 `card.css` の `.card:hover:not(:disabled)` の `translateY(-8px) rotate(-1.5deg)` が残る）。小道具はもう `no-preference` の中にある。扇の傾きは無くなる

### 2.9 変えないこと・やらないこと

- 札の中身（絵・名前・一行説明・左上の一語）は変えない（§5.7）。足すのは在席の 1 行だけ
- ルームを作る前の画面（`CreateRoom.tsx`）の DOM は変えない。変わるのは背景の起伏だけ（`body::before` が玄関の全画面に乗る）。伏せた札の山などの飾りは今回入れない
- `packages/ui`（`reset.css`・トークン）・各道具の画面は変えない
- 性質の印・裏の説明・主役の札（置き場も）・新しい道具は入れない
- `hand-rows.ts` は変えない

## 3. 振る舞い（EARS）

- **E1** 選択画面を開いたとき、システムは道具を区画（始める・決める・進める・記録する）ごとに、見出しつきで、この順に並べること
- **E2** 道具が `tools.ts` に区画つきで足されたとき、システムはその道具を指定の区画にだけ置き、区画の中の段の割り方（段の差は 1 枚以内・多い段が先・短い段は中央）を区画ごとに守ること
- **E3** `tools.ts` の道具に区画が無いとき、システムは型検査で落ちること
- **E4** ある区画に道具が 1 つも無いとき、システムはその区画を描かないこと
- **E5** 選択画面で、システムは札と小道具ごとに、その道具にいま居る参加者の数を「N 人がいます」で示し、0 人のときは何も示さないこと
- **E6** 小道具は、その区画の札の一覧の外・直後に置くこと
- **E8** 幅が 40rem 未満のとき、システムは区画を縦に積み、札を 2 列以下にし、札の左右を下の欄（参加者・招待）の左右に揃えること
- **E9** 幅が 64rem 以上のとき、システムは区画を 2 × 2 に並べること
- **E10** 区画の中身の幅が 32.75rem 以上のとき札を 2 列、49.5rem 以上のとき 3 列にし、どの幅でも札の幅が 16rem を割るときは絵を上に回すこと
- **E11** 背景と飾りを足したあとも、システムは全ての文字が既存のコントラスト検査（AA）を満たし、どの幅でも横にはみ出さないこと
- **E12** 動きを減らす設定のとき、システムは札を持ち上げる動きを省くこと
- **E13** 印刷・強制カラー・コントラストを上げる設定のとき、システムは起伏の層を描かないこと
- **E14** 起伏とレールは、`position: fixed` と `background-attachment: fixed` を使わずに描くこと

## 4. 幅ごとの並び

数値は CSS からの計算（器 `.ui-page` の左右の余白は `clamp(1rem, 4vw, 3rem)`・器は 72rem で頭打ち）。実画面での確かめは §9.3。

```
幅 320（器の中 288px・区画の中身 288px = 18rem → 1 列・横長）
┌──────────────────────┐
│ Tasuki   ルーム abc  │
├══════════════════════┤ ← レール（上だけ・4px）
│ 道具を選ぶ           │
│ - - - - - - - - - - -│ ← 縫い目
│ 始める               │
│ [◎ Facilitator ...]  │
│ [▦ Check-in Cards ]  │
│ - - - - - - - - - - -│
│ 決める               │
│ [♠ Planning Poker ]  │
│            [⚄ Dice]  │ ← 小道具は区画の右端
│ - - - - - - - - - - -│
│ 進める               │
│ [○ TDD Mob Pro ...]  │
│ [⚑ Topic Board    ]  │
│ [◷ Agenda Timer   ]  │
│ - - - - - - - - - - -│
│ 記録する             │
│ [▥ Uchiwake       ]  │
│ 場のお題 …           │
├══════════════════════┤ ← レール（下だけ）
│ 参加者 / 招待 / 合言葉│（1 列。いまのまま）
└──────────────────────┘

幅 640（器の中 588.8px・レール 12px×2・余白 16px×2 → 区画の中身 532.8px = 33.3rem → 2 列・横長）
╔════════════════════════════════════╗
║ 道具を選ぶ                         ║
║ - - - - - - - - - - - - - - - - - -║
║ 始める                             ║
║ [Roulette      ] [Check-in Cards ] ║
║ - - - - - - - - - - - - - - - - - -║
║ 決める                             ║
║         [Planning Poker ]          ║ ← 1 枚の段は中央
║                           [⚄ Dice] ║
║ - - - - - - - - - - - - - - - - - -║
║ 進める                             ║
║ [TDD Mob Pro   ] [Topic Board    ] ║
║         [Agenda Timer   ]          ║ ← 2 + 1（2 列では避けられない・§11.1 と同じ）
║ - - - - - - - - - - - - - - - - - -║
║ 記録する                           ║
║         [Uchiwake       ]          ║
╚════════════════════════════════════╝
 参加者 | 招待（2 列）／ 合言葉（全幅）

※ 約 922〜1023px は区画の中身が 49.5rem 以上になり、進める が 3 列 1 段になる。約 570〜639px（40rem 未満）は左右のレールが無いぶん中身が 32.75rem を超え、2 列になる

幅 1024（器の中 942px・レール 12px×2・余白 24px×2 → 870px・2 × 2 の区画 423px・区画の中身 389px = 24.3rem → 1 列・横長）
╔══════════════════════════════════════════════════╗
║ 道具を選ぶ                                       ║
║ ┌┄ 始める ┄┄┄┄┄┄┄┄┄┄┄┐  ┌┄ 決める ┄┄┄┄┄┄┄┄┄┄┄┐ ║
║ ┊ [Roulette         ] ┊  ┊ [Planning Poker   ] ┊ ║
║ ┊ [Check-in Cards   ] ┊  ┊           [⚄ Dice] ┊ ║
║ └┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┘  └┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┘ ║
║ ┌┄ 進める ┄┄┄┄┄┄┄┄┄┄┄┐  ┌┄ 記録する ┄┄┄┄┄┄┄┄┄┐ ║
║ ┊ [TDD Mob Pro Timer] ┊  ┊ [Uchiwake         ] ┊ ║
║ ┊ [Topic Board      ] ┊  ┊                    ┊ ║
║ ┊ [Agenda Timer     ] ┊  ┊                    ┊ ║ ← 同じ段の区画は高さが揃う
║ └┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┘  └┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┘ ║
║ 場のお題 …                                       ║
╚══════════════════════════════════════════════════╝

幅 1280（器 72rem の頭打ち・中 1056px → 984px・区画 480px・中身 446px = 27.9rem → 1 列・横長）
  並びは 1024 と同じ。札の幅だけ広い

幅 1440（器は 1280 と同じ 72rem。並びも札の幅も 1280 と同じ。1920 も同じ）
```

## 5. 作り

### 5.1 選択画面の DOM（道具を選ぶ区画の中だけ）

```html
<section class="hub-tools felt-table" aria-labelledby="hub-tools-heading">
  <h2 class="hub-section-title" id="hub-tools-heading">道具を選ぶ</h2>
  <ul class="table-zones" aria-label="ツール">
    <li class="table-zone" data-zone="start">
      <h3 class="table-zone-title" id="…">始める</h3>
      <ul class="hand" aria-labelledby="…">
        <li style="--hand-index:0; --hand-start-2:1; --hand-start-3:2">
          <a class="card tool-card" href="/roulette/?room=…" data-label="進行">
            <svg class="tool-mark" …/>
            <span class="tool-name">Facilitator Roulette</span>
            <span class="tool-summary">その場で進行役を決める</span>
            <!-- 1 人以上のときだけ -->
            <span class="tool-presence">2 人がいます</span>
          </a>
        </li>
        …
      </ul>
      <!-- この区画の小道具（あれば）。札の一覧の外・直後 -->
      <a class="hub-prop" href="/dice/?room=…">…</a>
    </li>
    …
  </ul>
  <p class="hub-topic">…</p>
</section>
```

- **外側の一覧の名前「ツール」を残す。** E2E は 14 ファイル・33 か所で `getByRole('list', { name: 'ツール' })` を「選択画面に着いた」の目印と札のリンクの探し先に使っている（`grep -rn "name: 'ツール'" e2e` で数えた）。
  外側を区画の一覧（名前「ツール」）にし、区画の中の札の一覧を見出しの名前で呼ぶと、目印もリンクの探し方もそのまま通る。区画の中の一覧の名前（始める など）は「ツール」を含まないので、Playwright の部分一致でも当たらない
- 変わるのは、外側の一覧の項目の数（区画 4 ＋ 札 7）と、小道具が外側の一覧の中に入ること。これに依る検査は §6・§9.1 で直す
- `--hand-index`（配る演出の遅れ）は区画をまたいで通しで数える（上の区画から順に配られる）

### 5.2 ファイル

| ファイル | 新規・変更 | 中身 |
|---|---|---|
| `apps/landing/src/table/zones.ts` | 新規 | `ZONES`・`ZoneId` |
| `apps/landing/src/table/table-layout.ts` | 新規 | 純粋な関数 `tableLayout(cards, props)` → `{ zones: [{ zone, cards, props }] }`（空の区画を落とす） |
| `apps/landing/src/table/presence.ts` | 新規 | 純粋な関数 `presenceCounts(roster)`・`presenceLabel(count)` |
| `apps/landing/src/table/TableZones.tsx` | 新規 | 区画・札・小道具・在席を描く部品（受け取って描くだけ） |
| `apps/landing/src/table/table.css` | 新規 | 卓の部品（起伏・レール・象嵌・縫い目・区画の格子）と印刷・強制カラー・コントラストの設定 |
| `apps/landing/src/tools.ts` | 変更 | `ToolSpec` に `zone`、各項目に `zone` の 1 行、`OFF_HAND_TOOLS` の型と dice の行に `zone` |
| `apps/landing/src/screens/RoomChoice.tsx` | 変更 | `ul.hand` と小道具の塊（いまの 85〜109 行）を `<TableZones …/>` に置き換え、`section` に `felt-table` を足す。**ほかの行（見出し・`.hub-room`・`.hub-foot`）は触らない** |
| `apps/landing/src/index.css` | 変更 | `@import './table/table.css';` を `@import '@tasuki/ui';` の次に 1 行。「手札」「札の並び（幅ごと）」「扇」の節を区画のコンテナクエリに書き換え、`.hub-prop` の外側の余白を区画の `gap` へ移す。冒頭と手札の節のコメントを卓の語に直す |
| `apps/landing/src/App.tsx` | 変更 | 冒頭のコメント（「手札にしている意匠は変えていない」）だけを直す |
| `apps/landing/src/hand-rows.ts`・`DiceProp.tsx`・`ToolMark.tsx`・`CreateRoom.tsx` | 変えない | — |

### 5.3 #738・#741 との境

- **#738（フッター・説明のページ）**: ルームを作る前の画面の DOM と `main.landing` の縦の並び（flex・中央寄せ）は変えない。フッターは `main` の末尾か `main` の後に置ける。選択画面の `.hub-workspace` の後ろも触らない
- **#741（持ち帰りの区画）**: 選択画面の `.hub-room`（参加者・招待・合言葉の格子）は変えない（`packages/ui/tests/card-rows.test.mjs` の #673 の検査もそのまま）。**持ち帰りの区画（#741）は卓の中には足さない**。#741 が置いた場所（卓の外・合言葉の欄の下）のままにする。レビュー 1 回目の後に「卓の中の『記録する』の区画の札の下（幅 1024 以上で 207px 空いている所）へ置く」と一度決めたが、**取り下げた**（2026-12-08）: #741 が main に入った後に実物を測ると、持ち帰りの区画は 2 件入った状態で高さが約 970px（一覧・題の欄・ボタン・Markdown の全文の欄）あり、207px の空きに入らない。卓の中に置くと、札の並びの高さの上限（640px 以上で 800px）を越える。幅 1024 以上の「記録する」の区画の下の空きは残る
- `RoomChoice.tsx` で #739 が書き換えるのは道具を選ぶ区画の中だけ。3 本が同じ行を触らないので、衝突は小さい見込み（実際のマージの順は #738 → #741 → #739。#739 が取り込んだときの衝突は、CSS の読み込みの行と変異の宣言の表だけだった）
- **E2E の数え方**: #738・#741 が新しい spec で札を数えるなら、`getByRole('list', { name: 'ツール' }).getByRole('listitem')` で数えない（#739 の後は区画も数える）。`.tool-card` で数える（§12 の 4）

## 6. 既存の決めのうち変えるもの

| 決め | どこ | 変え方 |
|---|---|---|
| 扇（札の列の箱が 64.5rem 以上で縦長の実物大を 4 列・段の両端を傾ける） | [設計正本 §11.1](./2026-09-06-shared-identity-and-rooms-design.md)（#684） | やめる。区画ごとに横長の 1〜3 列。§11.1 の末尾に改定の印を足す（Task 8） |
| 並びは 1 つの `ul.hand` に全部の札（7 枚で 4 + 3・3 + 2 + 2） | 同 §11.1 | 区画ごとに同じ規則で割る |
| 画面の札の順は `TOOLS` の順（#447 段 1） | `apps/landing/tests/App.test.tsx` | 区画の順にする。`TOOLS` の順そのもの（データ）は変えない |
| 小道具は「札の並びの直後・同じ『道具を選ぶ』の区画」 | #725 の外回り（`tests/room-choice-prop.test.tsx`・`e2e/specs/dice-hub.spec.ts`） | 「決める」の区画の札の一覧の直後。札の一覧の外であることは変えない |

**ADR の決定は変えない**ので、追記は書かない（決め 7）。確かめたこと:

- `docs/adr/0025` 決定 1（幅の段は 40・64・90rem だけ）: `@media` は 40rem と 64rem だけを使う。区画の中の列はコンテナクエリ（決定 1 の対象外）。決定 2（選ぶ画面の器は既定の 72rem）: 変えない。決定 7（h3 は base・700）: 区画の見出しは要素層の `h3` のまま
- `docs/adr/0035` 決定 1（縦の間は親が `gap` で持つ）: 区画は flex の縦並びで `gap: var(--space-3)`、区画どうしは `--space-5`（決定 2 の段）。見出しの `h3` の要素層の `margin` は区画が 0 に戻す。小道具の `margin-top` を外す
- `docs/adr/0022` 決定 2（2 画面以上が使うものを部品にする）: 卓の部品は玄関だけが使うので玄関の CSS に置く
- `docs/adr/0018` の #725 の追記（ダイスは札の一覧 `TOOLS` に入れない）: `OFF_HAND_TOOLS` のまま。札の一覧（区画の中の `ul.hand`）の外に置く
- `docs/adr/0001`（夜のカードテーブルの語彙）: 新しい色を足さない

## 7. Constitution Check

憲法（[`docs/constitution.md`](../../constitution.md) v2.1.4）のコンプライアンスゲート。

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 各 Task は Red のテスト名と期待を先に置く。純粋な関数（区画の並び・在席）は単体から書く |
| II. 技術選定は ADR を通す | 該当なし | 新しい依存を足さない。SVG のフィルタと CSS だけ |
| III. 揮発インメモリと単純運用 | 該当なし | 同期サーバーにも wire にも触れない（在席は既存の名簿の `tools` から数える） |
| IV. 境界の型安全 | 該当なし | 外からの入力の検証に触れない。区画の指定は型（必須の `zone`）で守る |
| V. 実画面検証 | 通過 | §9.3 の項目をまとめ役が実画面で測り、撮った画面を利用者に見せる（決め 1） |
| VI. 依存は内向き | 通過 | 並べ方と在席の判断は React に依らない `.ts`（web の純粋判断の層）。部品は受け取って描くだけ |
| VII. 検査は壊して確かめる | 通過 | 新しい検査ごとに変異を足す（§10.2）。壊れる既存のパッチは作り直す（§10.1） |
| VIII. 記録が正本 | 通過 | 決めはこの文書。置き換える §11.1 には改定の印を足す。ADR の決定は変えない（§6） |
| IX. 小さく回す | 通過 | PR 1 本（玄関の見た目と並べ方の 1 つの論理的変更）。配布は伴わない |
| X. 抽象は実需で | 通過 | 主役の札の置き場は作らない（まとめ役の決め。いま使う道具が無い）。型の項目も足さない |
| XI. 秘密と個人情報を持ち込まない | 該当なし | 名簿の数を数えるだけで、名前を新しく出さない・送らない |

逸脱は無い（Complexity Tracking は空）。

## 8. 実装計画

実装役（Sonnet）が上から順に進める。共通の約束:

- コマンドは 1 呼び出しに 1 つ。Node は `PATH=/home/vscode/.local/node-v26.13.1-linux-x64/bin:$PATH` を前に付ける
- 検査の段（どの Task でも、コミットの前に流す）:
  - 単体: `pnpm -C /home/vscode/wt/739/apps/landing test`
  - 型: `pnpm -C /home/vscode/wt/739/apps/landing typecheck`
  - lint: `pnpm -C /home/vscode/wt/739/apps/landing lint`
  - CSS を触ったら: `pnpm -C /home/vscode/wt/739/packages/ui test`（`card-rows`・字の大きさ 5 段）と `node /home/vscode/wt/739/scripts/audit-ui-components.mjs`
- 変異を足す・作り直すときは `docs/guides/procedures/mutations.md` の手順のとおり（壊す前の `git add`・パッチを作って戻す・`git apply --check`）。
  宣言は `scripts/lib/mutation-declarations/apps-landing.mjs`（pkg `apps/landing`）か `packages-ui.mjs`（pkg `packages/ui`・`tests/card-rows.test.mjs` を指すもの）の**末尾**に足す。帯は 4320〜4379。
  宣言を触ったら、全パッチの `git -C /home/vscode/wt/739 apply --check scripts/mutations/<パッチ>` と `node --test /home/vscode/wt/739/scripts/mutation-check.test.mjs` の「適用できる」を流す。
  1 件ずつ `cd /home/vscode/wt/739 && node scripts/mutation-check.mjs --id <ID>` で「検出」を見る（作業ツリーを clean にしてから）
- 実装を直したら、同じファイルを壊す既存のパッチが当たるかを `git apply --check` で見る（§10.1 の表が見込み）
- E2E・dev サーバー・`check:fast`・変異の全件は流さない（まとめ役が流す）

### Task 1: 区画の定義と、道具ごとの区画

- **触るファイル**: 新規 `apps/landing/src/table/zones.ts`・`apps/landing/tests/table-zones.test.ts`。変更 `apps/landing/src/tools.ts`
- **Red**（`tests/table-zones.test.ts`）:
  - `Given ZONES / When 並びを読む / Then ID は start・decide・run・record、見出しは 始める・決める・進める・記録する の順`
  - `Given 札と小道具 / When 区画を読む / Then 割り当て表のとおり（start は roulette・checkin、decide は poker・dice、run は timer・topic・agenda、record は track）`（期待値はテストの中に表で書く。`tools.ts` から導かない）
  - `Given 区画の見出し / When 書体の常用の層に当てる / Then 外れる字は無い`（`outsideBase`。対照として `outsideBase(['振り返る'])` が空でないことも見る）
  - `Given 札と小道具の区画 / When ZONES と突き合わせる / Then どれも ZONES のどれか`
- **実装**: §2.4 の形。`zone` の行は各項目の `href` の次。dice は 1 行のまま
- **型で守る**: `zone` を書かない項目があると `satisfies` で落ちることを、`pnpm … typecheck` で確かめる（一時的に 1 行消して赤を見て戻す。コミットしない）
- **変異**: 4320 `checkin の区画を run にする`（tests: `tests/table-zones.test.ts`）・4321 `「記録する」の見出しを「振り返る」にする（base に無い字）`（同）
- **作り直す既存の変異**: m480（topic と roulette の項目を入れ替える）・m3642（track の `recordsView`）・m4014（dice の `href`）。いずれも同じ ID・同じ壊し方で、新しい行の形に合わせてパッチを作り直す
- **コミット**: `feat(landing): assign each tool to a table zone (#739)`

### Task 2: 卓の並べ方（純粋な関数）

- **触るファイル**: 新規 `apps/landing/src/table/table-layout.ts`・`apps/landing/tests/table-layout.test.ts`
- **Red**:
  - `Given いまの札と小道具 / When 並べる / Then 区画は ZONES の順で、区画の中は札の並びの順（start: roulette・checkin …）`
  - `Given 道具が 1 つも無い区画 / When 並べる / Then その区画は出ない`
  - `Given 小道具 / When 並べる / Then その区画の props に入る（ほかの区画には入らない）`
  - `Given 札を 1 枚足した並び（テストで作る。区画 run） / When 並べる / Then run だけが 1 枚増え、ほかの区画は同じ`
  - `Given 札の並び / When 並べる / Then 全部の札が区画のどれか 1 つにだけ出る（数が保たれる）`
- **実装**: 引数は札と小道具の並び（`TOOLS`・`OFF_HAND_TOOLS` を直接読まず、受け取る。テストで合成の並びを渡せる）
- **変異**: 4322 `道具の無い区画も出す`・4324 `小道具を最初の区画に置く`・4325 `区画の順を札に最初に出た順にする（ZONES の順を使わない）`（tests: `tests/table-layout.test.ts`）
- **コミット**: `feat(landing): add the pure table layout for zones (#739)`

### Task 3: 在席の人数（純粋な関数）

- **触るファイル**: 新規 `apps/landing/src/table/presence.ts`・`apps/landing/tests/table-presence.test.ts`
- **Red**:
  - `Given 名簿が null / When 数える / Then どの道具も 0`
  - `Given 3 人（poker・poker と timer・どこにも居ない） / When 数える / Then poker 2・timer 1・ほかは 0`
  - `Given 知らない綴り zzz に居る人 / When 数える / Then zzz は 1 と数えるが、札の道具の数は変わらない`
  - `Given 0・1・3 / When 文言にする / Then null・「1 人がいます」・「3 人がいます」`
  - `Given 文言 / When 書体の常用の層に当てる / Then 外れる字は無い`
- **変異**: 4326 `道具に居る人でなく、名簿の全員を数える`・4327 `0 人のときも「0 人がいます」を返す`（tests: `tests/table-presence.test.ts`）
- **コミット**: `feat(landing): count who is in each tool from the roster (#739)`

### Task 4: 区画を描く部品と、選択画面への差し込み

- **触るファイル**: 新規 `apps/landing/src/table/TableZones.tsx`・`apps/landing/tests/table-zones-render.test.tsx`・`apps/landing/tests/room-choice-presence.test.tsx`。
  変更 `apps/landing/src/screens/RoomChoice.tsx`・`apps/landing/tests/room-choice-hub-arrangement.test.tsx`・`apps/landing/tests/room-choice-prop.test.tsx`・`apps/landing/tests/App.test.tsx`
- **Red（新しいテスト）**:
  - `Given いまの並び / When 描く / Then 名前「ツール」の一覧の中に区画が 4 つ、それぞれ h3 の見出しと、見出しで名付けた札の一覧を持つ`
  - `Given 区画ごとの札 / When 描く / Then 札ごとに、区画の枚数で出した置き場所（--hand-start-2・--hand-start-3）が付き、--hand-index は区画をまたいで 0 から通しで数える`
  - `Given 決めるの区画 / When 描く / Then Dice の小道具は札の一覧の外・直後で、行き先は /dice/?room=<encodeURIComponent したコード>`
  - `Given poker に 2 人 / When 描く / Then Planning Poker の札のリンクの中に「2 人がいます」があり、ほかの札には在席の行が無い`。小道具にも同じ（dice に 1 人で「1 人がいます」）
  - `room-choice-presence.test.tsx`: `Given 名簿で poker に 1 人 / When 選択画面を開く / Then Planning Poker の札に「1 人がいます」`
- **既存のテストの書き換え**（守っている性質は残し、区画の形に合わせる）:
  - `room-choice-hub-arrangement.test.tsx` の「札の置き場所を CSS へ渡す」: 全体の `handPlacements(TOOLS.length)` でなく、区画ごとの `handPlacements(区画の枚数)` と比べる。空振りの歯止め（段の頭が 1 つ以上）は残す。`data-row-edge` の検査は扇の撤去で外す（§12 の 1）
  - `room-choice-prop.test.tsx` の「札を数える」: 札の数は区画の中の札の一覧の項目の合計（7）、小道具はどの札の一覧の中にも無く、「決める」の札の一覧の直後（`nextElementSibling`）にある
  - `App.test.tsx` の「札のリンクが同じ順で並ぶ」: 区画の順（roulette・checkin・poker・dice・timer・topic・agenda・track）。題も区画の順と書き直す
- **実装**: `RoomChoice.tsx` は `tableLayout(TOOLS, OFF_HAND_TOOLS)` と `presenceCounts(roster)` を渡すだけ。`section` に `felt-table` を足す。`handPlacements`・`DiceProp`・`placementStyle` の使い場所は `TableZones.tsx` へ移す。`whereLabel` は `RoomChoice.tsx` に残す
- **作り直す既存の変異**（同じ ID・同じ性質。壊す先を `TableZones.tsx` へ移し、`tests` を新しいテストに向ける）: m2605（3 列の始まりの列を渡さない）・m4015（小道具の行き先にルームを付けない）・m4016（小道具の行き先をエンコードしない）・m4017（小道具を札の一覧の中に置く）・m4018（札の置き場所を札と小道具の合計の枚数で出す → 区画の枚数でなく全体の枚数で出す、に読み替える）
- **新しい変異**: 4328 `区画の札の一覧を見出しで名付けない`・4330 `--hand-index を区画ごとに 0 から数え直す`・4331 `小道具に在席の数を渡さない`（tests: `tests/table-zones-render.test.tsx`）・4332 `選択画面が名簿から数えた在席を部品に渡さない`（tests: `tests/room-choice-presence.test.tsx`）
- **コミット**: `feat(landing): render tools in table zones with presence counts (#739)`

### Task 5: 区画の並びの CSS（`index.css` の書き換え）

- **触るファイル**: `apps/landing/src/index.css`・`packages/ui/tests/card-rows.test.mjs`
- **Red**（`card-rows.test.mjs` の landing の 4 つの検査を書き換える。#21・#673 の 3 つはそのまま）:
  - `Given landing の道具の札の並び / When 区画の幅の規則を読む / Then 格子は 1 列が既定で、区画の中身が 32.75rem 以上で 2 列（--hand-start-2）、49.5rem 以上で 3 列（--hand-start-3）`。
    境目は `shape.css` の `--space-3` から「16rem × 2 ＋ 間」「16rem × 3 ＋ 間 × 2」として計算して比べる（いまの 64.5rem の検査と同じ作り）
  - `Given 区画 / When 規則を読む / Then .table-zone は container: table-zone / inline-size を名乗り、縦の並び（gap は --space-3）`
  - `Given 区画の並び / When 幅の段の規則を読む / Then .table-zones は 1 列が既定で、64rem 以上で 2 列（40rem の段では 2 列にしない）`
  - `Given landing の CSS / When 扇の規則を探す / Then @container hub-tools・data-row-edge のセレクタ・.tool-card の rotate が無い`
- **実装**: §2.5 の列。`.hand` の `perspective` を外す。`.hub-tools` の 64rem の `display: grid`・`container: hub-tools` と扇の節を消す。`.hub-prop` は `margin` を `margin-inline-start: auto` だけにし、縦の間は区画の `gap` が持つ（`tests/room-choice-prop.test.tsx` の「トークンだけ」の検査が通ること）
- **作り直す既存の変異**: m2613（2 列の並びで始まりの列を受け取らない。壊す先を `@container table-zone` の規則へ）。m1103・m1108・m2614 は当たるかを `git apply --check` で確かめる（当たらなければ同じ性質で作り直す）
- **新しい変異**: 4333 `2 列に切り替える区画の幅を 30rem にする`・4334 `区画の並びを 40rem の段で 2 列にする`・4335 `区画がコンテナの名前を名乗らない`（pkg `packages/ui`・tests: `tests/card-rows.test.mjs`）
- **消す見込みの変異**: m2612（扇の右端の傾き）・m2615（扇の札を実物大より小さくする）は壊す対象が無くなる。**宣言を消すのは人の承認を待つ**（§12 の 1）。承認が無いうちは、この Task をコミットしても宣言とパッチは残し、まとめ役に報告して止まる
- **コミット**: `feat(landing): lay out cards per zone with container queries (#739)`

### Task 6: 卓の部品（`table.css`）

- **触るファイル**: 新規 `apps/landing/src/table/table.css`・`apps/landing/tests/table-css.test.ts`。変更 `apps/landing/src/index.css`（`@import` の 1 行と、動きを減らす設定で札の持ち上げを消す規則）
- **Red**（`tests/table-css.test.ts`。CSS は `@tasuki/test-css` の `rules`・`only`・`mediaBlock`・`outsideMedia` で読む）:
  - `Given index.css / When 読み込みを読む / Then @tasuki/ui の次に ./table/table.css を読む`
  - `Given 起伏の層 / When body::before の規則を読む / Then content は空・position は absolute・inset 0・z-index -1・pointer-events none・background-color はトークン・background-image は無く・mask-image は feDiffuseLighting と stitchTiles を含む SVG のデータ URL`
  - `Given 玄関の CSS（2 ファイル） / When 全部の宣言を読む / Then position: fixed と background-attachment が無い`
  - `Given 卓の部品の規則 / When 色と余白を読む / Then 生の色も生の余白も無く、トークンだけ`（`room-choice-prop.test.tsx` の「小道具の CSS」と同じ作り）
  - `Given 印刷・強制カラー・コントラストを上げる設定 / When 規則を読む / Then どれも body::before を display: none にする`
  - `Given 40rem 未満の卓 / When 規則を読む / Then 左右のレールと左右の内側の余白を持たない（border-inline-width 0・padding-inline 0）`
  - `Given 動きを減らす設定 / When 規則を読む / Then prefers-reduced-motion: reduce の中で .hand li .tool-card の :hover と :focus-visible の transform が none`
- **実装**: §2.8 のとおり。SVG のデータ URL は `reset.css` の織り目と同じ書き方（`%3C` などのエスケープ）。色は SVG に書かない
- **新しい変異**: 4336 `起伏の層を position: fixed にする`・4337 `起伏の層のマスクを外す（暗い面が全面に乗る）`・4338 `強制カラーで起伏を消さない`・4339 `印刷で起伏を消さない`・4340 `40rem 未満でも左右のレールを持つ`・4341 `動きを減らす設定で札の持ち上げを消さない（transform: none を外す）`・4342 `index.css が table.css を読まない`（tests: `tests/table-css.test.ts`）
- **コミット**: `feat(landing): draw the table rail, stitched zones and felt relief (#739)`

### Task 7: E2E（書くのは実装役・流すのはまとめ役）

- **触るファイル**: 新規 `e2e/specs/landing-table.spec.ts`。変更（§9.1 の表）`e2e/specs/landing-arrangement.spec.ts`・`e2e/specs/landing-design.spec.ts`・`e2e/specs/dice-hub.spec.ts`・`e2e/specs/card-rows.spec.ts`・`e2e/support/dice-hub.ts`
- 型だけは手元で確かめる: `pnpm -C /home/vscode/wt/739/e2e typecheck`（`e2e/package.json` の `tsc --noEmit`）。強制カラー・印刷・コントラストの再現は `page.emulateMedia` の `forcedColors`・`media`・`contrast`（@playwright/test 1.65.1 の型にある）
- **コミット**: `test(e2e): measure the table zones on the landing (#739)`

### Task 8: 文書の改定の印とコメント

- **触るファイル**: `docs/superpowers/specs/2026-09-06-shared-identity-and-rooms-design.md`（§11.1 の末尾に `> 改定: 扇と 1 つの並びをやめ、区画ごとに割る（2026-12-07・#739・[設計](./2026-12-07-landing-table-redesign-design.md)）` の 1 行）・`apps/landing/src/App.tsx`・`apps/landing/src/index.css` のコメント（「手札」「扇」の語を卓・区画に直す）
- **検査**: `cd /home/vscode/wt/739 && node scripts/check-links.mjs`
- **コミット**: `docs(landing): mark the hand layout notes as revised by the table design (#739)`

## 9. E2E と実画面

### 9.1 既存の spec のうち、並びやクラスに依っている所と直し方

`getByRole('list', { name: 'ツール' })` を目印とリンクの探し先に使う 33 か所（14 ファイル）は、外側の一覧の名前を残すので**直さない**。直すのは下の所だけ。

| spec | 依っている所 | 直し方 |
|---|---|---|
| `landing-arrangement.spec.ts` の「landing の道具の札の並び（#684）」（2 本） | `.hub-tools .hand` を 1 つとして測る・`maxPerRow` を幅で固定・扇の傾き | 区画ごとに測る形へ書き換える（その場で）。段の差・中央・札の幅の揃い・はみ出しは残し、列の数の期待は区画の中身の幅から出す（32.75rem・49.5rem）。傾きは「どの札も傾かない」。枚数を変えた並びは区画 1 つの札を足し引きする |
| `landing-design.spec.ts` 145 行 | `getByRole('list', { name: 'ツール' }).getByRole('listitem')` が札の数 | `locator('.tool-card')` の数にする（期待はいまの `TOOL_COUNT`） |
| `dice-hub.spec.ts` 138〜153 行 | 札の一覧（外側）の項目が 7・小道具は外側の一覧の外 | 札の数は `.tool-card` で 7。小道具はどの `ul.hand` の中にも無い |
| `dice-hub.spec.ts` 192〜246 行（扇の 2 本） | 扇の `data-row-edge`・`ul.hand` が 1 つ・持ち上げの `-14px` | 1280・1920 で「小道具は決めるの区画の中・札の一覧の下・区画の右端に揃い、札とも見出しとも重ならない」「札に手をかざしても小道具と重ならない（持ち上げは -8px）」に書き換える（その場で） |
| `e2e/support/dice-hub.ts` の `propAndCardRects`・`neighborRects` | `.hub-tools .hub-prop` は 1 つ・お隣の一覧 | そのままで通る見込み。`neighborRects` に区画の見出し `.table-zone-title` を足す |
| `card-rows.spec.ts` 241〜266 行（#21） | `document.querySelector('.hub-tools .hand')` が 1 つ | 並びの高さは全部の `ul.hand` を囲む `.table-zones` で測る。上限 1100px は区画の見出しのぶん超える見込みなので、まとめ役が実測してから決める（§12 の 5）。左右が欄と揃う検査はそのまま |
| `card-rows.spec.ts` 269〜302 行（文字 200%） | `.hub-tools .tool-name` など | そのままで通る見込み |

既存の spec を書き換えるのは、並びそのものを変えたため（新しい spec に足す決まりの例外。§12 の 4）。

### 9.2 新しい spec `e2e/specs/landing-table.spec.ts`

タグは題の頭に書く（`e2e/README.md`）。

| 題（先頭） | 見るもの |
|---|---|
| （無し）`Given 選択画面 / When 幅 1280 で開く / Then 区画は 始める・決める・進める・記録する の順で、札と小道具は割り当て表のとおり` | 期待は spec の中に表で書く（`tools.ts` から導かない） |
| `@webkit Given 選択画面 / When 幅 320・390 で開く / Then 区画は縦に積まれ、札は 1 列で、横にはみ出さない` | 区画の上端が前の区画の下端より下・札の列 ≤ 2・`scrollWidth` |
| （無し）`Given 選択画面 / When 幅 320・639・640・768・1023・1024・1280・1440・1920 で開く / Then 64rem 以上で 2 × 2、同じ段の区画は高さが揃い、区画どうしは重ならず 8px 以上離れる` | 区画の矩形 |
| （無し）`Given ふたりのルームで片方が Planning Poker に入る / When もう片方が選択画面を見る / Then Planning Poker の札だけに「1 人がいます」が出て、戻ると消える` | 在席 |
| （無し）`Given 強制カラー・印刷・コントラストを上げる設定 / When 開く / Then 起伏の層（body::before）は描かれない` | `page.emulateMedia({ forcedColors: 'active' })`・`{ media: 'print' }`・`{ contrast: 'more' }` と `getComputedStyle(document.body, '::before').display` |
| （無し）`Given 動きを減らす設定 / When 札に手をかざす / Then 札は持ち上がらない` | `emulateMedia({ reducedMotion: 'reduce' })` と計算後の `transform` |

コントラスト（AA）は、既存の `landing-design.spec.ts`（作成・参加・選択 × 5 幅）が起伏の層も含めて測る。起伏の層を地として読めないと「下地か字の色を決められない」で赤くなるので、測れることもここで確かめられる。

### 9.3 実画面で測る項目（まとめ役が流す）

| 項目 | 幅・画面 | 合否 |
|---|---|---|
| 撮影（利用者に見せる） | 320・640・1024・1280・1440・1920 × 作成・選択（在席あり） | 目で見る（決め 1） |
| 横のはみ出し | 同上 | `scrollWidth - clientWidth` が 0 |
| コントラスト | `landing-design.spec.ts` | AA を全部満たす |
| 重なり | 小道具と札・区画の見出し・区画どうし（`dice-hub.spec.ts`・`landing-table.spec.ts`・`block-gaps.spec.ts`） | 重なり 0・縦の間 8px 以上 |
| 描画の重さ | 選択画面 1280・390（CPU を 4 倍に落とす）で、起伏あり／なし（`body::before { display: none }` を差し込む）の 2 通り | 最初は参考値（`docs/guides/plan-writing.md`「網羅系は最初は合否にせず参考値」）。スクロールの描画の時間・`Performance.getMetrics` の `LayoutDuration`・`RecalcStyleDuration` を並べて報告する |
| WebKit | `pnpm e2e:webkit`（`@webkit` の題） | 緑。手元で揃わなければ CI |

## 10. 変異

### 10.1 既存のパッチのうち、触るファイルを壊しているもの

`grep -l '^+++ b/apps/landing/src/(index.css|tools.ts|hand-rows.ts|screens/RoomChoice.tsx|screens/CreateRoom.tsx|DiceProp.tsx|ToolMark.tsx|App.tsx)' scripts/mutations/*.patch` で数えて **34 本**。

| ファイル | 本数 | パッチ | 見込み |
|---|---|---|---|
| `tools.ts` | 9 | m169・m449・m518（札の ID）・m480（順）・m3640・m3641・m3642（記録の道）・m4010・m4014 | `zone` を `href` の次に置くと、m480・m3642・m4014 の 3 本が当たらなくなる（作り直す）。ほかの 6 本は文脈が変わらない見込み |
| `RoomChoice.tsx` | 10 | m87・m4011（在席の名前）・m2604・m2605・m2606・m3478・m4015・m4016・m4017・m4018 | 札と小道具の塊を部品へ移すので、m2604・m2605・m4015・m4016・m4017・m4018 の 6 本が当たらなくなる。m2605・m4015〜m4018 の 5 本は `TableZones.tsx` で作り直す。**m2604（段の端の印）は扇の撤去で対象が無くなる** |
| `index.css` | 6 | m1103・m1108・m2612・m2613・m2614・m2615 | m2613 は作り直す。**m2612・m2615 は扇の撤去で対象が無くなる**。m1103・m1108・m2614 は当たる見込み（触らない規則）だが、近くを書き換えるので必ず確かめる |
| `hand-rows.ts` | 5 | m2600・m2601・m2602・m2603・m2610 | 変えないので当たる |
| `CreateRoom.tsx` | 4 | m2402・m2403・m2405・m2420 | 変えないので当たる |
| `DiceProp.tsx`・`ToolMark.tsx`・`App.tsx` | 0 | — | — |

まとめ: **作り直し 9 本**（m480・m3642・m4014・m2605・m4015・m4016・m4017・m4018・m2613）、**対象が無くなり宣言を消す 3 本**（m2604・m2612・m2615。人の承認を待つ）、確かめが要る 3 本（m1103・m1108・m2614）。

### 10.2 足す変異（帯 4320〜4379）

| ID | 壊し方 | 守るテスト | Task |
|---|---|---|---|
| 4320 | checkin の区画を run にする | `apps/landing/tests/table-zones.test.ts` | 1 |
| 4321 | 「記録する」を「振り返る」にする | 同 | 1 |
| 4322 | 道具の無い区画も出す | `apps/landing/tests/table-layout.test.ts` | 2 |
| 4324 | 小道具を最初の区画に置く | 同 | 2 |
| 4325 | 区画の順を札に最初に出た順にする | 同 | 2 |
| 4326 | 名簿の全員を数える | `apps/landing/tests/table-presence.test.ts` | 3 |
| 4327 | 0 人でも文言を返す | 同 | 3 |
| 4328 | 区画の札の一覧を見出しで名付けない | `apps/landing/tests/table-zones-render.test.tsx` | 4 |
| 4330 | `--hand-index` を区画ごとに数え直す | 同 | 4 |
| 4331 | 小道具に在席を渡さない | 同 | 4 |
| 4332 | 選択画面が在席を部品に渡さない | `apps/landing/tests/room-choice-presence.test.tsx` | 4 |
| 4333 | 2 列の境目を 30rem にする | `packages/ui/tests/card-rows.test.mjs` | 5 |
| 4334 | 区画の並びを 40rem で 2 列にする | 同 | 5 |
| 4335 | 区画がコンテナの名前を名乗らない | 同 | 5 |
| 4336 | 起伏の層を `position: fixed` にする | `apps/landing/tests/table-css.test.ts` | 6 |
| 4337 | 起伏の層のマスクを外す | 同 | 6 |
| 4338 | 強制カラーで起伏を消さない | 同 | 6 |
| 4339 | 印刷で起伏を消さない | 同 | 6 |
| 4340 | 40rem 未満でも左右のレールを持つ | 同 | 6 |
| 4341 | 動きを減らす設定で札の持ち上げを消さない | 同 | 6 |
| 4342 | `index.css` が `table.css` を読まない | 同 | 6 |

4343〜4379 はレビューで足す分の余り。

## 11. 検証の実行時間の見積もり

直前の実測は `pnpm -C apps/landing test` が 5.9 秒（38 ファイル・519 件）、`pnpm -C packages/ui test` が 0.9 秒、`node scripts/audit-ui-components.mjs` が 1.4 秒（いずれも 2026-12-07・この作業ツリー）。変異 1 件の時間は測っていない（見込み）。

| 検証 | 1 回 | 回数 | 小計 |
|---|---|---|---|
| landing の単体・型・lint | 約 30 秒（単体 6 秒＋型と lint の見込み 20 秒） | 8 Task × 3 回 | 約 12 分 |
| packages/ui の単体・UI の監査 | 約 3 秒 | 4 回 | 1 分未満 |
| 変異 1 件（`--id`） | 見込み 30 秒〜1 分（vitest の対照と検出） | 新規 23 ＋ 作り直し 9 ＋ 確かめ 3 = 35 件 | 約 18〜35 分 |
| 全パッチの `git apply --check`・`mutation-check.test.mjs` | 見込み 1〜2 分 | 4 回 | 約 4〜8 分 |
| E2E（まとめ役）: landing まわりの spec（§9.1・§9.2 の 6 ファイル＋`block-gaps`・`buttons`） | 見込み 5〜8 分 | 2〜3 回 | 約 10〜24 分 |
| 実画面の測定（まとめ役・§9.3） | 見込み 20 分 | 1〜2 回 | 約 20〜40 分 |

想定の 2 倍を超えたら人へ報告する。

## 12. まとめ役への相談

1. **扇をやめるので、変異 3 本（m2604・m2612・m2615）の宣言を消すことになる。** 宣言の削除は「検査を弱める変更」として人の承認を待つ操作（`AGENTS.md`）。扇が無くなるので守る対象も無くなる。
   承認をもらってから Task 4・5 に入るのが安全（承認が無いと、当たらないパッチが残り、変異検査が止まる）。あわせて、`hand-rows.ts` の `start4`・`edge4` は使わなくなるが、今回は消さない（消すと単体と m2602 の宣言も消すことになり、承認がもう 1 つ要る）。消すなら別に決めてほしい
2. **起伏の層は文字の下にも乗る（暗くする向きだけ）。** 決め 5 を「地を明るくしない（AA を守る）」と読んだ。字義どおり「文字の面の明るさを一切変えない」なら、起伏はやめ、レールと縫い目だけにする
3. （解決済み・まとめ役の決め）主役の札の置き場は作らない。型の項目も足さない
4. **既存の E2E の spec を書き換える**（§9.1。「新しい spec に足す」の決まりの例外）。また、#738・#741 が新しい spec で札を数えるときは、`getByRole('list', { name: 'ツール' }).getByRole('listitem')` でなく `.tool-card` で数えるよう伝えてほしい（#739 の後は区画も項目に数えられる）
5. `card-rows.spec.ts` の #21 の「札の並びの高さ ≤ 1100px」（320・390）は、区画の見出しと縫い目のぶん高くなる。札・見出し・余白の高さを足し上げた見込みでは 320px で約 990px（札 7 枚・見出し 4・小道具 1）で収まるが、在席の行が付くと増える。まとめ役の実測で超えたら、上限を変えるか（検査を弱めることになるので人の承認）、区画の余白を詰めるかを決めたい
6. 実装計画はこの設計文書に同居させた（指示のとおり）。`docs/superpowers/plans/` に置く形ではないので、`audit-plan-gate` の対象外になる（Constitution Check の節は §7 に置いた）。plans へ分けるなら指示してほしい

## 13. 実装時の決め（2026-12-08・まとめ役と利用者の承認）

- **扇の変異 3 本（m2604・m2612・m2615）の宣言とパッチを消した。** 扇（縦長の実物大の札を 4 列に置き、段の両端を傾ける）という守る対象が、区画に分けたことで概念ごと無くなったため。
  利用者の承認（2026-12-08・「お勧めでいい」）を得ている。番号は詰めない（宣言のファイルに消した理由をコメントで残した）。
  扇を守っていた単体の期待（`room-choice-hub-arrangement.test.tsx` の `data-row-edge`・`--hand-start-4`、`card-rows.test.mjs` の扇の規則）は、区画ごとの置き場所と、扇が無いことの期待へ置き換えた。
- 作り直した変異（同じ ID・同じ壊し方）: m480・m3642・m4014（`zone` の行）、m4015・m4016・m4017（壊す先を `TableZones.tsx` へ）。
  m2605・m2613・m4018・m4333 は作り直したが、レビュー 1 回目の直しで札の列を増やす規則を消したため、守る対象ごと無くなった（下の「札の列」）。
- 主役の札の置き場は作らない（§2.7）。変異 4323・4329 は欠番。
- **#741（持ち帰りの区画）の置き場**: 卓の外・合言葉の欄の下（#741 が置いた場所のまま。§5.3）。卓の中へ置く案は、区画の実物の高さ（約 970px）を測って取り下げた。
- **#738（フッター）**: 玄関の根は `.site-shell`（#738。`apps/landing/src/site/Root.tsx`）で、下端にフッターを持つ。`.felt-table` は `main` の中に閉じ、フッターの場所には触れない。

## 14. レビュー 1 回目の直し（2026-12-08）

- **F1 卓の左右の内側の余白が効いていなかった（直した）。** `index.css` の `.hub-tools { padding: … 0 }` が `.felt-table { padding-inline }` に同じ詳細度で後ろから勝ち、どの幅でも 0px だった。
  `.hub-tools` を縦だけ（`padding-block`）にして、40rem 以上で `--space-4`（16px）・64rem 以上で `--space-5`（24px）が付く。40rem 未満は左右の余白を持たず、札が下の欄と左右が揃う。
  テスト: `table-css.test.ts` が `.hub-tools` の規則に横の余白の宣言が無いことを読む（変異 4344）。E2E `landing-table.spec.ts` が区画の外形と卓の内側の縁の間・札の角が卓の丸い角に食い込まないことを 640・768・1024・1280・1920 で測る。
- **F2 640〜682px の高さ（直した）。** 案 (b): 区画の並びを 40rem 以上で **2 つの段**に流す（`columns: 2`・区画は `break-inside: avoid`）。始める・決める ／ 進める・記録する。64rem 以上は 2 × 2 の格子のまま。
  2 × 2 の格子を 40rem から使うと、行が高い方（進める 3 枚）に揃って 640px が 851px になったので、段の高さが釣り合う `columns` にした。
  640px の区画の中身は 15.9rem で、札は絵が上の形（16rem 未満）になる。このとき一行説明は 1 行に収まる（`landing-design.spec.ts` が測る）。
- **F4 札の列の規則を消した。** 上のとおり 2 列・3 列は使われる幅が無くなったので、`hand-rows.ts`・`--hand-start-N`・`@container table-zone` の規則・それらを守る変異（m2600〜m2603・m2605・m2610・m2613・m4018・m4333）と単体（`hand-rows.test.ts`）を消した。
  扇の 3 本（m2604・m2612・m2615）以外の 9 本（m2600〜m2603・m2605・m2610・m2613・m4018・m4333）の削除は、実装の時点では承認を取っていなかった。レビュー 2 回目で、区画の中の札が幅 320〜2560 のどこでも 1 列であること・9 本とも壊す先の仕組みが無いことを確かめたうえで、**利用者が承認した（2026-12-08）**（元に戻す場合は、このコミットの `scripts/mutations/` と `hand-rows.*` を戻し、区画の並びを 64rem に戻すと 640〜682px が 1000px になる）。
- **F6 小道具（Dice）**: 区画の中は札が 1 列なので、小道具の右端は直前の札（Planning Poker）の右端と揃う（区画の右端と同じ）。`dice-hub.spec.ts` が 640・768・1018・1280・1920 で測る。

### 幅ごとの並びの高さ（実測・ルームに入った後・参加者 1 人）

`.table-zones` の高さ（px）。main の上限は 640px 以上で 800px 以下（`landing-arrangement.spec.ts`）・320・390 で 1100px 以下（`card-rows.spec.ts` #21）。ページ全体の高さも並べる。

| 幅 | 区画の並び | main の上限 | ページ全体 | 区画の列 |
|---|---|---|---|---|
| 320 | 904 | 1100 | 2142 | 1 |
| 390 | 906 | 1100 | 2146 | 1 |
| 640 | 699 | 800 | 1593 | 2 つの段（絵が上の札） |
| 660 | 699 | 800 | — | 2 つの段（絵が上の札） |
| 682 | 700 | 800 | — | 2 つの段（絵が上の札） |
| 683 | 700 | 800 | — | 2 つの段（絵が上の札） |
| 700 | 701 | 800 | — | 2 つの段（絵が上の札） |
| 722 | 701 | 800 | — | 2 つの段（絵が上の札） |
| 723 | 701 | 800 | — | 2 つの段（絵が上の札） |
| 768 | 513 | 800 | 1411 | 2 つの段（横長の札） |
| 1018 | 514 | 800 | 1402 | 2 つの段（横長の札） |
| 1023 | 514 | 800 | — | 2 つの段（横長の札） |
| 1024 | 634 | 800 | 1538 | 2×2 |
| 1280 | 634 | 800 | 1540 | 2×2 |
| 1920 | 634 | 800 | 1540 | 2×2 |

（レビュー 2 回目の直し後の値。660〜723 は、絵が上の札になって 682 が 537 から 700 になった。ページ全体の「—」は測っていない。）

「1280×900 でページ 1100px 以下」という目標は、設計にも計画にも無かった（まとめ役の指示の誤りで、取り下げた）。ページ全体の高さは上の表のとおり（1280 で 1540px）。

列の境目で並びが跳ぶ（639→640 で 1 つの段から 2 つの段へ・1023→1024 で 2 つの段から 2 × 2 へ）。崩れ・細い札・横のはみ出しは無い（`landing-arrangement.spec.ts` が 12 幅で測る）。

## 15. レビュー 2 回目の直し（2026-12-08）

- **G1 644〜722px で横長の札の字が折れた（直した）。** 2 つの段で区画が半分の幅になり、札の幅が 16.0〜18.3rem。絵を上に回す境目が 16rem だったので横長のまま字が入らず、79 幅すべてで 1 行を越える字があった。
  40rem 以上の幅の段では、境目を 18.5rem にした（一行説明と名前が横長のまま 1 行に収まる最小の幅。実測で 723px・札 18.25rem 以上が収まる）。40rem 未満は 16rem から 18rem に変えた（100% の文字では幅 320〜639 の見た目は変わらない。320px は絵が 2.8rem に縮むので 18rem で収まり、18.5rem にすると 320px が 1232px になって 1100px の上限を越える）。
  640〜800 を 1px 刻みで `Range.getClientRects()` の行数を測り、**1 行を越える字は 0 件**。`.table-zones` の高さは最大 702px（800 以下）。変異 4346。`landing-design.spec.ts` に幅 644・660・682・700・722・723 を足した。
- **G2 文字 200% の 640px で Dice が潰れた（直した）。** 区画を段に流す条件を、ビューポートの幅だけでなく字の大きさにも結んだ: `columns: 2 15rem`（段の最小の幅 15rem。100% の 640px は段が 15.9rem で 2 つの段のまま）、64rem 以上の格子は `repeat(auto-fit, minmax(max(24rem, 半分), 1fr))`（足りなければ 1 列）。
  文字 200% の Dice は 640・768 で 464×118px、1024・1280 で 475×120〜122px（Dice の幅 > 高さ・名前は単語の途中で割れない・横のはみ出し 0）。100% の並びの高さは変わらない（上の表）。変異 4347・4348。`card-rows.spec.ts` に 640・1280 の確かめを足した。
- **G3 枚数を変えた確かめを強めた。** 札 1 枚の高さが揃う・区画が段の途中で割れない・区画どうしが重ならない、を見る。高さの上限は**いまの 7 枚に対して**置く（640 以上で 800・320/390 で 1100）。
  いまの並びで上限を保てる札の枚数（目安・実測は 8 枚で 640 が 851px）: 640: 7 枚／1024・1280: 8 枚／768: 11 枚／320・390: 9 枚。**次の札を足すときは、この表と上限（または並び）を見直す。**
- **G4**: 小道具と卓の内側の下の縁の間を 8px 以上にした（区画に枠が無い 1024 未満は区画の下端と小道具の下端が同じ＝間 0 なので、卓の縁との間を測る）。`table-css.test.ts` の `.hub-tools` の確かめは 64rem 以上の段も走査する（その段がある場合）。m4017 の note を直した。

## 16. 8 枚目の札（投票・#573）を足したときの見直し（2026-12-08）

§15 G3 の「次の札を足すときは、この表と上限（または並び）を見直す」に当たる。投票（Quick Vote）の札を区画「決める」（Planning Poker の後・Dice の前）に置いた。

`.table-zones` の高さ（px・dev サーバー・Chromium・ルームに入った後・参加者 1 人・#573 の枝で実測）:

| 幅 | 7 枚（§14 の表） | 8 枚 | 上限 |
|---|---|---|---|
| 320 | 904 | 995 | 1100 |
| 390 | 906 | 996 | 1100 |
| 639 | — | **1104** | 1100 → **1150** |
| 640 | 699 | 771 | 800 |
| 682 | 700 | 773 | 800 |
| 723 | 701 | 775 | 800 |
| 768 | 513 | 578 | 800 |
| 1023 | 514 | 579 | 800 |
| 1024 | 634 | 709 | 800 |
| 1280 | 634 | 709 | 800 |
| 1920 | 634 | 709 | 800 |

- 640px 以上は上限 800 の中に収まる（2 つの段で、決めるの区画が 1 枚伸び、始める・決める の段と 進める・記録する の段が釣り合う。G3 の目安の 851px は札を別の置き方で足した見込みで、決めるに置くと 775px が最大）
- 40rem 未満は 1 つの段なので、区画をどこに置いても合計は同じ。1px 刻みで測ると 573〜639px の 67 幅が 1100 を越え（最大は 639px の 1103.8px）、`landing-arrangement.spec.ts` が測る幅では 639px が当たる。**利用者の承認（2026-12-08）で、`landing-arrangement.spec.ts` の 640 未満の上限を 1150 にした**。並びは変えない。320・390 の上限（`card-rows.spec.ts` の #21 の 1100）は変えない
- §2.2 の割り当て表（決める＝Planning Poker・Dice）に、投票（Quick Vote）が加わる。表そのものは計画の時点の記録として書き換えない。期待値は `apps/landing/tests/table-zones.test.ts` の EXPECTED
- 札の説明は 320〜1920 のどの幅でも 1 行（`landing-design.spec.ts` の測り方と同じ `Range.getClientRects()`）
- 次の札（9 枚目）を足すときは、この表と上限（または並び）をまた見直す

## 17. 9 枚目の札（あみだくじ・#735）を足したときの見直し（2026-12-08）

§16 の最後の「次の札（9 枚目）を足すときは、この表と上限（または並び）をまた見直す」に当たる。あみだくじ（Amida）の札を区画「決める」（Quick Vote の後・Dice の前）に置いた（`docs/adr/0042`・Proposed）。

`.table-zones` の高さ（px・dev サーバー・Chromium・ルームに入った後・参加者 1 人・#735 の枝に main を取り込んだ後で実測）:

| 幅 | 8 枚（§16 の表） | 9 枚 | 上限 |
|---|---|---|---|
| 320 | 995 | 1086 | 1100 |
| 390 | 996 | 1087 | 1100 |
| 639 | 1104 | **1207** | 1150 → **1250** |
| 640 | 771 | **924** | 800 → **950** |
| 682 | 773 | **926** | 800 → **950** |
| 723 | 775 | **928** | 800 → **950** |
| 768 | 578 | 682 | 800 → 950 |
| 1023 | 579 | 683 | 800 → 950 |
| 1024 | 709 | **812** | 800 → **950** |
| 1280 | 709 | **812** | 800 → **950** |
| 1920 | 709 | **812** | 800 → **950** |

- 640〜723px は 2 つの段で、決めるの区画（3 枚と小道具）が始めるの区画と同じ段に積まれるので、1 枚で 150px ほど伸びる。1024px 以上の 2 × 2 では、決めるの区画がある 1 行目（始める｜決める）が伸びる
- **利用者の承認（2026-12-08）で、`landing-arrangement.spec.ts` の上限を 640 未満は 1150 → 1250、640 以上は 800 → 950 にした**。並びは変えない。320・390 の上限（`card-rows.spec.ts` の #21 の 1100）は変えない（収まっている）
- 並びを組み直して 800 に戻す案（決めるの区画を右の段へ移すなど）は採らなかった。§2.2 の割り当てと段の割り方（#739）を変える設計の作業になるため
- 次の札（10 枚目）を足すときは、この表と上限（または並び）をまた見直す

## 補遺: 小道具を押せる板に見せる（2026-12-30・#920）

スマートフォンで使う人の役が試すと、ほかの道具は明るい札なのに Dice だけが暗く沈み、まだ使えない道具に見えた。§2.7 の置き場と「札の一覧に載せない」は変えず、見た目だけを次に置き換える。

- **小道具のまま**（象牙の札にはしない）。卓より明るい緑の面（`--felt-700` → `--felt-800`）・真鍮の細い縁（`--gold-edge`）・下の厚みと影。ダイスの保存の札（`.dice-pattern-card`）と同じ考え
- 手をかざすと面が一段明るくなり縁が明るい真鍮になる（持ち上げは包みの `:hover` のまま）。押している間は厚みが削れる。フォーカスは金の輪に加え、影が消える強制カラーのために透明の `outline` を持つ
- 帯の高さ・置き場・在席のチップの場所は変えない（縁の分は上下の余白から引く）
- 「Tasuki について」の道具の一覧の Dice の札も同じ見た目にする。面・縁・厚み・影は `index.css` の 1 つの規則が持ち、余白・角丸・持ち上げは置き場ごと
- ダイスの札と値の並びが同じになる。共有の部品へ寄せるかは、この回では扱わない（`docs/adr/0022` 決定 2 の条件に当たりうるので、別の回で判断する）
