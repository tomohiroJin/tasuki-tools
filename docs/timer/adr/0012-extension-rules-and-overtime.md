# ADR-0012: 時間を足すルールと「交代を待つ」を集約に置く

- **ステータス**: Proposed
- **関連**: Issue [#742](https://github.com/tomohiroJin/tasuki-tools/issues/742) /
  設計正本 [`2026-12-07-timer-extension-rules-design.md`](../../superpowers/specs/2026-12-07-timer-extension-rules-design.md) /
  [ADR 0002](./0002-decider-pure-domain.md)（追記 #660 の `rotationMode` が同じ形の先例）・[ADR 0003](./0003-server-authoritative-clock.md)・[ADR 0011](./0011-timer-break-in-aggregate.md) /
  [`docs/adr/0016`](../../adr/0016-core-domain-representation.md)（集約の表し方）

## 背景

TDD Mob Pro Timer は、持ち時間が切れると同期サーバーの予約（`apps/tasuki-sync/src/application/scheduler-sync.ts` の `autoSwitch`）が
`advanceDriver` を呼んで、必ず次の人へ交代する。持ち時間を延ばす操作は無く、代わりに「時間リセット」（`session.act` の `RESTART`・#14）が
誰でも何回でも押せる。延ばした回数は記録されず、ルールで止める手段も無い（2026-12-07 に `decide.ts` の `decideSessionAct` で確かめた）。

#742 は、時間切れが近いときに「キリのいいところまで」持ち時間を足す操作と、それをどこまで許すかをチームが会の前に選ぶルールを足す。
ルールは 4 つ（足さない・回数を決めて足す・交代を待つ・自由に足す）で、既定は「自由に足す」（まとめ役の決め・2026-12-07）。

決めることは次の 4 つである。

1. ルールと、この番で足した回数を、どこが持つか（`decide` は集約と命令しか見ない。設定 `TimerConfig` は集約の外にある）
2. 「交代を待つ」で時間切れのあとに過ぎた時間を、一時停止・再接続をまたいでどう持つか（`freezeRunningClock` は残りを 0 で止め、過ぎた分を捨てる）
3. 足した命令が、時間切れの交代と行き違ったとき、次の人の番を延ばさないようにどう守るか
4. 古い画面と新しいサーバー（とその逆）が混ざる配布の窓で、何が起きるか

## 決定

1. **ルールは設定 `TimerConfig.extension`（任意）に置き、集約の `session.extension.policy` へ写す。** 写し方は #660 の `rotationMode` と同じで、
   作成（`initialAggregate`）・`ConfigSet`・`SessionReset`（ルールを引き継ぐ）だけが写しを書く。設定が無いルーム・古い画面が作ったルームは
   「自由に足す（1 回 1 分）」として読む。MUST
2. **足す操作は新しい命令 `session.extend`（`driverId` つき）とイベント `DriverTimeExtended` にする。** 判定はすべて `decide` が行う
   （サーバー権威）。断る順は、休憩中 → 空の輪 → 開始前・完成後 → ルールが許さない → 番が変わった（`driverId` がいまの運転者でない）→
   この番の回数を使い切った。MUST
3. **`DriverTimeExtended` は残り時間だけを延ばし、稼働の累計（`accumulatedElapsedMs`）・交代回数・運転者を変えない。** 走っていればいまの残りに
   足して `anchorServerTime` だけを置き直し、止まっていれば止めた残りに足す。休憩の判定（`maybeBreakAfterSwitch` の交代の切れ目）に入らない。MUST
4. **「時間リセット」（`RESTART`）は、「足さない」と「回数を決めて足す」のルールで断る。** 「交代を待つ」と「自由に足す」はいまのまま許す。
   一時停止はどのルールでも残す。全体の「最初から」（`session.reset`）はルールで止めない。MUST
5. **「交代を待つ」のルールでは、同期サーバーは時間切れの交代を予約しない。** 時計は走ったまま残りが 0 になり、過ぎた時間は時計から導く。
   運転者が不在になったときの繰り上げ（`advanceForAbsence`）は今までどおり働く。MUST
6. **過ぎた時間は時計の任意の項目 `ServerClock.overtimeSecondsAtAnchor` に持つ。** 止めるとき（一時停止・休憩・完成）に過ぎた時間を焼き付け、
   交代・やり直し・足す・最初からで 0 に戻す。導くのは純粋関数 `overtimeSeconds(clock, now, offset)` 1 つで、画面と記録が同じ関数を呼ぶ。
   過ぎた時間は次の人の持ち時間から引かない。MUST
7. **この番で足した回数・秒は、交代の切れ目（交代・指名・運転中の人を外した繰り上げ・同じ人のままの再アンカー）で 0 に戻す。**
   足した回数の合計と「交代を待つ」で過ぎた時間は、席の識別子ごとに集約へ積み、完成記録に写す（`CompletionRecord.extension`・任意）。MUST
8. **wire に足す項目はすべて任意にする**（設定の `extension`・`session.extension`・`clock.overtimeSecondsAtAnchor`・記録の `extension`・命令 `session.extend`）。
   画面は snapshot に `session.extension` があるときだけ、ルールの欄と足す操作を出す（無ければ古いサーバーとみなす）。配る順は同期サーバーが先。MUST
9. **「残り 1 分を切ったら足す操作を出す」は画面の決まりにする。** サーバーは残りの秒で断らない（画面と時計の差で断ると、押せるのに断られる。
   次の人の番を延ばす行き違いは決定 2 の `driverId` で塞ぐ）。

## 影響

- **構造上、ルールと回数と時計が食い違わない。** どれも 1 つの集約の同じ `evolve` で変わる（ADR 0011 と同じ理由）。設定と集約の写しは
  2 つになるが、設定はセッション中に変えられない（`CONFIG_LOCKED_IN_SESSION`）ので、写しがずれる時機は無い
- **集約の `SessionState` に必須の項目が増える。** 集約を手で組む試験の造作（2026-12-07 に `randomRotation: null` を書く試験のファイルを数えて 6 件）を直す
- **配布の窓で起きること**（どちらもパースは落ちない）:
  - 古い画面 × 新しいサーバー: 古い画面はルームのルールを知らず、足す操作も出ない。新しい画面の人が「交代を待つ」にしたルームでは、
    古い画面は 0:00 のまま止まって見える（「スキップ」で交代できる）。足した直後の古い画面は、残りを交代間隔で抑えて出す（間隔を超えた分は見えない）
  - 新しい画面 × 古いサーバー: snapshot に `session.extension` が無いので、ルールの欄も足す操作も出さない。`deploy.sh timer` の内側の数十秒だけ起きる
- **画面の言葉は「延長」でなく「時間を足す」にする。** 「延」「禁」「限」「超」は書体の base 層に無い（2026-12-07 に `@tasuki/test-css/font-base` の
  `outsideBase` で測った）。ルールの名前は「足さない・回数を決めて足す・交代を待つ・自由に足す」
- **採らなかった案**:
  - ルールを集約へ写さず、同期サーバーが命令に載せて `decide` へ渡す（`ineligible` と同じ形）: 経路は減るが、載せ忘れると「自由」に倒れて
    「足さない」が黙って崩れる。予約の判定（決定 5）も別に設定を読むことになる
  - 時間切れのあとも残りを負の数で持つ: 過ぎた時間の項目は要らないが、`secondsLeft` が止まった時計の値をそのまま返すので、古い画面に負の残りが出る
  - サーバーも残り 1 分で断る: 画面の時計の補正（`clockOffset`）の誤差で、押せるボタンが断られる。E2E が画面の時計を進めて確かめる道も塞がる
  - 足した回数を `driverCounts` と同じく輪の順の配列で持つ: 並べ替え・外す・代理の追加（`apply-room-level-event.ts`）のたびに揃える経路が増える
