# 担当 B: web（#856 段 0 の調査）

> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書き、置き換えた古い節の末尾に改定の印を足す（`docs/guides/design-doc-revision.md`）。
> #856 段 0 の領域ごとの報告。進める順と扱いの正本は [`../2026-12-26-year-end-review-survey.md`](../2026-12-26-year-end-review-survey.md)。
> 根拠の欄の `c-*.mjs`・`c-*.txt`・`dup.json`・`d-copy`・`clean.log`・`summary.json` は計測の作業ファイルで、リポジトリには入れていない（残したのは同じ置き場のスクリプト 2 本と `node-env-tests.md` だけ）。

対象は main `a476c6e79`。読み取りと計測だけで、テスト・lint・型検査・監査は流していない。
「推測」と書いた所のほかは、コードを読むか、コマンドで数えて確かめた。

## 1. 結論

1. いちばん効くのは「直した知見が写しの一部にしか届かない」重複。`matchMedia` の購読（B1）、コピー失敗時の欄（B2・12 か所）、その場の確かめ（B3・7 か所）の 3 つ。
2. 記録の画面は「3 つが揃ったら共通の部品にする」と書いて待っていた条件が満ちた（4 画面）。ただし寄せるのは B2・B3 の部品まで。一覧と保存は知識が違うので寄せない。
3. 同期フック 8 本の下回りは既に共有済み。残る重複は 3 つの文言（B4）、共通項目の写し直し（B6）、画面の入口の分岐（B7）。
4. poker が `useToolRoomSync` を使わない理由は、いまも成り立つ。寄せない。揃えられるのは門の画面 2 つだけ（B5）。
5. 大きなファイルで割る価値があるのは `RoomPage.tsx` と `SetupPanel.tsx`。CSS の分割は効果が小さい。死んだコードはわずか（B8）。

## 2. 直す候補（効果 ÷ 量の順）

パッチ数は、`scripts/mutations` でそのファイルを書き換えるパッチの延べ数。当たらなくなりうる数の上限で、全部が壊れるわけではない。

| ID | 場所 | 困ること（具体例） | 直し方 | 効果 | 量 | 危険・変異のパッチへの影響 | 根拠 |
|---|---|---|---|---|---|---|---|
| B1 | `apps/dice-web/src/hooks/use-wide-rail.ts`・`use-narrow-stage.ts`、`packages/web-kit/src/room/use-prefers-reduced-motion.ts`、`apps/timer-web/src/ui/use-reduced-motion.ts`・`use-breakpoint.ts` | 「問い合わせを読んで購読する」が 5 本。dice の 2 本と timer の 2 本は、購読の直後に読み直して取りこぼしを防ぐ。web-kit 版だけ読み直しが無い。初回の読みから購読までに設定が変わると、古い値のまま残る | 下の「B1 の API」 | 中 | S | パッチ 4 本（wide-rail 2・narrow-stage 1・web-kit 1）。timer 版は「既存の変異が当たるので寄せない」とコメントにあるので、まず web-kit と dice の 3 本だけにする。**web-kit に読み直しを足すのは不具合の修正なので、別の ISSUE で先に直す** | 各ファイルを読んだ。dice の 2 本はコメントに「購読までの間に届いた change は落ちる」とある |
| B2 | コピーの部品 8 つ（agenda `SummaryCopy`・checkin `RevealCopy`・roulette `ResultCopy`・vote と amida の `ResultExport`・dice `LogExport`・track `TakeHome`・poker `EstimateLog`）と、記録の画面 4 つ | 失敗したら欄を開き、成功で閉じる判定（`manualOpen`）が 8 か所。iOS Safari 向けの全文選択（`setSelectionRange`）が 12 か所。新しい道具を足すたびに両方を写す。iOS の扱いを直すと 12 か所になる | 下の「B2 の API」 | 大 | M | パッチは poker 以外の 7 部品で 35 本ほど、`EstimateLog` に 28 本。poker は別の PR にするか残す | `git grep` で `const manualOpen` 8 件、`setSelectionRange(0` 12 件 |
| B3 | 記録の画面の `DeleteAll` 4 つ（agenda `RecordsScreen.tsx:166`・checkin `Records.tsx:182`・roulette `History.tsx:145`・track `SavedRecords.tsx:211`）、agenda `ResetControl`、dice `RevealControl`、track `TakeHome.tsx` の `ClearControl` | 開いたら「やめる」へ、閉じたら元のボタンへ、というフォーカスの扱いが 7 か所。押せないボタンへ戻さない守りは dice `RevealControl` と track `ClearControl` にあり、記録の画面 4 つと agenda `ResetControl` には無い（寄せるときに広げると振る舞いが変わるので、今の差を保つ） | 下の「B3 の API」 | 大 | M | パッチは記録の画面全体で 16 本。うち「確かめずに全部消す」を見る m3560・m3587・m3629 は作り直しになる見込み | roulette `History.tsx` の冒頭に「共通の部品にするのは 3 つが揃ってから・原則 X」とある。いまは 4 つ |
| B4 | 8 道具の `copy.ts`（agenda:252-256・amida:23-27・checkin:15-19・dice:14-18・roulette:65-69・topic:72-76・track:193-195・vote:17-21） | `DEFAULT_ERROR_TEXT`・`RETRY_WAITING_TEXT`・`RETRY_EXHAUSTED_TEXT` が 8 本とも同じ字。言い回しを変えると 8 か所。#482 では残した項目だが、当時より道具が 4 つ増えた | `web-kit/sync` に `TOOL_ROOM_SYNC_TEXT` を 1 つ置き、`useToolRoomSync` の `texts` の既定にする。`texts` は省略可のまま残す。`ROOM_GATE_TEXT` が先例 | 中 | S | 書体の base 層に収まる試験を web-kit 側に足す（`room-gate-copy-fits-font-base.test.ts` と同じ形）。timer・poker の文は別なので対象外 | grep で 8 本一致 |
| B5 | `apps/poker-web/src/App.tsx:26` の `RedirectingView`、`pages/RoomPage.tsx:171-181` | web-kit の `LoadingView`・`RoomGoneView` と、要素・クラス・文言がすべて同じ。文言を直すと poker だけ古いまま残る | 2 つを共有の部品に置き換える。引数なし | 中 | S | `RoomPage.tsx` にはパッチが約 30 本あり、近くを触るものだけ確かめ直す。見た目は変わらない | 両方を読み比べた。`LoadingView` のコメントも「poker の `RedirectingView` と同じ役割」と書く |
| B6 | 8 道具の `use-*-sync.ts` | 共通の 16〜20 項目を、interface の宣言・分割代入・`useMemo` の値と依存で書き直す。共通の項目を 1 つ足すと 8 本を直すことになる（呼びかけや持ち帰りのような追加） | 下の「B6 の API」 | 中 | M | 同期フック全体のパッチは 65 本（timer・poker・玄関のファイルを含む数）。戻り値の参照の安定を壊すと描き直しが増える | 写しの計測: 12 行の窓が 7 道具で一致 |
| B7 | 8 道具の `*Room.tsx` と `TrackDisplay.tsx` | 「消えた → 玄関へ送る → 参加中 → 本体」の順を各画面が書く。順を間違えると、消えたルームで名乗らせる画面へ送ってしまう | 下の「B7 の API」 | 中 | M | `*Room` の画面を書き換えるパッチは 53 本（poker などを含む）。`redirectTo` は試験が `vi.mock` で差し替えるので、引数で渡す | 10 行の窓が 6 道具 7 ファイルで一致 |
| B8 | dice `copy-input.ts:15` `PRESETS_HEADING`、dice `stage/playback.ts:116` `isSettledAt`、timer `styles/base.css` のトークン 10 個 | どこからも使われない。読む人が使い道を探す | 消す。トークンは `--signal-hover`・`--ok-hover`・`--ok-tint`・`--ok-veil`・`--ok-edge`・`--on-ok`・`--urgent-hover`・`--urgent-veil`・`--on-urgent`・`--caution-veil` | 小 | S | m4033 のパッチの文脈に `isSettledAt` の行が入っているので作り直す。`e2e/specs/timer-a11y.spec.ts:184` のコメントが `--ok-tint` に触れる | `git grep` で定義以外の参照なし |
| B9 | poker `pages/RoomPage.tsx:80-168` | 460 行の画面の中に、開票の帯の決定（描画中の状態調整）とキーボードの近道が並ぶ。帯の規則を直すとき、画面全体を読むことになる | `useRevealBand(sync)` → `{ effect, sub, id }`（帯が無ければ null）、`useEstimateShortcuts(sync, roomId)` → `{ enabled, toggle, notice, nextItemRef }` | 中 | M | このファイルのパッチは約 30 本。どちらも早い return より前で呼ぶ必要がある。帯は描画中の `set` に頼るので、`useEffect` に変えない | 該当の行を読んだ |
| B10 | amida `components/SetupPanel.tsx:122-192` | 「始める」の保留が、状態 2 つと ref 5 つと依存 11 個の effect で書かれ、411 行の画面に埋もれている | `useDeferredStart({ shared, draft, block, members, selfId, canOperate, onStart })` → `{ starting, notice, start }` | 中 | M | このファイルのパッチは 25 本ほど。挙動を変えず移すだけにする | `useRef` と `useEffect` の行を数えた |
| B11 | track `InsertForm.tsx:97-116` と `SegmentEditor.tsx:132-151` | 「作業名と種類」の 2 欄（休憩なら名前を空にして無効）が 20 行の写し。種類を足すと 2 か所 | 同じ道具の中に `NameKindFields({ label, kind, onLabelChange, onKindChange })`。時刻の欄と検証は別の知識なので残す | 小 | S | 2 ファイルのパッチは 9 本 | 写しの計測で担当範囲の最長（20 行） |
| B12 | landing `screens/CreateRoom.tsx`・`JoinRoom.tsx` | 退出の告知・接続の告知・名前の欄・エラーが同じ字。告知の扱いを直すと 2 か所 | 玄関の中に `HubEntryNotices({ departure, connection })` と `DisplayNameField({ value, onChange, placeholder })` | 小 | S | 2 画面のパッチは数本。`submit` の未接続の守りは意図して両方にあるので触らない | 16 行と 11 行の窓が一致 |
| B13 | amida `hooks/use-amida-sync.ts` | `DraftRequest` の説明が `AmidaAckState` の上に取り残され、別の型の説明に見える | 説明を正しい型の上へ動かす | 小 | S | なし | ファイルを読んだ |

### B1 の API

- 置き場は `web-kit/room`（`usePrefersReducedMotion` と同じ所）。
- `useMediaQuery(query: string): boolean`。`matchMedia` が無ければ false。購読の直後に読み直す。
- `usePrefersReducedMotion()`・`useWideRail()`・`useNarrowStage()` は 1 行の呼び出しとして残す。
- **違う所**: timer の `useIsWide` は `matchMedia` が無いとき `innerWidth` で答えるので寄せない。vote `OpenForm.tsx` は値でなく「境をまたいだ瞬間」が要るので寄せない。

### B2 の API

- 置き場は `invite-ui`。`useCopyText` がここにあり、web-kit は invite-ui に依存できない（`audit-dependency-direction.mjs:133`）。
- `useManualCopy(text: string)` → `{ copy, state, manualOpen }`。
- `ManualCopyField({ label, value, rows, className })` → 読むだけの欄。フォーカスで全文を選ぶ。
- **違う所**: 文言・`rows`（6・8・10）・クラス・ボタンの並び。amida はコピーと CSV の知らせを枠へ渡す。checkin は欄の開閉を部品の外（`useRevealExport`）で回ごとに持つので、`useManualCopy` は使わず `ManualCopyField` だけを使う。
- ボタンと知らせまで含めた大きな部品にはしない。並びが道具ごとに違い、引数が増えるだけになる。

### B3 の API

- 置き場は `web-kit/room`。文言と見た目は呼ぶ側が渡す。
- `InlineConfirm({ openLabel, text, yesLabel, noLabel, disabled?, danger?, returnFocusAfterYes?, classNames, onConfirm })`。
- **違う所**: 「はい」の後のフォーカス（消した後はボタンごと消える画面と、dice のように元へ戻す画面がある）。dice は危険色を使わない。track `ClearControl` は、戻す条件が自前。
- timer の `ConfirmDialog` は別の意匠なので対象外。agenda の `RecentScenarioList`・`SampleMenu`・`ScenarioBuilder` は、複数の確かめを互いに排他にするので対象外。

### B6 の API

- `useToolRoomSync` の戻りに、画面へそのまま渡す共通項目を 1 つの安定した値 `status` として足す。型は `ToolRoomStatus`（`joined`・`notice`・`needsHub`・`departed`・`gone`・`retryNotice`・`call`・`dismissCall`・`takeaway`・`inviteUrl` など）。
- 道具の側は `interface DiceSync extends ToolRoomStatus { …道具の項目だけ }` とし、`{ ...room.status, dice, roll }` を返す。
- **違う所（道具に残す）**: 状態の持ち方と受け取った時刻、失敗の文を下ろす規則、`sending`、`visibilitychange` での取り直し（agenda・track だけ）、roster と topic を持つか。amida は一部の項目を返さないので、最後に確かめる。
- B4 を先に入れると、引数の `texts` が消えて差分が小さくなる。

### B7 の API

- 置き場は `web-kit/room`。
- `RoomGate({ status, roomCode, tool, hasView, backLabel, bannerPlacement, hubPathFor, redirectTo, children })` → 門の画面か `children`。`status` は B6 の `ToolRoomStatus`。
- **違う所**: 参加中の帯の位置（`before-main` は roulette・topic、`after-header` は agenda・checkin・track など）。`TrackDisplay` は玄関へ自動で送らず案内を出すので、使わない。
- 本体の見出し・呼びかけ・失敗の一言は、topic（閉じるボタンなし）と agenda（投影中は隠す）が違うので、門に入れない。
- B6 の後に行う。先にやると引数が 10 個を超える。

### 進める順の案

B1・B4・B5・B8・B13（小さい順）→ B2・B3（記録の画面はここで縮む）→ B6 → B7。B9〜B12 は、その場所を次に触るときでもよい。

## 3. 見たが直さないもの と 理由

- **poker の `useSync.ts` を `useToolRoomSync` に寄せる**: 命令の形（`join-room` に `name` と `token`）、接続がアプリの生存期間で 1 本、再接続の間隔（500ms/5s と 1s/30s）、混雑の待ちの扱いが違う。寄せると通信の形か振る舞いが変わる。
- **`server-message.ts` の `parse*RoomCall`・`parse*TakeawayReceipt`（8 本で同じ字）**: 1 本 12 行ほど。置き場が無い。`room-core` は依存 0（`audit-dependency-direction.mjs:101`）で `@tasuki/protocol` を読めず、web-kit は `room-core` を読めない。依存の規則を緩めるほどの得は無い。メッセージを見分ける順（ADR 0021）も、道具ごとに読める今の形がよい。
- **記録の保存（agenda・checkin・roulette の `storage/records.ts`）**: 並び・ID・上限・合わない項目の扱いが違う。ADR 0015 の #723 の追記が「寄せない」と決めており、前提は変わっていない。
- **記録の一覧の画面を丸ごと共通にする**: 失敗の知らせ方、消した後の読み直し、別タブへの追従、track の非同期の保存が違う。B2・B3 の部品だけを共有する。timer の記録は意匠も別。
- **`download.ts`（amida・dice・track・landing）**: 関数本体は 12 行。landing のコメントが、20 行未満なので寄せないと ADR を引いて記録している。`timezone.ts`（4 本・3 行）も同じ。
- **`router.ts`・`App.tsx`・`main.tsx`**: 経路の解析は `room-core` の `parseRoomRoute` に寄せ済み。残りは道具ごとの行き先で、`redirectTo` は試験の継ぎ目。
- **`vite.config.ts`・`vitest.config.ts`**: ほぼ同じ形だが宣言だけで、変わることがまれ。timer と dice に固有の設定がある。
- **`use-timer-sync.ts`（512 行）**: コメントが半分近くで、既に 5 つへ分割済み。
- **`use-hub-sync.ts`（647 行）**: 作成・呼びかけ・合言葉・持ち帰りの待ちが並ぶ。ただし、届いたエラーをどれに渡すかの判断（416-434 行付近）が 4 つを同時に見る。割るとその判断が散る。パッチは `CreateRoom`・`JoinRoom` と合わせて 30 本。待ちが 5 つ目に増えるときに見直す。
- **`Session.tsx`（607 行）**: `RosterPanel` への同じ引数が 2 か所あるが、大半は並べるだけの描画。分けると約 25 個の引数の受け渡しが増える。
- **大きな CSS（amida 1166・vote 1134・poker 999・roulette 891 行）**: 見出しで節に分かれ、クラスは道具の接頭辞つき。agenda のような分割はできるが、困っている例は見つからなかった。
- **同じ宣言の CSS**: 4 宣言以上の一致は `display: grid; gap; list-style: none` のような並べ方の定型が主。部品にしても名前が増えるだけ。コピー欄の見た目（4 宣言 × 5 か所）は、B2 のときに部品の CSS へ移せるか見る。
- **使われないクラスの候補 3 つ（agenda `dial-plan-number--skipped`・`is-idle`・`is-done`）**: 後ろの 2 つは `is-${…}` と組み立てて使っている。最初の 1 つは試験が実在を確かめている。死んでいない。
- **「死んだ export」の残り**: 値の候補のほとんどは、自分のファイルの中で使うものに `export` が付いているだけ。困りごとは無い。
- **名前のばらつき**: 記録の画面が `RecordsScreen`・`Records`・`History`・`SavedRecords` の 4 通り、URL の値が `history` と `saved` の 2 通り。poker と timer の一部のフックは camelCase のファイル名。探しにくいが、URL は互換が要り、改名はパッチを壊す。B3 で触るときに画面の名前だけ揃えるのは可。

## 4. 見られなかった範囲

- 実画面と振る舞いは確かめていない。B1 の取りこぼしはコードから読み取ったもので、再現していない。
- B6・B7 の型と引数は案で、型検査を通していない。
- パッチが実際に当たらなくなるかは、流して確かめていない。
- 全文を読んでいないもの: agenda・track のルーム画面の後半、roulette のルーム画面の一部、dice の `stage/`、landing の `site/`、大きな CSS の中身（見出しと計測だけ）、`packages/ui` の各部品。部品層の使い残しは、使われないトークンと同じ宣言の計測でしか見ていない。
- 型だけの死んだ export は、計測で 188 件出たが 1 件ずつは見ていない（リポジトリ全体の数で、担当外を含みうる）。
