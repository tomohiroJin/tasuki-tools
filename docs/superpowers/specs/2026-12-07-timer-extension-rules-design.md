# TDD Mob Pro Timer の「時間を足す」とルール（#742）設計・実装計画

> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書き、置き換えた古い節の末尾に改定の印を足す（`docs/guides/design-doc-revision.md`）。

- **日付**: 2026-12-07
- **関連**: [#742](https://github.com/tomohiroJin/tasuki-tools/issues/742) /
  ADR [`docs/timer/adr/0012`](../../timer/adr/0012-extension-rules-and-overtime.md)（Proposed。採択は利用者） /
  [`docs/timer/adr/0002`](../../timer/adr/0002-decider-pure-domain.md) の追記（#660。設定を集約へ写す先例） /
  [`docs/timer/adr/0003`](../../timer/adr/0003-server-authoritative-clock.md)（サーバー権威の時計） /
  [`docs/timer/adr/0011`](../../timer/adr/0011-timer-break-in-aggregate.md)（休憩を集約に置いた先例）
- **変異 ID の帯**: 4150〜4229（2026-12-07 に引いた最大は 4056。帯は段ごとに分ける: 段 1 が 4150〜4189・段 2 が 4190〜4204・段 3 が 4205〜4229）
- **枝**: `feature/742-timer-extension`（main `55ce9ca9` から切った）

## 1. 何を作るか

持ち時間が切れそうなときに「キリのいいところまで」時間を足す操作と、足し方をチームが会の前に選ぶルールを、TDD Mob Pro Timer に足す。
ルールは 4 つで、ロビーで誰でも選べ、セッション中は全員の画面に出る。まとめ（完了記録と Markdown）に、足した回数と合計を残す。

### 1.1 いまの実態（2026-12-07 に読んで確かめた）

| 項目 | 実態 | 確かめた場所 |
|---|---|---|
| 交代の間隔 | 3・5・7・10・15 分 | `packages/timer-core/src/aggregate.ts` の `VALID_INTERVAL_MINUTES` |
| 時間切れの交代 | 同期サーバーの予約が `autoSwitch` を呼び、`advanceDriver` で必ず交代する。運転者の不在の繰り上げ（`advanceForAbsence`）も同じ `autoSwitch` | `apps/tasuki-sync/src/application/scheduler-sync.ts`・`handlers.ts` |
| 予約 | 走っていて完成でなければ、残りの秒で予約する（コマンドのたびに `reconcileSchedule`） | `scheduler-sync.ts`・`handlers.ts` |
| `RESTART` | 走行中・一時停止中・停止中のどれでも受け、満タンで走り直す。誰でも何回でも押せる | `decide.ts` の `decideSessionAct` |
| `decide` が見るもの | 集約（`session`・`clock`）と命令と `now` だけ。設定（`TimerState.config`）は見ない | `decide.ts` |
| 設定の変更 | セッション中は `CONFIG_LOCKED_IN_SESSION` で断る | `apps/tasuki-sync/src/application/room-commands/preconditions.ts` |
| 時計の止め方 | `freezeRunningClock` は残りを `Math.max(0, …)` で焼き付け、0 を過ぎた分は捨てる | `evolve.ts` |
| 画面の残り | `displayRemainingSeconds` が残りを交代間隔で抑える | `apps/timer-web/src/ui/session-view.ts` |
| 完了記録 | 同期サーバーが `buildCompletionRecord` で作り、snapshot の `sessionRecords` で配る。端末は IndexedDB に保存し、読むとき `normalizeStoredRecord` が知らない項目を落とす | `records.ts`・`apply-room-level-event.ts`・`apps/timer-web/src/records/stored-record.ts` |
| wire の受け方 | `RoomSchema` は非 strict の `v.object`。知らない項目は出力に残らない | `schemas.ts` |
| 操作の帯 | セッションの帯は 3〜4 つ（時間リセット・スキップ・（休憩する）・一時停止／再開）。部品の帯は 4 つまで | `Session.tsx`・`packages/ui/README.md` |

## 2. 決め

まとめ役の決め（2026-12-07。利用者は「判断はまとめ役に任せる」と指示した）を写し、細目を足す。

| # | まとめ役の決め | この設計で足した細目 |
|---|---|---|
| 1 | 既定は「自由」。項目が無い古いルーム・古い画面も「自由」として読む | 既定の方針は `{ kind: "free", minutes: 1, perTurn: 1 }`（`perTurn` は「自由」では読まない） |
| 2 | 型は 禁止・上限つき・交代を待つ・自由。1 回の長さは 1・2・3 分。上限つきの回数は 1 人の番で 1・2・3 回（会全体の回数は持たない）。「自由」の長さも 1・2・3 分（既定 1 分） | 型の識別子は `forbid`・`limited`・`wait`・`free`。画面の名前は §7（「延」「禁」「限」「超」が書体の base 層に無いため言い換える） |
| 3 | 「禁止」は RESTART も断る。一時停止は残す。「上限つき」も RESTART を断る。「交代を待つ」「自由」は RESTART をいまのまま許す | 全体の「最初から」（`session.reset`）はどのルールでも止めない（全員の回数ごと戻す別の操作） |
| 4 | ルールはロビーでだけ変えられる。誰でも変えられる（#660 と同じ）。セッション中はいまのルールを全員に見せる | ロビーの欄は詳細設定の外（交代間隔の下）に置く。チームの約束として開始前に全員の目に入れる |
| 5 | 延長は誰でも押せる | 押した人は記録しない（「誰の番で」を残す） |
| 6 | 「交代を待つ」の超過は次の人の持ち時間から引かない。2 分を過ぎたら目立たせる（色だけに頼らない）。超過の間も一時停止できる | 過ぎた時間は時計の任意の項目に持ち、一時停止・休憩・再接続をまたいで保つ（§3.3） |
| 7 | 新しいコマンドとイベント。ルールは `TimerConfig` に任意の項目。判定は `decide`。wire の項目は任意。配る順は同期サーバーが先。延長の操作は残り 60 秒を切ったら出す（「上限つき」と「自由」） | 命令は `session.extend`（`driverId` つき）、イベントは `DriverTimeExtended`。ルールは集約へ写す（ADR 0012 決定 1）。「60 秒」は画面の決まりで、サーバーは秒で断らない（ADR 0012 決定 9・§13 の相談 1） |
| 8 | ミニ表示（#736）は対象外 | — |
| — | まとめに延長の回数と合計。古い記録を読んでも壊れない | 「交代を待つ」で過ぎた時間の合計も残す（§13 の相談 2） |
| — | 決定は `docs/timer/adr/` に Proposed で書く | 新しい ADR 0012 にした（休憩の ADR 0011 と同じく、状態を集約に置く決定の単位） |

## 3. 状態機械

### 3.1 持つもの

```ts
// packages/timer-core/src/extension.ts（新規）
export const EXTENSION_KINDS = ["forbid", "limited", "wait", "free"] as const;
export type ExtensionKind = (typeof EXTENSION_KINDS)[number];
export const EXTENSION_MINUTES = [1, 2, 3] as const;
export const EXTENSION_PER_TURN = [1, 2, 3] as const;
/** 足す操作を出す残りの秒（画面の決まり。サーバーは使わない） */
export const EXTEND_WINDOW_SECONDS = 60;
/** 「交代を待つ」で過ぎた時間を目立たせる秒 */
export const OVERTIME_ALERT_SECONDS = 120;

export interface ExtensionPolicy {
  kind: ExtensionKind;
  /** 1 回に足す分。forbid・wait では読まない */
  minutes: number;
  /** 1 人の番で足せる回数。limited だけが読む */
  perTurn: number;
}
export const DEFAULT_EXTENSION_POLICY: ExtensionPolicy = { kind: "free", minutes: 1, perTurn: 1 };

/** 席ごとの積み上げ（席の識別子で持つ。並べ替え・外すで揃え直さない） */
export interface ExtensionTally { id: string; count: number; seconds: number; overtimeSeconds: number }

export interface ExtensionState {
  /** 設定 `TimerConfig.extension` の写し。作成・ConfigSet・SessionReset だけが書く */
  policy: ExtensionPolicy;
  /** いまの番で足した回数・秒。交代の切れ目で 0 に戻す */
  usedThisTurn: number;
  secondsThisTurn: number;
  tally: readonly ExtensionTally[];
}
```

- `TimerConfig.extension?: ExtensionPolicy`（任意）。`SessionState.extension: ExtensionState`（必須。#660 の `randomRotation` と同じく必須にして、写し忘れを型で止める）
- `ServerClock.overtimeSecondsAtAnchor?: number`（任意。無ければ 0）
- 導く関数（純粋）: `extensionPolicyOf(config)`・`isValidExtensionPolicy(p)`・`allowsExtend(p)`（limited・free）・`allowsRestart(p)`（wait・free）・
  `switchesAtTimeUp(p)`（wait 以外）・`overtimeSeconds(clock, now, offset = 0)`・`extendsLeftThisTurn(state)`（limited なら `perTurn - usedThisTurn`、free なら `Infinity`、他は 0）

`overtimeSeconds` の定義:

```
base = clock.overtimeSecondsAtAnchor ?? 0
走っていない → base
走っている   → base + max(0, (now + offset − anchorServerTime) / 1000 − secondsLeftAtAnchor)
```

### 3.2 状態とイベントの表

「番の状態」は集約から導く（新しい状態の値は持たない）。`R` は `secondsLeft(clock, now)`、`O` は `overtimeSeconds(clock, now)`。

| 番の状態 | 条件 |
|---|---|
| 走行 | `clock.running && R > 0` |
| 一時停止 | `session.isPaused`（`R` と `O` は止めた値） |
| 時間切れ（交代を待つ） | `clock.running && R = 0 && policy.kind = wait`。`O` が増える |
| 休憩 | `session.break.since !== null`（時計は止まる・既存） |
| 開始前・完成後 | 上のどれでもない（時計が止まり、一時停止でない） |

| イベント | 時計 | `session.extension` | 走り方の変化 |
|---|---|---|---|
| `DriverTimeExtended`（新） | 走行中: `anchorServerTime = now`・`secondsLeftAtAnchor = R + 秒`・`overtimeSecondsAtAnchor = 0`。止まっていれば `secondsLeftAtAnchor += 秒`・`overtimeSecondsAtAnchor = 0`。**`accumulatedElapsedMs`・`runningSince` は触らない** | `usedThisTurn + 1`・`secondsThisTurn + 秒`・`tally[driverId]` の `count + 1`・`seconds + 秒` | 予約は次のコマンドの `reconcileSchedule` が延びた残りで置き直す |
| `DriverSwitched`（交代・指名・時間切れ・繰り上げ・同じ人のままの再アンカー） | 既存の再アンカーに `overtimeSecondsAtAnchor = 0` を足す | 番を閉じる（下の「番を閉じる」） | 既存どおり |
| `MemberRemoved`（運転中の人を外した） | 「交代を待つ」で**残りが 0 以下**（過ぎている）なら、続く運転者は交代と同じく満タンの持ち時間から始める（アンカーを置き直し・`secondsLeftAtAnchor = intervalSeconds`・`overtimeSecondsAtAnchor` を外す。一時停止中なら止めたまま満タンにする。稼働の累計・`runningSince` は触らない）。残りがあるときは既存どおり触らない（残りを引き継ぐ） | 番を閉じる。**残りを引き継ぐときは `secondsThisTurn` も引き継ぐ**（画面の残りの上限と合わせる。`usedThisTurn` は 0 に戻す） | 既存どおり（「交代を待つ」には予約が無い） |
| `DriverTimerReset`（RESTART） | 既存の満タン再アンカーに `overtimeSecondsAtAnchor = 0` | `secondsThisTurn` を 0 に戻す（満タンからやり直すので、足した秒は残さない）。`usedThisTurn`・`tally` は戻さない（記録は事実のまま）。「交代を待つ」で過ぎていた分は、消す前に運転者の `tally.overtimeSeconds` に足す（交代と同じ積み方。足さないと記録から消える） | 既存どおり |
| `SessionPaused`・`BreakStarted` | `freezeRunningClock` が `overtimeSecondsAtAnchor = O(now)` を焼き付ける | 変えない | 既存どおり |
| `SessionCompleted`・`SessionAborted`・ロビーへの `PhaseSet` | 同じく焼き付ける | 変えない | **一時停止（`isPaused`）も解く**（残すと、止まった時計が「一時停止」に見えて、終わったあとの `session.extend` が通り積み上げに入る。`PhaseConflict` で断る） |
| `SessionResumed`・`BreakEnded` | 既存どおり（`overtimeSecondsAtAnchor` は保つので、過ぎた時間は続きから数える） | 変えない | 既存どおり |
| `SessionStarted` | 既存どおり（開始は残り・回数を畳まない。`session-start.ts`） | 変えない | 既存どおり |
| `SessionReset` | 新しい時計（項目なし＝0） | `policy` は引き継ぎ、ほかは初期値 | 既存どおり |
| `ConfigSet` | 既存どおり | `config.extension` があれば `policy` を書き換える | — |

**番を閉じる**: `policy.kind = wait` なら、閉じる時点の `O`（`DriverSwitched` は適用前の時計から、`MemberRemoved` は同じく適用前）を
出ていく人の `tally.overtimeSeconds` に足す（足す部分は `settleOvertime(agg, now)`。時間リセットも同じ関数を通す）。
どのルールでも `usedThisTurn` と `secondsThisTurn` を 0 に戻す（ただし `MemberRemoved` で残りを引き継ぐときは `secondsThisTurn` を残す）。`MemberRemoved` で「交代を待つ」が時間切れ（残り 0 以下）なら、
時計を満タンで数え直す。1 つの関数 `closeTurn(agg, now)` にする。

### 3.3 サーバーの時計・予約・再接続・一時停止との組み合わせ

- **予約**: `reconcileSchedule` は `switchesAtTimeUp(session.extension.policy)` が偽（`wait`）なら予約を外す。`autoSwitch` 本体は変えないので、
  運転者が不在になったときの繰り上げ（`advanceForAbsence`）は「交代を待つ」でも働く
- **足したあとの予約**: `session.extend` もほかのコマンドと同じく `handlers.ts` の末尾で `reconcileSchedule` を通るので、延びた残りで予約し直す
- **行き違い**: 時間切れの交代が先に起きてから `session.extend` が届くと、`driverId` がいまの運転者と違うので `ExtensionTurnChanged` で断る。
  次の人の番を延ばさない。1 人の輪で同じ人に戻ったときは延びるが、満タンの番に 1 分足すだけで害は無い
- **休憩の判定**: 足す操作は `accumulatedElapsedMs` を変えないので、`maybeBreakAfterSwitch` の「交代の切れ目」に入らない（足すたびに休憩が来ない）
- **一時停止**: 「交代を待つ」で過ぎている間も一時停止できる（`PAUSE` は `clock.running && !isPaused` だけを見る）。止めると過ぎた時間を焼き付け、
  再開すると続きから数える。一時停止中・残り 1 分を切っているなら足す操作も通る（「上限つき」「自由」）
- **休憩**: 休憩中は `session.extend` を `OnBreak` で断る（`decide` の冒頭の一覧に足す）。休憩は時計を止めるので過ぎた時間も止まる
- **再接続**: 状態はすべて snapshot に載る（`config.extension`・`session.extension`・`clock.overtimeSecondsAtAnchor`）。画面は残りも過ぎた時間も時計から導くので、
  入り直した人も同じ値を見る。足した知らせ（§4 の R10）は、画面が前の snapshot と比べて出すので、入り直した直後には出さない
- **時計の補正**: 画面は `clockOffset` で補正した時刻で `secondsLeft`・`overtimeSeconds` を導く（既存の `secondsLeft` と同じ）

### 3.4 配布の窓

`deploy.sh timer` は同期サーバーと timer の画面を 1 コマンドで配る（内側では画面の転送が先・再起動が後。`deploy/timer/NOTES.md`）。再起動でルームは消える。

| 画面 | 同期サーバー | 起きること |
|---|---|---|
| 古い | 新しい | 古い画面は `config.extension`・`session.extension`・`clock.overtimeSecondsAtAnchor`・記録の `extension` を読み捨てる（非 strict）。ルールの欄も足す操作も無い。新しい画面の人が「交代を待つ」にしたルームでは、古い画面は 0:00 で止まって見え、「スキップ」で交代できる。足した直後の古い画面は、残りを交代間隔で抑えて出す。古い画面の「時間リセット」は「足さない」「回数を決めて足す」では断られ、文言の表に無いコードなので既定の文言（「操作を完了できませんでした」）が出る |
| 新しい | 古い | 古いサーバーの snapshot に `session.extension` が無いので、画面はルールの欄も足す操作も出さない（ADR 0012 決定 8）。古いサーバーは `config.set` の `extension` を捨て、`session.extend` を `INVALID_COMMAND` で返す（画面からは送らない）。再起動までの数十秒だけ |

## 4. 振る舞い（EARS）

- **R1** 新しいルームを作ったとき、システムは時間切れのルールを「自由に足す（1 回 1 分）」にすること。設定に項目が無いルームも同じに読むこと
- **R2** ロビーで参加者がルールを選んだとき、システムはルームの全員のロビーに同じルールを出すこと
- **R3** セッション中に `config.set` が届いたとき、システムはルールを変えずに断ること（既存の `CONFIG_LOCKED_IN_SESSION`）
- **R4** セッション中、システムは全員の画面にいまのルール（名前と、足す長さ・回数）を出すこと
- **R5** ルールが「回数を決めて足す」か「自由に足す」で、残り時間が 60 秒を切ったとき、システムは全員の画面に「+N 分」の操作を出すこと。「回数を決めて足す」では、この番であと何回足せるかを添えること
- **R6** ルールが「足さない」か「交代を待つ」のとき、システムは足す操作を出さないこと
- **R7** 参加者が足す操作を押したとき、システムはサーバーでルール・番・回数を確かめ、通れば全員の残り時間を同じだけ延ばすこと。交代回数・稼働の累計・運転者は変えないこと
- **R8** 「回数を決めて足す」でこの番の回数を使い切っているとき、システムは断り、「この番で足せる回数を使い切りました。」を示すこと。画面は使い切った番では操作を出さず「この番の分は使い切りました」を出すこと
- **R9** 足す命令が届く前に番が変わっていたとき、システムは断り、「時間を足せる番が変わりました。」を示すこと
- **R10** 時間が足されたとき、システムは全員の画面に「〈運転者〉の番に N 分足しました」を表示と読み上げ（`aria-live="polite"`）で知らせ、個人の通知の設定が入なら短い音を鳴らすこと。動きを減らす設定では表示の動きを省くこと
- **R11** ルールが「足さない」か「回数を決めて足す」のとき、システムは「時間リセット」を断り、画面ではそのボタンを押せない状態にして「このルールでは時間リセットは使えません」を添えること。一時停止はどのルールでも残すこと
- **R12** ルールが「交代を待つ」で時間が切れたとき、システムは自動で交代せず、過ぎた時間を全員に見せ、「交代を待っています」と交代の操作を出すこと。運転者が不在になったときの繰り上げは今までどおり働くこと
- **R13** 「交代を待つ」で過ぎた時間が 2 分を超えたとき、システムは表示を目立たせ、「2分を過ぎました」の字と印を添え、読み上げること（色だけに頼らない）
- **R14** 「交代を待つ」で時間を過ぎている間に一時停止したとき、システムは過ぎた時間を止め、再開すると続きから数えること。交代しても、過ぎた時間を次の人の持ち時間から引かないこと
- **R15** 時間が足されたあと、システムは残り時間の円とその数字を、交代間隔ではなく「交代間隔＋この番で足した時間」を上限に出すこと
- **R16** 完成したとき、システムは記録にルール・席ごとの足した回数・足した時間の合計・「交代を待つ」で過ぎた時間の合計を残すこと。Markdown とまとめの画面に出すこと
- **R17** 項目の無い古い記録（端末の保存・サーバーの記録）を読んだとき、システムは壊れず、足した回数の行を出さないこと
- **R18** 同期サーバーが `session.extension` を配らないとき（古いサーバー）、システムはルールの欄も足す操作も出さないこと
- **R19** ルールが「交代を待つ」で、画面が開いたまま時計が走って残りが 0 を跨いだとき、システムは交代の知らせと同じ手段（音・振動・OS 通知。個人の通知の設定に従う）で 1 回だけ知らせること。全画面の演出は出さない（交代していない）。入り直した直後・すでに過ぎている状態で開いた画面・一時停止中は鳴らさない（レビューで足した）。
  一時停止から再開しても（休憩から戻っても）鳴らし直さない: 再開の snapshot の最初の描画は画面の時計（`now`）がまだ古く、帯が 1 描画だけ消える。
  帯が消えたと数えるのは、サーバーの時計の事実（`secondsLeftAtAnchor > 0`＝交代・時間リセット・足した）が残りを示したときだけにする（`useExtensionAlert` の `clockHasTime`）。残りが戻った後にもう一度時間切れになれば、もう一度鳴る
- **R20** 「+N 分」を押したあと、システムは次の snapshot（足した回数・番の変化）か 3 秒たつまで、ボタンを押せなくすること（連打で 2 回分足されない。レビューで足した）
- **R21** 完成・中断・ロビーへの戻りのあと、システムは一時停止も解き、`session.extend` を断ること。時間リセットは、この番に足した秒を 0 に戻し、「交代を待つ」で過ぎていた分は記録に残すこと。「交代を待つ」で時間切れのまま運転中の人が外れたときは、続く運転者を満タンの持ち時間で始めること（レビューで足した）

## 5. wire の差分と配る順

足す項目はすべて任意。**配る順は同期サーバーが先**（`deploy.sh timer` の 1 コマンド。env・Caddy の変更は無い）。

| 置き場 | 足すもの | スキーマの形 |
|---|---|---|
| 設定（`SessionConfigSchema`。`room.create`・`config.set`・snapshot が通る） | `extension?` | `v.optional(v.pipe(v.object({ kind: v.picklist(EXTENSION_KINDS), minutes: v.pipe(v.number(), v.integer()), perTurn: v.pipe(v.number(), v.integer()) }), v.check(isValidExtensionPolicy)))`。`minutes` は `EXTENSION_MINUTES`、`perTurn` は `EXTENSION_PER_TURN` の値だけ（どの型でも検証する。読まない型でも値の範囲は守る） |
| 命令（`CommandSchema`） | `session.extend` | `v.object({ command: v.literal("session.extend"), driverId: participantId })` |
| snapshot の `session` | `extension?` | `v.optional(v.object({ usedThisTurn: 整数≥0, secondsThisTurn: 整数≥0, totalCount: 整数≥0, totalSeconds: 整数≥0 }))`。DTO は集約の `policy`・`tally` を載せない（明示列挙。設定は `config.extension` が運ぶ） |
| snapshot の `clock` | `overtimeSecondsAtAnchor?` | `v.optional(v.pipe(v.number(), v.minValue(0)))`。DTO は `clock: timer.clock` をそのまま渡すので、集約に足せば載る |
| 完了記録（`CompletionRecordSchema`） | `extension?` | `v.optional(v.object({ policy: 設定と同じ, counts: v.array(整数≥0), totalCount: 整数≥0, totalSeconds: 数≥0, overtimeSeconds: 数≥0 }))`。`counts` は `members` と同じ順・同じ長さ |
| エラーのコード | `ExtensionNotAllowed`・`ExtensionLimitReached`・`ExtensionTurnChanged`・`RestartNotAllowed` | `DomainError` の `type`（そのまま `code` で送る）。文言は §7 |

台帳（`apps/tasuki-sync/src/application/timer-snapshot-dto.ts` の冒頭）に「#742 で wire が変わった点」として 15〜17 を足す。
`deploy/timer/NOTES.md` に「#742 を配布するときの順」の節を足す（§3.4 の表を写す）。

## 6. 作り（層ごと）

| 層 | ファイル | 置くもの |
|---|---|---|
| ドメイン（純粋） | `packages/timer-core/src/extension.ts`（新規） | §3.1 の定数・型・導く関数・`closeTurn`・`applyExtension`（`DriverTimeExtended` の適用）・`extensionRecordOf`（記録の `extension` を組む） |
| | `aggregate.ts` | `TimerConfig.extension?`・`SessionState.extension`・`ServerClock.overtimeSecondsAtAnchor?`・`CompletionRecord.extension?` の型。`initialAggregate` が写し、`initialAggregateInSeconds` が第 3 引数（方針・既定は `DEFAULT_EXTENSION_POLICY`）を受ける。**差し込みは型の行と 2 つの関数の数行だけ**（既存の変異パッチ 20 本が当たるファイル） |
| | `events.ts` | `DriverTimeExtended { driverId; seconds; now }` |
| | `decide.ts` | 命令 `session.extend` の分岐（判定は `extension.ts` の `decideExtend` に置き、ここは 1 行で呼ぶ）・冒頭の休憩の一覧に足す・`RESTART` の分岐で `allowsRestart` を見る・`decideConfigSet` の `validatedPartial` に `extension` を足す |
| | `evolve.ts` | `freezeRunningClock` が過ぎた時間を焼き付ける・`DriverTimeExtended` の case・`evolveDriverSwitched`・`evolveDriverTimerReset` の時計に `overtimeSecondsAtAnchor: 0`・番を閉じる（`DriverSwitched`・運転中の人の `MemberRemoved`）・`SessionReset` が方針を引き継ぐ・`evolveConfigSet` が方針を写す |
| | `records.ts` | `RecordSource.session` に `extension?` と席の識別子を受ける口を足し、`extensionRecordOf` を呼ぶ |
| | `errors.ts`・`error-messages.ts` | 4 つのエラーと文言 |
| | `schemas.ts`・`wire.ts`・`index.ts` | §5 のスキーマ・wire の型・公開記号（`extension.ts` の定数・型・`overtimeSeconds`・`EXTEND_WINDOW_SECONDS` ほか） |
| 同期サーバー（アプリ） | `build-domain-command.ts` | `session.extend` → `{ command: "session.extend", driverId }` |
| | `scheduler-sync.ts` | `reconcileSchedule` が `switchesAtTimeUp` を見る（1 行の条件） |
| | `timer-snapshot-dto.ts` | `session.extension` の明示列挙・台帳 15〜17 |
| | `apply-room-level-event.ts` | `SessionCompleted` の記録に `extension` が入る（`records.ts` の口へ席の識別子を渡す）。`DriverTimeExtended` はルームの層では何もしない |
| | `deploy/timer/NOTES.md` | 配る順の節 |
| 画面 | `apps/timer-web/src/ui/extension-view.ts`（新規） | 純粋関数: 操作を出すか・あと何回か・残りの上限・過ぎた時間の段（ふつう・2 分超え）・ルールの 1 行の文・知らせの文 |
| | `apps/timer-web/src/ui/extension-text.ts`（新規） | §7 の文言（`random-rotation-text.ts` と同じ置き方） |
| | `apps/timer-web/src/ui/components/ExtensionSettings.tsx`（新規） | ロビーのルールの欄（型 → 長さ → 回数の 3 段。`BreakSettings` と同じ部品のクラス） |
| | `apps/timer-web/src/ui/components/ExtensionStatus.tsx`（新規） | セッションのルールの 1 行・「+N 分」の操作・使い切りの字・過ぎた時間の帯と「交代する」・知らせの `aria-live` |
| | `apps/timer-web/src/ui/use-extension-alert.ts`（新規） | `totalCount` の増加（同じ運転者のまま）を見て知らせを出す・音・過ぎた時間の 0 → 正・2 分超えの読み上げ・「交代を待つ」で時間切れを跨いだ瞬間の音・振動・OS 通知（R19） |
| | `Session.tsx` | `ExtensionStatus` を円の下に 1 つ置く・`displayRemainingSeconds` に足した秒を渡す・時間リセットの `disabled` と添え書き。**数行の差し込みに留める** |
| | `session-view.ts` | `displayRemainingSeconds(interval, left, extraSeconds = 0)`・`progressPercent` の分母も同じ上限 |
| | `SessionConfigPanel.tsx`・`Lobby.tsx` | 交代間隔の下に `ExtensionSettings` を置く。`session.extension` が無ければ出さない（`extensionSupported` の印を Lobby から渡す） |
| | `sync/commands.ts`・`sync/timer-actions.ts`・`App.tsx` | `extendTime(driverId)` を送る口 |
| | `records/stored-record.ts`・`records/record-markdown.ts`・`ui/Summary.tsx` | 記録の `extension` を保つ・Markdown の行・まとめの行 |
| E2E | `e2e/specs/timer-extension.spec.ts`（新規） | §9 |

足す操作の置き場は**操作の帯（`.ui-actions--dock`）ではない**。帯は 4 つまで（`packages/ui/README.md`）で、休憩のあるルームではもう 4 つある。円の下の行に置く。

## 7. 文言（書体の base 層で測った）

2026-12-07 に `packages/test-css/src/font-base.mjs` の `outsideBase` で測った。**「延」「禁」「限」「超」「守」「誰」は base 層に無い**ので使わない。
下の文言はすべて base 層に収まる（`extension-copy-fits-font-base.test.ts` で固定する）。

**2026-12-08 の改定: 書体の base 層に「延・禁・限・超・誰」を足して（`packages/ui/README.md` の「足した字の記録」）、言い換えを本来の言葉へ戻した。** 下の表は言い換えていた当時の記録で、消さない。戻した言葉は次のとおり。戻し方は 2 種類ある。

**A. 記録に対がある語**（設計・まとめ役の決めの本文に元の語があり、それを言い換えていた。元の語へ戻しただけ）:

| 元の語 | 当時の言い換え | 戻した言葉 |
|---|---|---|
| 禁止 | 足さない | 禁止 |
| 上限つき | 回数を決めて足す | 上限つき |
| 自由 | 自由に足す | 自由 |
| 延長 | 時間を足す・足せる・足した | 延長・延長できる |
| 超過 | 時間を過ぎる・過ぎた時間 | 超過（超過しています〔幅 390 で 1 行に収めるため「時間を」を外した。レビュー 2 回目〕 ／ 2分を超過しました ／ 時間を超過しました。交代を待っています） |
| 延長の回数 | 時間を足した回数 | 延長の回数（まとめ・Markdown） |

**B. 今回新しく作った文**（元の文は記録に無い。A の語で組み直した。「延長のルール」など、元の言葉に近いが文として確かめた対は無い）:

| 用途 | 当時の言い換え | 戻して作った文 |
|---|---|---|
| 欄の見出し・Markdown の行の頭 | 時間切れのルール | 延長のルール |
| 型の添え書き | 決めた回数まで、時間を足せます ／ 交代を押すまで待ちます ／ 何回でも時間を足せます | 決めた回数まで延長できます ／ 誰かが交代を押すまで待ちます ／ 何回でも延長できます |
| 長さ・回数の見出し | 1回に足す時間 ／ 1人の番で足せる回数 | 1回の延長の長さ ／ 1人の番での延長の回数 |
| 足す操作の読み上げ名・知らせ | 時間を1分足す ／ 〈名前〉の番に1分足しました | 1分延長する ／ 〈名前〉の番を1分延長しました |
| 使い切り | この番の分は使い切りました | この番の延長は使い切りました |
| エラー | このルールでは時間を足せません ／ この番で足せる回数を使い切りました ／ 時間を足せる番が変わりました | このルールでは延長できません ／ この番で延長できる回数を使い切りました ／ 延長できる番が変わりました |
| まとめ・Markdown | 交代待ちで過ぎた時間 ／ 足した回数1回 | 交代待ちの超過時間 ／ 延長1回 |

**注（事実の訂正）**: 当時の「時間切れのルール」は、base 層の字だけで書けていた。言い換えというより別の言い方で、元の「延長のルール」に対の記録は無い（B に入れた）。
「守」は、戻した文言のどこにも使わないので足していない。

| 用途 | 文言 |
|---|---|
| 欄の見出し | 時間切れのルール |
| 型 | 足さない ／ 回数を決めて足す ／ 交代を待つ ／ 自由に足す |
| 型の添え書き | 足さない: 「時間切れで必ず交代します。時間リセットも使えません。」／ 回数を決めて足す: 「決めた回数まで、時間を足せます。時間リセットは使えません。」／ 交代を待つ: 「時間切れでも自動で交代せず、交代を押すまで待ちます。」／ 自由に足す: 「残り1分を切ると、何回でも時間を足せます。」 |
| 長さ・回数の見出し | 1回に足す時間（1分・2分・3分）／ 1人の番で足せる回数（1回・2回・3回） |
| セッションのルールの 1 行 | 「時間切れのルール：回数を決めて足す（1回1分・1人の番で1回まで）」の形 |
| 足す操作 | 「+1 分」（agenda の「+1 分」と同じ形）。読み上げ名は「時間を1分足す」。添え字「この番であと1回」 |
| 使い切り | この番の分は使い切りました |
| 知らせ | 〈名前〉の番に1分足しました |
| 過ぎた時間 | 時間を過ぎています（+1:23）／ 交代を待っています ／ 交代する ／ 2分を過ぎました |
| 時間リセットの添え書き | このルールでは時間リセットは使えません |
| エラー | `ExtensionNotAllowed`: このルールでは時間を足せません。／ `ExtensionLimitReached`: この番で足せる回数を使い切りました。／ `ExtensionTurnChanged`: 時間を足せる番が変わりました。／ `RestartNotAllowed`: このルールでは時間リセットは使えません。 |
| まとめ・Markdown | 時間切れのルール：…／ 時間を足した回数：3回（合計3分）／ 交代待ちで過ぎた時間：4分10秒 ／ 参加者の行は「（担当2回・足した回数1回）」（足した回数が 1 以上の人だけ） |

## 8. 実装計画

> **For agentic workers:** 実装役（Sonnet）は段ごとに上から順に進める。各 Task は「試験を書く → 赤を見る → 実装 → 緑 → コミット」。
> 段の終わりで、その段の検査がすべて緑になり、次の段の人がそのまま始められる状態にする。段の間で枝は同じ（`feature/742-timer-extension`）。

### 8.1 Constitution Check

憲法（[`docs/constitution.md`](../../constitution.md) v2.1.4）のコンプライアンスゲート。

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 各 Task を Red → Green で書く。ドメインは例示と性質テスト（fast-check）を先に置く |
| II. 技術選定は ADR を通す | 該当なし | 新しい依存を足さない。設計の決定は ADR 0012（Proposed）に書き、採択は利用者 |
| III. 揮発インメモリと単純運用 | 通過 | 状態は集約に足すだけでメモリの外へ出さない。完了記録は既存どおり端末に保存する |
| IV. 境界の型安全 | 通過 | 新しい命令・設定・snapshot・記録はすべて valibot で受け、方針の値の範囲は `v.check` で見る。`decide` は `Result` |
| V. 実画面検証 | 通過 | 段 3 で E2E（Caddy 越し・2 人）と実画面の確認（320px・動きを減らす設定）を行う |
| VI. 依存は内向き | 通過 | 判定は `timer-core` の純粋関数。同期サーバーは予約の 1 行と DTO だけ、画面は導く関数を呼ぶだけ |
| VII. 検査は壊して確かめる | 通過 | 各段で変異を足し `--id` で検出を確かめる（§8.6）。既存の変異パッチの当たりを段ごとに確かめる |
| VIII. 記録が正本 | 通過 | 決定は ADR 0012、細目と窓はこの設計、配る順は `deploy/timer/NOTES.md`、wire の差分は DTO の台帳 |
| IX. 小さく回す | 通過 | ISSUE 1 本・PR 1 本・段 3 つ（段ごとに緑）。配布は利用者がまとめて行う |
| X. 抽象は実需で | 通過 | 新しい部品は timer の中だけに置く。共通の部品にしない（agenda の延長と形は似るが、合わせて抽象にしない） |
| XI. 秘密と個人情報を持ち込まない | 該当なし | 新しく扱う個人の情報は無い（記録の名前は既存の `members`。押した人は記録しない） |

**逸脱なし。** Complexity Tracking での正当化を要する項目はない。

### 8.2 全体の決まり（全段）

- 検査の前に `PATH=/home/vscode/.local/node-v26.13.1-linux-x64/bin:$PATH` を付ける。作業ツリーでは `pnpm -C /home/vscode/wt/742/<パッケージ> …`
- Bash は 1 呼び出しに 1 操作（`AGENTS.md`「コマンドの書き方」）
- 既存の大きなファイル（`aggregate.ts`・`decide.ts`・`evolve.ts`・`Session.tsx`・`record-markdown.ts`）への差し込みは最小にし、判定と部品は新しいファイルに置く。整形し直さない
- **ファイルを直したら、そのファイルを壊す既存の変異パッチが当たるかを `git apply --check scripts/mutations/<パッチ>` で確かめる**（§11 の一覧）。当たらなければ作り直す（`docs/guides/procedures/mutations.md` の「作り直す」）。作り直しは同じ段のコミットに入れる
- 変異の宣言は pkg ごとのファイル（`scripts/lib/mutation-declarations/packages-timer-core.mjs`・`apps-tasuki-sync.mjs`・`apps-timer-web.mjs`）の末尾に足す。宣言を触ったら `node --test scripts/mutation-check.test.mjs` を流す
- テスト名に番号を入れない（SC029）。前提の失敗はビルダーが throw する（`docs/adr/0006`）
- 画面の文言は §7 の表から取り、表に無い字を足すときは `outsideBase` で測る
- `pnpm install`・dev サーバー・E2E・`check:fast`・`check:full`・変異の全件は実装役が流さない（まとめ役が流す）
- コミットの題は英語の Conventional Commits・本文は日本語。末尾にまとめ役が指定する Co-Authored-By の行

### 8.3 段 1 中核（`packages/timer-core`）— 実装役 1 人目

段 1 の終わりで、timer-core の試験・型・lint が緑で、**同期サーバーと画面の型検査も緑**（集約の必須の項目が増えるので、集約を組む試験の造作を直す）。
wire のうち、**命令 `session.extend` と snapshot の `session.extension` はこの段では足さない**（命令の合併型が増えると同期サーバーの `switch` が型で落ちる。
snapshot の項目は DTO と対で段 2 に置く）。一方、設定の `extension`・時計の `overtimeSecondsAtAnchor`・記録の `extension` は、
ドメインの型（`TimerConfig`・`ServerClock`・`CompletionRecord`）がそのまま wire の `Room` の型になるので、**型と同じ Task でスキーマにも足す**
（`test/wire-types.test.ts` が、手書きの `Room` と `RoomSchema` の出力の等しさを型検査で見ている。片側だけ足すと型検査が落ちる）。

#### Task 1.1 方針と導く関数（`extension.ts`）

- **Files**: `packages/timer-core/src/extension.ts`（新規）・`packages/timer-core/test/extension-policy.test.ts`（新規）・`src/index.ts`
- **Red**: `extension-policy.test.ts`
  - 「方針が無い設定は、自由に足す 1 分として読む」→ `extensionPolicyOf({ intervalMinutes: 5 })` が `DEFAULT_EXTENSION_POLICY`
  - 「長さと回数は 1・2・3 だけを許す」→ `isValidExtensionPolicy` が `minutes: 0/4/1.5`・`perTurn: 0/4` で偽、`{limited,2,3}` で真
  - 「足す操作を許すのは回数を決めて足すと自由に足すだけ」→ `allowsExtend`
  - 「時間リセットを許すのは交代を待つと自由に足すだけ」→ `allowsRestart`
  - 「時間切れで交代しないのは交代を待つだけ」→ `switchesAtTimeUp`
  - 「過ぎた時間は時間切れまで 0 で、そのあと経過の秒だけ増える」「止めた時計では焼き付けた値を返す」「補正の秒を足して測る」→ `overtimeSeconds`
  - 「この番で足せる残りの回数」→ `extendsLeftThisTurn`（limited は `perTurn - used`・下限 0、free は `Infinity`、forbid・wait は 0）
- **実装**: §3.1。`index.ts` に明示列挙で足す
- **検査**: `pnpm -C /home/vscode/wt/742/packages/timer-core test`・`… typecheck`・`… lint`
- **変異**: 4150 `overtimeSeconds` の `max(0, …)` を外す（時間切れ前に負の過ぎた時間）／ 4151 `switchesAtTimeUp` が `wait` でも真 ／ 4152 `isValidExtensionPolicy` が `minutes` の範囲を見ない（守るテストは `extension-policy.test.ts`。4151 は Task 2.2 の予約の試験も守る）
- **コミット**: `feat(timer-core): add the extension policy and overtime derivation (#742)`

#### Task 1.2 集約の項目と作り方

- **Files**: `aggregate.ts`・`schemas.ts`・`test/support/aggregate-builder.ts`・`test/extension-state.test.ts`（新規）・`test/schemas.test.ts`・集約を手で組む試験（`randomRotation: null` を書くファイル。2026-12-07 に 6 件: timer-core の `reset-restart.test.ts`・`records.test.ts`、同期サーバーの `random-rotation.test.ts`・`timer-snapshot-dto.test.ts`・`admin.test.ts`・`save-roster.timer-seat.test.ts`。型検査が挙げる分を直す）
- **Red**: `extension-state.test.ts`
  - 「作るとき設定の方針を集約へ写す」→ `initialAggregate({ intervalMinutes: 5, extension: {limited,2,1} }, …)` の `session.extension.policy`
  - 「方針の無い設定で作ると自由に足すになる」
  - 「作った直後は足した回数も積み上げも空」
- **Red**: `schemas.test.ts`
  - 「設定の extension を読み、範囲の外の長さ・回数を断る」（`room.create`・`config.set`・snapshot の 3 か所。`room.create` は `decide` を通らないので境界が唯一の検証）
  - 「時計の overtimeSecondsAtAnchor と記録の extension を読み、負の値を断る」
  - 「どれも無い古い snapshot・古い画面の config.set も今までどおり通る」
- **実装**: `SessionState.extension`・`ServerClock.overtimeSecondsAtAnchor?`・`TimerConfig.extension?`・`CompletionRecord.extension?` の型と、§5 の表のうち設定・時計・記録のスキーマ。`initialAggregate`・`initialAggregateInSeconds(…, policy = DEFAULT_EXTENSION_POLICY)`。ビルダーに `.withExtension(policy)` を足す
- **検査**: timer-core の test・typecheck・lint、`pnpm -C /home/vscode/wt/742/apps/tasuki-sync typecheck`、`pnpm -C /home/vscode/wt/742/apps/tasuki-sync test`、`pnpm -C /home/vscode/wt/742/apps/timer-web typecheck`
- **変異**: 4153 `initialAggregate` が設定の方針を写さない（`extension-state.test.ts`）／ 4175 設定のスキーマから `extension` を落とす ／ 4176 方針の `v.check` を外す ／ 4178 記録のスキーマから `extension` を落とす（`schemas.test.ts`）
- **既存パッチ**: `aggregate.ts` を壊す 20 本・`schemas.ts` の 2 本の `git apply --check`
- **コミット**: `feat(timer-core): carry the extension rule and turn counters in the aggregate (#742)`

#### Task 1.3 足す命令とイベント（`decide`・`evolve`）

- **Files**: `events.ts`・`extension.ts`（`decideExtend`・`applyExtension`・`closeTurn`）・`decide.ts`・`evolve.ts`・`errors.ts`・`error-messages.ts`・`test/extension.test.ts`（新規）・`test/error-messages.test.ts`
- **Red**: `extension.test.ts`（`anAggregate()` で組む。`NOW` は builder のもの）
  - 「回数を決めて足すで、残りに足した分だけ全員の残りが延びる」→ 走行中の集約に `session.extend` → `DriverTimeExtended { seconds: 60 }`、適用後の `secondsLeft(clock, now)` が前より 60 多い
  - 「足しても稼働の累計・交代回数・運転者は変わらない」
  - 「一時停止中に足すと、止めた残りに足す」
  - 「この番の回数を使い切ると断る」→ `perTurn: 1` で 2 回目が `ExtensionLimitReached`
  - 「足さないと交代を待つでは断る」→ `ExtensionNotAllowed`
  - 「いまの運転者でない席を指す命令は断る」→ `ExtensionTurnChanged`
  - 「休憩中は断る」→ `OnBreak`
  - 「開始前と完成のあとは断る」→ `PhaseConflict`
  - 「空の輪では断る」→ `EmptyRotation`
  - 「自由に足すは回数を問わない」→ 5 回続けて通る
  - 「交代で番を閉じると、この番の回数が 0 に戻り、積み上げは残る」（`DriverSwitched`・`driver.assign`・同じ人の再アンカー・運転中の人を外したとき）
  - 「時間リセットは足した回数を戻さない」
  - 「evolve は運転者でない席を指すイベントを無視する」
- **実装**: §3.2。`decide.ts` は `case "session.extend": return decideExtend(cmd.driverId, agg, now);` と冒頭の休憩の一覧への追加だけ。`evolve.ts` は `case "DriverTimeExtended"` と、`DriverSwitched`・`MemberRemoved` の case で `closeTurn` を通す
- **検査**: timer-core の test・typecheck・lint
- **変異**: 4154 上限の比較の 1 つずれ（`>=` → `>`）／ 4155 `forbid` でも足せる ／ 4156 `wait` でも足せる ／ 4157 `driverId` を見ない ／ 4158 休憩の一覧から `session.extend` を外す ／ 4159 開始前の判定を外す ／ 4160 走行中に足すとき `anchorServerTime` を置き直さず `secondsLeftAtAnchor` にだけ足す ／ 4161 足すと `accumulatedElapsedMs` を確定させる ／ 4162 交代で `usedThisTurn` を戻さない ／ 4163 運転中の人を外しても `usedThisTurn` を戻さない（守るテストはすべて `extension.test.ts`）
- **既存パッチ**: `decide.ts` の 24 本・`evolve.ts` の 19 本・`error-messages.ts` の 1 本
- **コミット**: `feat(timer-core): decide and apply session.extend (#742)`

#### Task 1.4 時間リセットのルール

- **Files**: `decide.ts`・`test/extension-restart.test.ts`（新規）
- **Red**: 「足さないと回数を決めて足すでは時間リセットを断る」→ `RestartNotAllowed`／「交代を待つと自由に足すでは通る」／「方針の無い集約（作った直後）では通る」
- **実装**: `case "RESTART"` の先頭で `allowsRestart(session.extension.policy)` を見る
- **変異**: 4164 `forbid` で通す ／ 4165 `limited` で通す ／ 4166 `wait` で断る（`extension-restart.test.ts`）
- **コミット**: `feat(timer-core): refuse RESTART under the forbid and limited rules (#742)`

#### Task 1.5 過ぎた時間の焼き付けと戻し

- **Files**: `evolve.ts`・`test/overtime.test.ts`（新規）
- **Red**: `overtime.test.ts`（交代を待つの集約・`secondsLeftAtAnchor: 60`・走行中）
  - 「時間切れのあと一時停止すると、過ぎた時間を保ち、再開で続きから数える」→ `now + 90s` で PAUSE、`overtimeSeconds` が 30、RESUME から 10 秒後に 40
  - 「休憩・完成でも過ぎた時間を保つ」
  - 「交代・時間リセット・最初からで 0 に戻る」
  - 「足すと 0 に戻る」（自由に足すで、止めた時計に焼き付けが残っている場合）
  - 「交代を待つで交代すると、出ていく人の積み上げに過ぎた時間を足す」／「ほかのルールでは足さない」
  - 「最初からは方針を引き継ぎ、回数と積み上げを空にする」
  - 「設定の変更（ロビー）で方針を写す」
- **実装**: `freezeRunningClock` に 1 項目、`evolveDriverSwitched`・`evolveDriverTimerReset` の時計に `overtimeSecondsAtAnchor: 0`、`SessionReset` で `initialAggregateInSeconds(…, agg.session.extension.policy)`、`evolveConfigSet` で写す
- **変異**: 4167 `freezeRunningClock` が過ぎた時間を捨てる ／ 4168 交代で過ぎた時間を戻さない ／ 4169 時間リセットで戻さない ／ 4170 `SessionReset` が方針を落とす ／ 4171 `ConfigSet` が方針を写さない ／ 4172 交代を待つ以外でも積み上げに過ぎた時間を足す（`overtime.test.ts`）
- **コミット**: `feat(timer-core): keep overtime across pauses and close it at the turn boundary (#742)`

#### Task 1.6 性質と完了記録

- **Files**: `records.ts`・`extension.ts`（`extensionRecordOf`）・`test/extension.properties.test.ts`（新規）・`test/records.test.ts`
- **Red**:
  - 性質（任意の操作の列）: 「回数を決めて足すでは、この番の回数が `perTurn` を超えない」「過ぎた時間は負にならない」「足す操作は交代回数・稼働の累計・運転者を変えない」「足さないでは `DriverTimeExtended` も `DriverTimerReset` も出ない」
  - `records.test.ts`: 「記録に方針と、members と同じ順の足した回数、合計を載せる」「輪から外れた人の回数も合計には入る」「交代を待つで完成したとき、いまの運転者の過ぎた時間も合計に入る」「集約に extension の無い呼び出し（古い形の断面）では記録に extension を載せない」
- **実装**: `RecordSource.session` に `extension?` と、`rotation` の要素から識別子を取る口（`rotation` は同期サーバーからは `RotationEntry[]` で来る。要素が席でなければ `extension` を載せない）
- **変異**: 4173 記録の回数を `members` の順でなく積み上げの順で並べる ／ 4174 完成のときの過ぎた時間を合計に入れない（`records.test.ts`）
- **段の終わりの検査**: timer-core の test・typecheck・lint、tasuki-sync の typecheck・test、timer-web の typecheck・test、`node --test scripts/mutation-check.test.mjs`、変異 `--id 4150,…,4176,4178`（作業ツリーを先にコミットし、`cd /home/vscode/wt/742 && node scripts/mutation-check.mjs --id …` の形で流す）
- **コミット**: `feat(timer-core): record extensions and overtime in the completion record (#742)`

### 8.4 段 2 同期サーバーと wire — 実装役 2 人目

段 2 の終わりで、新しいサーバーが命令を受けて判定し、予約を変え、snapshot と記録に新しい項目を載せる。画面はまだ何も出さないが、型と試験は緑。

#### Task 2.1 wire の命令と snapshot の項目

- **Files**: `packages/timer-core/src/schemas.ts`・`wire.ts`（`Room.session.extension?`）・`test/schemas.test.ts`（`test/wire-types.test.ts` が型の等しさを見る）
- **Red**（`schemas.test.ts`）: 「session.extend は driverId つきで読み、driverId が空・無いなら断る」「snapshot の session.extension を読み、負の回数を断る」「session.extension の無い古い snapshot も読める」
- **実装**: §5 の表のうち、命令 `session.extend` と snapshot の `session.extension`。同じコミットで、同期サーバーの `build-domain-command.ts` に `session.extend` の分岐を足す（命令の合併型が増えて `switch` が型で落ちるので、Task 2.2 の Red より先に型を通す）
- **変異**: 4177 snapshot のスキーマから `session.extension` を落とす（`schemas.test.ts`）
- **既存パッチ**: `schemas.ts` の 2 本
- **コミット**: `feat(timer-core): add session.extend and the snapshot extension to the wire (#742)`

#### Task 2.2 命令の変換と予約

- **Files**: `apps/tasuki-sync/src/application/build-domain-command.ts`・`scheduler-sync.ts`・`test/build-domain-command.test.ts`・`test/timer-extension.test.ts`（新規。既存の `schedule.test.ts`・`driver-absence.test.ts` の組み立てを手本にする）
- **Red**:
  - `build-domain-command.test.ts`: 「session.extend は driverId をそのまま渡す」
  - `timer-extension.test.ts`: 「交代を待つでは時間切れの交代を予約しない」「足すと延びた残りで予約し直す」「交代を待つでも運転者の不在の繰り上げは働く」「足さないで時間リセットを送ると RestartNotAllowed が返り、状態は変わらない」「番が変わったあとの session.extend は ExtensionTurnChanged」「足しても休憩の判定に入らない（経過時間の休憩の条件を満たす直前で足しても休憩に入らない）」
- **実装**: `reconcileSchedule` の条件に `switchesAtTimeUp(room.session.extension.policy)` を足す（1 行）。`build-domain-command.ts` の分岐は Task 2.1 で足してある
- **変異**: 4190 `reconcileSchedule` が交代を待つでも予約する ／ 4191 `build-domain-command` が `driverId` を空にする（`timer-extension.test.ts`・`build-domain-command.test.ts`）
- **既存パッチ**: `scheduler-sync.ts` の 1 本（m2845）
- **コミット**: `feat(sync): route session.extend and skip the time-up switch under the wait rule (#742)`

#### Task 2.3 snapshot と記録

- **Files**: `timer-snapshot-dto.ts`・`apply-room-level-event.ts`・`test/timer-snapshot-dto.test.ts`・`test/timer-extension.test.ts`・`test/error-code-coverage.test.ts`（必要なら）
- **Red**: 「snapshot の session.extension に、この番の回数・秒と合計だけが載る（方針と積み上げは載らない）」「過ぎた時間は clock に載る」「完成の記録に extension が入る」「live の WS で session.extend を送ると、全員の snapshot の残りが延びる」（`test/support/live-sync-server.ts` の形）
- **実装**: DTO の明示列挙に `extension: { usedThisTurn, secondsThisTurn, totalCount, totalSeconds }`（合計は積み上げから数える）。台帳 15〜17
- **変異**: 4192 DTO が `session.extension` を載せない ／ 4193 DTO が方針と積み上げをそのまま載せる（`timer-snapshot-dto.test.ts`）
- **既存パッチ**: `timer-snapshot-dto.ts` の 9 本・`apply-room-level-event.ts` の 2 本
- **コミット**: `feat(sync): project the extension state and record it on completion (#742)`

#### Task 2.4 配る順の記録

- **Files**: `deploy/timer/NOTES.md`（「#742（時間を足すルール）を配布するときの順」の節。§3.4 の表）
- **検査**: `node /home/vscode/wt/742/scripts/check-links.mjs` は cwd で根を決めるので、`cd /home/vscode/wt/742 && node scripts/check-links.mjs` の形で流す
- **段の終わりの検査**: tasuki-sync の test・typecheck・lint、timer-core の test・typecheck・lint、timer-web の typecheck・test、変異 `--id 4177,4190,4191,4192,4193`
- **コミット**: `docs(timer): note the deploy order for the extension rules (#742)`

### 8.5 段 3 画面（`apps/timer-web`）— 実装役 3 人目

#### Task 3.1 文言と導く関数

- **Files**: `ui/extension-text.ts`・`ui/extension-view.ts`（新規）・`test/ui/extension-view.test.ts`・`test/ui/extension-copy-fits-font-base.test.ts`（新規。`random-rotation-copy-fits-font-base.test.ts` を写す）・`ui/session-view.ts`・`test/ui/session-view.test.ts`
- **Red**: 「残り 60 秒未満で、許すルールで、使い切っていなければ出す」「ちょうど 60 秒では出さない」「一時停止中も出す」「サーバーが extension を配らなければ出さない」「あと何回」「残りの上限は間隔＋この番で足した秒」「過ぎた時間の段（0・正・120 秒超え）」「ルールの 1 行の文」「文言は base 層に収まる」
- **変異**: 4205 出す閾値を 60 → 120 ／ 4206 足さないでも出す ／ 4207 使い切っても出す ／ 4208 残りの上限が足した秒を無視する ／ 4209 文言に base 層の外の字（「延」）を入れる
- **既存パッチ**: `session-view.ts` の 4 本
- **コミット**: `feat(timer-web): add the extension copy and view helpers (#742)`

#### Task 3.2 ロビーの欄

- **Files**: `ui/components/ExtensionSettings.tsx`（新規）・`SessionConfigPanel.tsx`・`Lobby.tsx`・`test/ui/ExtensionSettings.test.tsx`・`test/ui/SessionConfigPanel.test.tsx`
- **Red**: 「型を選ぶと config.set に extension を載せる」「回数を決めて足すでは長さと回数、自由に足すでは長さだけ、ほかは添え書きだけを出す」「選んだ型が aria-pressed」「サーバーが extension を配らないルームでは欄を出さない」
- **変異**: 4210 回数を決めて足すで回数の段を出さない ／ 4211 対応していないサーバーでも欄を出す
- **既存パッチ**: `SessionConfigPanel.tsx` の 2 本
- **コミット**: `feat(timer-web): let the lobby choose the time-up rule (#742)`

#### Task 3.3 セッションの表示と操作

- **Files**: `ui/components/ExtensionStatus.tsx`・`ui/use-extension-alert.ts`（新規）・`Session.tsx`・`sync/commands.ts`・`sync/timer-actions.ts`・`App.tsx`・`test/ui/ExtensionStatus.test.tsx`・`test/ui/Session.extension.test.tsx`・`test/ui/use-extension-alert.test.ts`・`test/ui/App.commands.test.tsx`・`test/session-actions-fit.test.ts`（帯の数が変わらないこと）
- **Red**:
  - 「ルールの 1 行がセッション中の全員に出る」
  - 「+1 分を押すと、いまの運転者の識別子を載せて session.extend を送る」
  - 「足した回数が増えると、運転者の名前つきで知らせを表示し読み上げる。同じ snapshot の再描画では二度出さない。入り直した直後は出さない」
  - 「動きを減らす設定では知らせの動きを付けない」
  - 「交代を待つで時間を過ぎると、過ぎた時間・交代を待っています・交代するを出し、交代するで session.act SWITCH を送る」
  - 「2 分を過ぎると data 属性・印・『2分を過ぎました』の字が付き、読み上げる（色だけに頼らない）」
  - 「足さないと回数を決めて足すでは時間リセットを押せず、添え書きを出す」
  - 「足したあとの残りの数字は間隔を超えて出る」
  - 「操作の帯の数は変わらない」
- **変異**: 4212 知らせの読み上げを出さない ／ 4213 送る `driverId` を次の人にする ／ 4214 交代を待つ以外でも過ぎた時間の帯を出す ／ 4215 2 分超えの字と印を外す（色だけになる）／ 4216 回数を決めて足すで時間リセットを押せる ／ 4217 動きを減らす設定でも動きを付ける
- **既存パッチ**: `Session.tsx` の 4 本・`timer-actions.ts` の 1 本
- **コミット**: `feat(timer-web): show the rule, extend button and overtime in the session (#742)`

#### Task 3.4 まとめと記録

- **Files**: `records/stored-record.ts`・`records/record-markdown.ts`・`ui/Summary.tsx`・`test/records/stored-record.test.ts`・`test/records/record-markdown.test.ts`・`test/ui/Summary.test.tsx`
- **Red**: 「保存した記録の extension を保つ」「counts の長さが members と違えば extension だけを落とす（記録は残す）」「Markdown にルール・足した回数と合計・交代待ちで過ぎた時間・参加者ごとの足した回数を出す」「extension の無い記録の Markdown は今と 1 字も変わらない」「まとめの画面にも同じ行を出す」
- **変異**: 4218 保存した記録から extension を落とす ／ 4219 長さの違う counts を残す ／ 4220 Markdown が足した回数の行を出さない ／ 4221 まとめの画面が行を出さない
- **既存パッチ**: `record-markdown.ts` の 17 本・`stored-record.ts` の 1 本（Markdown の行は既存の配列の末尾の手前に足し、既存の行を並べ替えない）
- **コミット**: `feat(timer-web): add extensions and overtime to the summary and Markdown (#742)`

#### Task 3.5 E2E（まとめ役が流す）

- **Files**: `e2e/specs/timer-extension.spec.ts`（新規）・必要なら `e2e/support/` の補助
- 中身は §9。実装役は spec を書いて型検査まで、流すのはまとめ役
- **コミット**: `test(e2e): cover the timer extension rules (#742)`

### 8.6 変異の帯の割り当て（まとめ）

| 段 | 帯 | 使う見込み |
|---|---|---|
| 1 中核 | 4150〜4189 | 4150〜4178（29 本。うち 4177 は段 2 の Task 2.1 が使う。どれも timer-core の宣言ファイルに置く） |
| 2 同期サーバー | 4190〜4204 | 4190〜4193（4 本） |
| 3 画面 | 4205〜4229 | 4205〜4221（17 本） |

番号の割り振りは見込みで、実装で変異を足し・減らしするときも帯の中で使う。使わなかった番号は詰めない。

## 9. E2E と実画面で確かめる項目（まとめ役が流す）

### 9.1 E2E（`e2e/specs/timer-extension.spec.ts`・タグ無し＝手元だけ）

時間の進め方: サーバーの時計は進められない（`e2e/harness/sync.ts` に時計の口は無い）。画面の時計を `page.clock.install()`（入室の前）と
`page.clock.setSystemTime(…)`（タイマーを発火させずに時刻だけ動かす）で進め、**画面の導く値**（残り・過ぎた時間・操作の出し入れ）を確かめる。
足す操作はサーバーが秒で断らない（ADR 0012 決定 9）ので、画面の時計だけを進めた状態で押せる。サーバーの時間切れの扱い（交代を待つで交代しない）は
同期サーバーの試験（Task 2.2）が見る（#660 の時間切れの E2E と同じ判断）。既存の timer の spec（`timer-markdown.spec.ts` の `page.clock.install()` ほか）も
サーバーの時間切れを起こさず、画面の時計だけを差し替える作法で、それに揃えた。`clockOffset` は `time.ping` の 10 秒ごとの最大 10 サンプルの中央値で、
接続して最初の 10 秒はサンプルが 1 つ以下なので、時刻を動かしたあとに ping が 1 回届くと動かした分が打ち消される。**そのため spec は `addInitScript` で
`WebSocket#send` を包み、`time.ping` だけを送らない**（`e2e/README.md` の F-4 と同じ手法。`routeWebSocket` は同期を取りこぼすことがあるので使わない）。

| シナリオ（題の形は Given / When / Then） | 確かめること |
|---|---|
| 2 人のロビーで、一人が「回数を決めて足す」2 分・2 回を選ぶ | もう一人のロビーで同じ型・長さ・回数が `aria-pressed`。開始後、両方のセッションにルールの 1 行 |
| 「足さない」のセッション | 両方で「時間リセット」が `disabled` で添え書きがある。画面の時計を残り 50 秒へ進めても「+1 分」が出ない |
| 「回数を決めて足す」1 分・1 回のセッションで、A の画面の時計を残り 50 秒へ進める | A に「+1 分」と「この番であと1回」。押すと A は「この番の分は使い切りました」、B の画面で知らせ（`aria-live` の字）が出て、B の残りが交代間隔を超えて出る（3 分の間隔で 3:3x 以上） |
| 「交代を待つ」のセッションで、A の画面の時計を時間切れの 10 秒後へ進める | A に「時間を過ぎています」「交代を待っています」「交代する」（帯の中で引く。同じ文は見えない読み上げの領域にも流れる）。運転者は A のまま。さらに 2 分超えへ進めると「2分を過ぎました」と印。「交代する」で A・B とも運転者が替わる |
| 足したあとに完成する | まとめの Markdown に「時間を足した回数：1回（合計1分）」 |
| 320px の幅でロビーの欄と「+1 分」・過ぎた時間の帯 | はみ出さない・操作の帯に隠れない（`e2e/specs/layout-timer.spec.ts` の測り方を写す） |

タグは付けない（本番の `e2e:prod` で古い画面・新しいサーバーの窓を踏まないため。`@webkit` は狭い幅の配置を iPhone で見る必要が出たら足す）。

### 9.2 実画面（`docs/guides/procedures/live-check.md`）

- ロビーの欄を 320px・768px・1280px で撮る（4 つの型のボタンの折り返し・添え書きの長さ）
- セッションの「+1 分」・使い切り・過ぎた時間の帯・2 分超えを、PC と 320px で撮る。2 分超えを白黒（色を抜いた撮影）でも見分けられるか
- 動きを減らす設定（`prefers-reduced-motion`）で知らせが動かないこと
- 読み上げの字（`aria-live`）を Playwright のアクセシビリティの木で読む
- 書体の拡張の層（`-ext`）を取りに行かないこと（ネットワークの一覧で `zkgn-*-ext*` が出ない）

## 10. 検証の実行時間の見積もり

直前の実行（2026-12-07・この作業ツリー・main `55ce9ca9`）: timer-core の `test` が 2 秒、timer-web の `test` が 36 秒（135 ファイル・1104 件）、
tasuki-sync の `test` が 45 秒（160 ファイル・1539 件）。変異 1 件は 2 秒（timer-core の 2856）、2 件で 5 秒（timer-web の 2852・同期サーバーの 2845）。

| 検証 | 1 回 | 回数 | 小計 |
|---|---|---|---|
| timer-core の test・typecheck・lint | 約 15 秒 | 段 1 で 6 回・段 2 で 2 回 | 約 2 分 |
| tasuki-sync の test | 約 45 秒（足した試験で 50 秒の見込み） | 段 1 で 2 回・段 2 で 4 回 | 約 5 分 |
| timer-web の test | 約 36 秒（40 秒の見込み） | 段 1・2 で 2 回・段 3 で 5 回 | 約 5 分 |
| 各パッケージの typecheck | 約 20 秒（推測） | 15 回 | 約 5 分 |
| 足す変異（50 本の見込み） | 1 本 2〜3 秒 | 各 1〜2 回 | 約 5 分 |
| 既存パッチの `git apply --check`（107 本） | 数秒 | 段ごとに 1〜3 回 | 1 分未満 |
| E2E の新しい spec（まとめ役） | 2〜3 分（推測。2 人のシナリオ 6 本） | 2〜3 回 | 約 8 分 |
| `check:fast`（まとめ役） | 数分（推測。差分の変異を含む） | 段ごとに 1 回 | 約 15 分 |

想定の 2 倍を超えたら、まとめ役へ報告する。

## 11. 既存の変異パッチ（触るファイルを壊しているもの）

2026-12-07 に `scripts/mutations/*.patch` の `+++ b/` の行を数えた（作業ツリー `/home/vscode/wt/742`）。**合計 107 本**。

| ファイル | 本数 | パッチ |
|---|---|---|
| `packages/timer-core/src/decide.ts` | 24 | m252 m256 m259 m292 m930 m965〜m969 m980 m981 m2836〜m2841 m2855 m2862〜m2866 |
| `packages/timer-core/src/aggregate.ts` | 20 | m01 m220 m223 m225 m228 m229 m257 m258 m934 m2830〜m2835 m2861 m2867〜m2870 |
| `packages/timer-core/src/evolve.ts` | 19 | m06 m210 m214 m218 m221 m222 m224 m226 m227 m250 m251 m255 m293 m931 m932 m2842 m2843 m2859 m2860 |
| `apps/timer-web/src/records/record-markdown.ts` | 17 | m2200 m2203〜m2210 m2213〜m2218 m2220 m2221 |
| `apps/tasuki-sync/src/application/timer-snapshot-dto.ts` | 9 | m03 m25 m27 m41 m42 m211 m215 m2844 m2857 |
| `apps/timer-web/src/ui/Session.tsx` | 4 | m2852 m3503 m3507 m3510 |
| `apps/timer-web/src/ui/session-view.ts` | 4 | m212 m213 m216 m3502 |
| `packages/timer-core/src/schemas.ts` | 2 | m1770 m2856 |
| `apps/tasuki-sync/src/application/apply-room-level-event.ts` | 2 | m97 m109 |
| `apps/timer-web/src/ui/components/SessionConfigPanel.tsx` | 2 | m2853 m3504 |
| `packages/timer-core/src/error-messages.ts` | 1 | m265 |
| `apps/tasuki-sync/src/application/scheduler-sync.ts` | 1 | m2845 |
| `apps/timer-web/src/records/stored-record.ts` | 1 | m101 |
| `apps/timer-web/src/sync/timer-actions.ts` | 1 | m35 |
| `events.ts`・`records.ts`・`errors.ts`・`wire.ts`・`index.ts`・`driver-switch.ts`・`build-domain-command.ts`・`initial-timer-state.ts`・`Summary.tsx`・`commands.ts`・`use-discrete-announcement.ts` | 0 | — |

**作り直しの見込み: 10〜20 本**（推測）。#660（PR #685）は同じ 3 ファイル（`aggregate.ts`・`decide.ts`・`evolve.ts`）を同じ程度に触り、
既存のパッチを 6 本作り直した（`git show --stat 9d831342`）。今回は `freezeRunningClock`・`evolveDriverSwitched`・`evolveDriverTimerReset` の時計の行（evolve.ts の
変異が多く当たる場所）と、`record-markdown.ts` の行の配列（17 本）に触るので、それより増える見込み。判定と部品を新しいファイルに置き、
既存のファイルへの差し込みを数行に留めるのは、この数を減らすためである。

## 12. ISSUE 本文との食い違い

1. **時間切れの交代を起こすのは同期サーバーの予約である。** 本文は `advanceDriver`（`driver-switch.ts`・`evolve.ts`）を挙げるが、
   時間切れを見て交代を起こすのは `apps/tasuki-sync/src/application/scheduler-sync.ts` の `autoSwitch`（`driver-switch.ts` は交代のイベントを組むだけ）。
   「交代を待つ」はここの予約を外す
2. **残りの秒の目安**: 本文の EARS の例は 30 秒、まとめ役の決めは 60 秒。60 秒で設計した
3. **会全体の回数**: 本文の「上限つき」は会全体の回数も挙げるが、まとめ役の決めで持たない
4. **「延長」の字**: 本文とまとめ役の決めの「延長」「禁止」「上限つき」「超過」は書体の base 層に無い字を含む（§7）。画面の言葉は言い換えた（**2026-12-08 に書体へ字を足して、本来の言葉へ戻した**。§7 の改定）
5. **配る順**: 本文は「同期サーバーが先」。`deploy.sh timer` は 1 コマンドで同期サーバーと画面を配り、内側では画面の転送が先に走る（`deploy/timer/NOTES.md`）。
   #660 と同じく、この 1 コマンドで足りる（窓は §3.4）
6. **本文の実態の節の主張（3・5・7・10・15 分・設定の項目・RESTART が誰でも押せる・一時停止に制限が無い・時計がサーバー権威）は、コードで確かめて正しかった**

## 13. まとめ役への相談

1. **「残り 60 秒」をサーバーで断らない。** 決め 7 は「延長の操作は残り 60 秒を切ったら出す」で、この設計は画面の決まりとして読んだ（ADR 0012 決定 9）。
   サーバーでも断ると、(a) 画面の時計の補正の誤差で押せるボタンが断られ、(b) E2E が画面の時計を進めて確かめる道が塞がる（サーバーの時計を進める口は無い）。
   行き違いで次の人の番を延ばす害は `driverId` で塞ぐ。サーバーでも断るべきなら、許しの幅（例: 60 秒＋5 秒）と E2E の代わりの確かめ方を決めてほしい
2. **「交代を待つ」で過ぎた時間の合計を、まとめに足した。** 決めは「延長の回数と合計」だが、「交代を待つ」では足す操作が無く、まとめに何も残らない。
   時計から導けて安いので足した（記録の `extension.overtimeSeconds`・Markdown の 1 行）。要らなければ Task 1.5 の積み上げと Task 3.4 の行を落とす
3. **画面の言葉を「延長」から「時間を足す」へ言い換えた**（§7）。**【2026-12-08 の改定】利用者の決めで書体の base 層に字を足し、本来の言葉へ戻した（§7 の改定）。以下は当時の相談。**ダイスの #725 は書体に字を足して本来の言葉へ戻した先例がある（`scripts/fonts/build-base-fonts.py --add-chars`）。
   「延長」「禁止」「上限」「超過」を使いたいなら、字を足す作業（4 字。書体の再生成と、字を使う既存の変異パッチの引き直し）を段 3 の頭に足す
4. **ルールの欄をロビーの詳細設定の外に置く。** 休憩の条件は詳細設定の中にあるが、#742 は「ルールを選べること」が中心で、開始前に全員の目に入れたい。
   ロビーの高さが増えるので、玄関（#739）とは別の画面だが、実画面の確認（§9.2）で 320px の収まりを見る
