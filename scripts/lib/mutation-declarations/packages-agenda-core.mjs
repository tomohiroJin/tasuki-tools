/**
 * 変異の宣言のうち、置き場（`pkg`）が `packages/agenda-core` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */

const RESERVED_925_929 =
  "**対応表より後に足した変異。** 925〜929 は #522 の agenda-core に割り当てた範囲。";

export const PKG_MUTATIONS = [
  {
    id: 430,
    label: "次へが区切り ID を見ず、古い押下で区切りが飛ぶ",
    patch: "m430-next-ignores-step-id.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda.test.ts"],
    note: "#429 区切り ID が違う `next` を捨てず進めてしまう（古い押下で飛ぶ）。",
  },
  {
    id: 431,
    label: "区切りの所要から一時停止の時間が落ちる",
    patch: "m431-spent-excludes-pause.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda-invariant.test.ts"],
    note: "#429 区切りの所要を一時停止を除いた計時から計算する。所要は実時間であるべき。",
  },
  {
    id: 432,
    label: "終わる見込みに、飛ばした区切りの持ち時間が入る",
    patch: "m432-projection-counts-skipped.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/projection.test.ts"],
    note: "#429 終わる見込みに、飛ばした未開始の区切りの持ち時間を含める。",
  },
  {
    id: 433,
    label: "自動で次へが期限ではなく発火した時刻を境にし、発火の遅れを持ち込む",
    patch: "m433-auto-advance-starts-at-fire-time.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda.test.ts"],
    note: "#429 自動で次へが、期限ではなく発火した時刻を境にする。発火の遅れが次の区切りへ持ち込まれる。",
  },
  {
    id: 434,
    label: "延長が区切り ID を見ず、違う区切りの延長も受け付ける",
    patch: "m434-extend-ignores-step-id.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda.test.ts"],
    note: "#429 区切り ID が違う延長を捨てず、いまの区切りに適用してしまう。",
  },
  {
    id: 435,
    label: "一時停止中に次へを押すと、次の区切りが止まったまま始まる",
    patch: "m435-next-while-paused-stays-paused.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda.test.ts"],
    note: "#429 一時停止中の次へで、次の区切りが動いて始まらず一時停止のまま残る。",
  },
  {
    id: 436,
    label: "コマンドの検めが緩み、余計なフィールドを通す",
    patch: "m436-command-schema-loosened.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/schemas.test.ts"],
    note: "#429 `agenda.next` のコマンドの検めが `v.strictObject` から `v.object` に緩み、余計なフィールドを通す。",
  },
  {
    id: 437,
    label: "進行中でもシナリオを置き換えられる",
    patch: "m437-replace-allowed-while-running.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda.test.ts"],
    note: "#429 進行中でもシナリオの置き換えを許す。",
  },
  {
    id: 452,
    label: "最初からに戻すとき、展開済みの区切りをまた回数倍して展開する",
    patch: "m452-reset-expands-already-expanded-steps.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda.test.ts", "tests/agenda-invariant.test.ts"],
    note: "#429 第 2 段。`reset` が展開済みの区切りを定義として再展開すると、回数 3 の進行が戻すたびに 3 倍（N²）に増える。",
  },
  {
    id: 453,
    label: "合計の上限を 1 回あたりで見て、回数を掛けない",
    patch: "m453-total-limit-ignores-rounds.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/schemas.test.ts"],
    note: "#429 第 2 段。1 区切り 25 分 × 29 回（725 分）が 1 回あたり 25 分で通り、720 分の上限を回数で破れる（#455 で値を改めた）。",
  },
  {
    id: 454,
    label: "展開後の区切りの数の上限を見ない",
    patch: "m454-expanded-step-count-unchecked.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/schemas.test.ts"],
    note: "#429 第 2 段。4 区切り × 16 回（64 区切り）が定義の上限 40 以下で通り、展開後の上限 60 を破れる。",
  },
  // #522 agenda-core の変異を宣言しない形（id 48 の書き方）。**等価なもの（宣言しても殺せない）と、925 と観測が同じもの（重複になる）の 2 つがある。**
  // - agenda.ts:117 `step === undefined` → `false`: 等価。`deadlineOf` が同じ `currentId` で区切りを探し、
  //   無ければ `null` を返すので、`deadline === null` が先に効いて `step` は未定義にならない。
  // - agenda.ts:73 の `i > idx` → `i >= idx`・`i > idx` → `true`: 等価。`i === idx` は前の分岐で済み、
  //   現在より前の飛ばし済みの区切りは通り過ぎた時点で spentMs がすでに 0。
  // - agenda.ts:73 の `i < limit` → `i <= limit`: 等価。limit は飛ばしていない次の区切り（終了なら steps.length）で、
  //   その位置は `x.skipped` が偽になる。
  // - agenda.ts:73 の `x.skipped` → `true`: 等価。(idx, nextIdx) の区間は定義上すべて飛ばし済み。
  // - agenda.ts:73 の論理演算の変異（`(i > idx || i < limit) && x.skipped`・`(i > idx && i < limit) || x.skipped`・
  //   `i > idx && (i < limit || x.skipped)`）: 等価ではないが、観測できる振る舞いが 925 と同じ（現在より前の飛ばし済みは
  //   すでに 0 なので、書き換わるのは次より後ろの飛ばし済みだけ）。ランダムな操作列 2 万件で 925 と出力の差 0 を確かめたので、
  //   重複を避けて 925 だけを宣言する（これらも足したテストが殺す）。
  // - agenda.ts:73 の `settle(nextIdx)` → `settle(nextIdx + 1)`: 等価（nextIdx の位置は飛ばしていない）。
  //   （ランダムな操作列 10 万件で元と比べて差 0。等価でない `i < limit` → `true` は 3,822 件で差が出る。）
  {
    id: 925,
    label: "next が所要を確定するとき、次に来る区切りより後ろの飛ばし済みの区切りまで spentMs を 0 にする（i < limit の条件を外す）",
    patch: "m925-agenda-settle-skipped-beyond-next.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda-bounds.test.ts"],
    note: RESERVED_925_929 + " " + "#522。まだ来ていない飛ばし済みの区切りが「所要 0 で通り過ぎた」ことになり、後で飛ばしを戻しても所要が 0 のまま残る。代表は条件を外す形。範囲の条件の論理演算を入れ替えた形も観測が同じなので、これで代表する。",
  },
  {
    id: 926,
    label: "next が終了へ進むとき、所要の確定の範囲を steps.length - 1 までにする（最後の区切りが飛ばし済みでも 0 にならない）",
    patch: "m926-agenda-settle-finish-misses-last.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda-bounds.test.ts", "tests/agenda.test.ts"],
    note: RESERVED_925_929 + " " + "#522。残りをすべて飛ばして終えるとき、最後の飛ばし済みの区切りの所要が 0 にならず null のまま残る（範囲の上端）。前からある agenda.test.ts の「残りをすべて飛ばした後」も落ちる。足した性質テストと「最後だけが飛ばし済み」の例は、最後の区切りだけが飛ばし済みの場合でも守る。",
  },
  {
    id: 927,
    label: "next の所要の確定の範囲を i < idx にする（現在の直後から先の、通り過ぎた飛ばし済みが 0 にならない）",
    patch: "m927-agenda-settle-before-current.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda-bounds.test.ts"],
    note: RESERVED_925_929 + " " + "#522。通り過ぎた飛ばし済みの区切りが 0 にならず null のまま残る（範囲の向きを逆にして、現在の直後から先を外す）。現在より前の飛ばし済みはすでに 0 なので、書き換わりそのものは観測できない。",
  },
  {
    id: 928,
    label: "advanceIfDue が、期限を過ぎても「次へ自動」の区切りを進めない（onTimeout の判定を常に真にして早期に返す）",
    patch: "m928-agenda-advance-if-due-never-advances.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda-bounds.test.ts", "tests/agenda.test.ts"],
    note: RESERVED_925_929 + " " + "#522。agenda.ts:117 の判断を常に「進めない」にする形。期限が来ても自動で次へ移らず、会議が止まったままになる。この形は前からある agenda.test.ts でも落ちる（足したテストで初めて殺されるわけではない）。:117 の判断そのものを壊す形として、既存のテストが守っていることの記録に残す。",
  },
  {
    id: 929,
    label: "advanceIfDue が、期限ちょうどの「次へ自動」の区切りを進めない（deadline > now を deadline >= now にする）",
    patch: "m929-agenda-advance-if-due-at-deadline-held.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda-bounds.test.ts"],
    note: RESERVED_925_929 + " " + "#522。期限ちょうどの時刻に呼ばれても次へ移らず、1ms 後まで区切りが残る（期限ちょうどで確定する約束が崩れ、所要が 1 回の呼び出しぶん遅れる）。前からある agenda.test.ts は期限ちょうどを見ないので、足したテスト（期限の -1・0・+1ms を機械に選ばせる性質テストと、期限ちょうどで呼ぶ例）が殺す。",
  },
  {
    label: "取り消しが進んだ先の ID を確かめず、合わない（古い画面・2 人目の）取り消しでも戻してしまう",
    patch: "packages-agenda-core--undo-ignores-target.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771。古い画面や 2 人目の押下で、進んだ後のステップが二重に戻る。",
  },
  {
    label: "取り消せる期間の境目が 1ms ずれる（ちょうど窓の長さの経過でも戻せてしまう）",
    patch: "packages-agenda-core--undo-window-off-by-one.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771。期限（10 秒）をちょうど過ぎた取り消しが効く。期限の判断はサーバーが持つ約束。",
  },
  {
    label: "押すまで待つ区切りも、持ち時間を過ぎていれば取り消しで自動の次へを止める（holdId を立てる）",
    patch: "packages-agenda-core--undo-holds-wait-steps.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771 のレビュー（旧 `undo-pauses-wait-steps` を置き換え）。オーバー中の区切りへ戻すと、止める必要の無い押すまで待つ区切りの期限が動いて消える。",
  },
  {
    label: "取り消しで自動の次へを止める判定の境目（持ち時間ちょうど）が 1 つずれて、期限ちょうどの取り消しが止まらない",
    patch: "packages-agenda-core--undo-hold-boundary.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771 のレビュー（旧 `undo-overdue-boundary` を置き換え）。期限ちょうどに戻した自動で次への区切りが、止まらずすぐまた自動で進む。",
  },
  {
    label: "取り消しで戻した区切りの計時が、進む前の続きでなく取り消した時刻から数え直しになる",
    patch: "packages-agenda-core--undo-resets-step-timer.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771。押し間違いの間に流れた時間が前のステップに足されず、残りが勝手に増える。",
  },
  {
    label: "取り消しが、進んだときに確定した所要を null に戻さない",
    patch: "packages-agenda-core--undo-keeps-settled-spent.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771。戻したステップが済んだ扱いのままになり、一覧・Markdown の所要が取り消し後の値と合わない。",
  },
  {
    label: "終了の取り消しが、終了時に確定した経過（finishedAtMs）を消さない",
    patch: "packages-agenda-core--undo-keeps-finish-time.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771。終了を取り消した後も確定値が残り、もう一度終了するまで経過の数え方が食い違う。",
  },
  {
    label: "取り消した後も進みの記録を消さず、同じ取り消しがもう一度効く",
    patch: "packages-agenda-core--undo-keeps-record.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771。2 人目の取り消しで、戻ったステップがさらに（同じ記録で）巻き戻る。取り消せるのは直前の 1 回だけの約束が崩れる。",
  },
  {
    label: "写しが、窓を過ぎた進みも取り消せるものとして載せ続ける",
    patch: "packages-agenda-core--undo-view-ignores-window.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771。画面に期限の切れた「取り消す」が残り、押してもサーバーが捨てる。",
  },
  {
    label: "進みの記録が、確定した所要の区切りを進む前のいまの区切りだけにする（通り過ぎた飛ばし済みを戻さない）",
    patch: "packages-agenda-core--undo-settles-only-current.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771。飛ばした区切りを通り過ぎた後に取り消すと、その区切りの所要が 0 のまま残る。",
  },
  {
    label: "取り消しが、進む前の位相（一時停止）を覚えず、常に running で戻す",
    patch: "packages-agenda-core--undo-always-running.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771。一時停止中に押した次へを取り消すと、止めていた計時が勝手に動き出す。",
  },
  {
    label: "画面の手元の時計が、取り消せる残りがちょうど尽きたときに「取り消す」を下ろさない",
    patch: "packages-agenda-core--undo-view-boundary.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771。期限の切れた「取り消す」が 1 描画ぶん残る。",
  },
  {
    label: "終了した画面の手元の時計が、取り消せる残りを減らさない",
    patch: "packages-agenda-core--undo-view-frozen-when-finished.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771。終了の取り消しが、期限が過ぎても画面に残る。",
  },
  {
    label: "取り消しコマンドの進んだ先の ID が長さの上限を持たない（境界の検めを外す）",
    patch: "packages-agenda-core--undo-toid-unbounded.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/schemas.test.ts"],
    note: "#771。他のコマンドの stepId と違い、巨大な文字列を境界で拒まない。",
  },
  {
    label: "取り消しが、持ち時間を過ぎていても自動の次へを止めない（holdId を立てない）",
    patch: "packages-agenda-core--undo-never-holds.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771 のレビュー。自動で次へ進んだのを取り消した直後（または再開の後）に、またすぐ自動で進み、取り消すまでの時間が次のステップへ移って所要がずれる。",
  },
  {
    label: "期限（deadlineOf）が、止めた区切りでも期限を返す（holdId を見ない）",
    patch: "packages-agenda-core--deadline-ignores-hold.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771 のレビュー。止めたはずの区切りの期限が残り、同期サーバーが期限を張り直して自動で進める。",
  },
  {
    label: "進んでも、前のステップで止めていた自動の次へ（holdId）を解かない",
    patch: "packages-agenda-core--advance-keeps-hold.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771 のレビュー。止めた区切りを人の「次へ」で離れた後も、次の自動で次への区切りの期限が消えたままで、自動で進まない。",
  },
  {
    label: "取り消しの「持ち時間を過ぎたか」の判断が、一時停止を挟んだ積算の計時を含めない",
    patch: "packages-agenda-core--undo-hold-ignores-accumulated.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771 のレビュー。一時停止を挟んだ区切りに戻すと、持ち時間を過ぎているのに止まらず、すぐまた自動で進む。",
  },
  {
    label: "取り消しが進みの通番を確かめず、同じ先へ 2 度進んだときの古い取り消しも効く",
    patch: "packages-agenda-core--undo-ignores-seq.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771 のレビュー。取り消した後に同じ先へもう一度進むと、遅れて届いた古い取り消しが新しい進みを戻す。",
  },
  {
    label: "進みの通番が進むたびに増えない",
    patch: "packages-agenda-core--advance-seq-not-bumped.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771 のレビュー。2 度目の進みも前の進みと同じ通番になり、古い取り消しを見分けられない。",
  },
  {
    label: "写しの取り消しが、進みの通番でなく 0 を載せる",
    patch: "packages-agenda-core--undo-view-seq-constant.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771 のレビュー。画面が通番 0 を送り、2 回目以降の進みを取り消せない。",
  },
  {
    label: "取り消しコマンドの通番が負の数を通す（下限の検めを外す）",
    patch: "packages-agenda-core--undo-seq-negative.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/schemas.test.ts"],
    note: "#771 のレビュー。境界の検めが、あり得ない通番を通す。",
  },
  {
    label: "取り消しコマンドの通番が小数を通す（整数の検めを外す）",
    patch: "packages-agenda-core--undo-seq-fractional.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/schemas.test.ts"],
    note: "#771 のレビュー。境界の検めが、あり得ない通番を通す。",
  },
  {
    label: "取り消しコマンドの通番が安全な整数の範囲を超えても通す（safeInteger を integer にする）",
    patch: "packages-agenda-core--undo-seq-beyond-safe.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/schemas.test.ts"],
    note: "#771 のレビュー。数の精度を超えた通番を境界が拒まない。",
  },
  {
    label: "最初からやり直すと進みの通番を 0 に戻す（引き継がない）",
    patch: "packages-agenda-core--reset-drops-advance-seq.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771 の /code-review。やり直す前の遅れた取り消しが、やり直した後の同じ進みに当たる。",
  },
  {
    label: "シナリオを置き換えると進みの通番を 0 に戻す（引き継がない）",
    patch: "packages-agenda-core--replace-drops-advance-seq.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/undo.test.ts"],
    note: "#771 の最終レビュー。置き換える前の遅れた取り消しが、置き換えた後の同じ進みに当たる。",
  },
];
