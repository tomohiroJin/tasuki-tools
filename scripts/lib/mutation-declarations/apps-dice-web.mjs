/**
 * 変異の宣言のうち、置き場（`pkg`）が `apps/dice-web` のもの（#725）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */
import { RESERVED_3830_3899 } from "./reservations.mjs";

export const PKG_MUTATIONS = [
  {
    id: 3861,
    label: "ログの行を、止まるまで待たずに出す（isSettled の条件を外す）",
    patch: "m3861-dice-log-shows-unsettled-rolls.patch",
    pkg: "apps/dice-web",
    tests: ["tests/roll-log.test.tsx"],
    note: RESERVED_3830_3899 + " " + "#725。転がっている最中に出目と合計がログに見え、盤の演出の意味が無くなる。",
  },
  {
    id: 3862,
    label: "動きを減らす設定でも、止まるまでログの行を出さない（受け取った直後から出す条件を外す）",
    patch: "m3862-dice-log-ignores-reduced-motion.patch",
    pkg: "apps/dice-web",
    tests: ["tests/roll-log.test.tsx"],
    note: RESERVED_3830_3899 + " " + "#725。動きを減らす設定の人は、振りの結果をしばらく見られない。",
  },
  {
    id: 3863,
    label: "isHiddenRoll から「total が無い（サーバーが投影で落とした）」の条件を外す",
    patch: "m3863-dice-hidden-roll-ignores-missing-total.patch",
    pkg: "apps/dice-web",
    tests: ["tests/dice-view.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。合計の無い振りを、合計が undefined のまま描く。",
  },
  {
    id: 3864,
    label: "isHiddenRoll から「他人の伏せた未公開の振り」の条件を外す（サーバーの投影だけに頼る）",
    patch: "m3864-dice-hidden-roll-trusts-server.patch",
    pkg: "apps/dice-web",
    tests: ["tests/dice-view.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。サーバーが誤って値を載せてきたとき、画面がそのまま描いて伏せた出目が見える。",
  },
  {
    id: 3865,
    label: "振る欄の送信で、転がっている間は送らない確認を外す",
    patch: "m3865-dice-form-submits-while-rolling.patch",
    pkg: "apps/dice-web",
    tests: ["tests/roll-form.test.tsx"],
    note: RESERVED_3830_3899 + " " + "#725。転がっている間に Enter で振りを送り、サーバーに DICE_STILL_ROLLING で拒まれる。",
  },
  {
    id: 3866,
    label: "転がっている間も「振る」ボタンを押せるままにする（disabled から rolling を外す）",
    patch: "m3866-dice-form-button-enabled-while-rolling.patch",
    pkg: "apps/dice-web",
    tests: ["tests/roll-form.test.tsx"],
    note: RESERVED_3830_3899 + " " + "#725。押せるのに拒まれるボタンになる。",
  },
  {
    id: 3867,
    label: "「振る」を、押してから返事が届くまでの間（送信中）も押せるままにする",
    patch: "m3867-dice-room-allows-roll-while-sending.patch",
    pkg: "apps/dice-web",
    tests: ["tests/dice-room.test.tsx"],
    note: RESERVED_3830_3899 + " " + "#725。二重押しで同じ振りを 2 回送る。",
  },
  {
    id: 3868,
    label: "traysOf で、他人の伏せた未公開の振りの出目を null にする判定を外す",
    patch: "m3868-dice-trays-show-hidden-value.patch",
    pkg: "apps/dice-web",
    tests: ["tests/dice-view.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。盤が、載っていた値をそのまま描く（伏せた出目は「？」でなくなる）。",
  },
  {
    id: 3869,
    label: "画面の経過（elapsedNow）の durationMs での頭打ちを外す",
    patch: "m3869-dice-elapsed-now-uncapped.patch",
    pkg: "apps/dice-web",
    tests: ["tests/dice-view.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。盤へ演出の長さを超えた経過が渡る。",
  },
  {
    id: 3870,
    label: "画面の経過で、負の「受け取ってからの時間」を 0 に直す下限を外す",
    patch: "m3870-dice-elapsed-now-negative-since.patch",
    pkg: "apps/dice-web",
    tests: ["tests/dice-view.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。画面の時計が戻ると、受け取った経過より戻った表示になる。",
  },
  {
    id: 3871,
    label: "「止まった」の境界を、経過が durationMs にちょうど届いた時刻では止まったと数えない（>= を > に）",
    patch: "m3871-dice-settled-boundary-exclusive.patch",
    pkg: "apps/dice-web",
    tests: ["tests/dice-view.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。ログの行と盤の止まった判定が、ちょうどの時刻で 1 区切り遅れる。",
  },
  {
    id: 3872,
    label: "数字の盤で、経過が durationMs にちょうど届いた札を止まったと数えない（>= を > に）",
    patch: "m3872-dice-stage-settled-boundary-exclusive.patch",
    pkg: "apps/dice-web",
    tests: ["tests/numbers-stage.test.tsx"],
    note: RESERVED_3830_3899 + " " + "#725。止まったはずの札の数字が 1 区切り遅れて出る。",
  },
  {
    id: 3874,
    label: "動きを減らす設定のとき traysOf へ渡す経過を、無限大でなく通常の経過（since）にする",
    patch: "m3874-dice-reduced-motion-trays-finite.patch",
    pkg: "apps/dice-web",
    tests: ["tests/dice-room.test.tsx"],
    note: RESERVED_3830_3899 + " " + "#725 のレビュー。動きを減らす設定でも、受け取った直後の盤が待ちの表示のままになる。",
  },
];
