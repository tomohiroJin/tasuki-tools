/**
 * 変異の宣言のうち、置き場（`pkg`）が `packages/amida-core` のもの（#735）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */
import { RESERVED_4540_4699, RESERVED_4850_4949 } from "./reservations.mjs";

export const PKG_MUTATIONS = [
  {
    id: 4540,
    label: "投影で行き先を載せる条件の段を取り違え、伏せた選ぶ段でも行き先の名前を載せる（=== \"revealed\" を === \"picking\"）",
    patch: "m4540-amida-projection-shows-hidden-destinations.patch",
    pkg: "packages/amida-core",
    tests: ["tests/projection.test.ts", "tests/projection-invariant.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。伏せている間に、行き先の名前が wire で全員へ届く（開発者ツールで読める）。",
  },
  {
    id: 4541,
    label: "投影で result を段に依らず載せる（選ぶ段では値を undefined にして、キーだけを作る）",
    patch: "m4541-amida-projection-result-key-while-picking.patch",
    pkg: "packages/amida-core",
    tests: ["tests/projection.test.ts", "tests/projection-invariant.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。選ぶ段の写しに result のキーが現れ、画面が開いた後と取り違える。",
  },
  {
    id: 4542,
    label: "claim で、あと選べる数（枠 ⌈L ÷ 人数⌉ と、ほかの人の取り分）が 0 なら AMIDA_QUOTA_REACHED で拒む確認を外す",
    patch: "m4542-amida-claim-quota-unchecked.patch",
    pkg: "packages/amida-core",
    tests: ["tests/amida.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。早く選んだ人が縦線を多く持っていける。",
  },
  {
    id: 4543,
    label: "unclaim で、自分の縦線かを見る確認を「空いていないか」に弱める",
    patch: "m4543-amida-unclaim-others-line.patch",
    pkg: "packages/amida-core",
    tests: ["tests/amida.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。他人が選んだ縦線を外せる。",
  },
  {
    id: 4544,
    label: "swap で、たどる演出の途中なら AMIDA_STILL_REVEALING で拒む確認を外す",
    patch: "m4544-amida-swap-while-revealing.patch",
    pkg: "packages/amida-core",
    tests: ["tests/amida.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。結果が出る前に担当を入れ替えられる。",
  },
  {
    id: 4545,
    label: "fill で、持っている本数が少ない人を優先せず、割り振る人の全員から乱数で選ぶ",
    patch: "m4545-amida-fill-ignores-fewest.patch",
    pkg: "packages/amida-core",
    tests: ["tests/amida.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。ランダムに当てはめると、枠を超えて当たる人と 1 本も当たらない人が出る。",
  },
  {
    id: 4546,
    label: "buildRungs の打ち消しの横線を 2 段でなく 1 段だけ差し込む",
    patch: "m4546-amida-filler-rung-single.patch",
    pkg: "packages/amida-core",
    tests: ["tests/ladder.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。打ち消し合わず、画面でたどった先と結果の担当が食い違う。",
  },
  {
    id: 4547,
    label: "csvField で、数式として読まれる字（= + - @ など）で始まる値に ' を付けない",
    patch: "m4547-amida-csv-formula-lead-unescaped.patch",
    pkg: "packages/amida-core",
    tests: ["tests/export.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。行き先や名前に式を書くと、CSV を開いた表計算が式として実行する（CSV インジェクション）。",
  },
  {
    id: 4548,
    label: "あと選べる数の枠（⌈L ÷ 人数⌉）の側を 1 つ緩める（枠ちょうどでも、もう 1 本取れる）",
    patch: "m4548-amida-quota-boundary-exclusive.patch",
    pkg: "packages/amida-core",
    tests: ["tests/amida.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。枠ちょうど持っている人が、もう 1 本取れる。",
  },
  {
    id: 4549,
    label: "swap の「演出の途中」の境界で、ちょうど durationMs が経った時刻も途中に数える（< を <=）",
    patch: "m4549-amida-swap-reveal-boundary-inclusive.patch",
    pkg: "packages/amida-core",
    tests: ["tests/amida.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。演出が終わった瞬間の入れ替えが拒まれる（画面は押せるのにサーバーが拒む）。",
  },
  {
    id: 4550,
    label: "開くときの担当の対応を逆向きに引く（drawnOwners[slot] = owners[line] を drawnOwners[line] = owners[slot]）",
    patch: "m4550-amida-drawn-owners-inverted.patch",
    pkg: "packages/amida-core",
    tests: ["tests/amida.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。画面でたどった先と、結果の表の担当が食い違う。",
  },
  {
    id: 4551,
    label: "resultRows の手直しの印を、くじで決まった担当でなく手直しの後の担当と比べる",
    patch: "m4551-amida-adjusted-compares-owners.patch",
    pkg: "packages/amida-core",
    tests: ["tests/export.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。手直しした結果が、手直しの無い結果として持ち出される。",
  },
  {
    id: 4552,
    label: "Markdown のセルで表の区切り（|）を逃がさない",
    patch: "m4552-amida-markdown-pipe-unescaped.patch",
    pkg: "packages/amida-core",
    tests: ["tests/export.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。行き先や名前に | があると、持ち出した表の列が割れる。",
  },
  {
    id: 4553,
    label: "投影の elapsedMs を durationMs で頭打ちにしない",
    patch: "m4553-amida-elapsed-unclamped.patch",
    pkg: "packages/amida-core",
    tests: ["tests/projection.test.ts", "tests/projection-invariant.test.ts"],
    note: RESERVED_4540_4699 + " " + "#735。演出が終わった後も経過が伸び続け、画面の描画が上限を越える。",
  },
  {
    id: 4554,
    label: "buildRungs の打ち消しの 2 段を続けて差し込まず、2 段目を末尾へ離して置く",
    patch: "m4554-amida-filler-pair-split.patch",
    pkg: "packages/amida-core",
    tests: ["tests/ladder.test.ts"],
    note:
      RESERVED_4540_4699 +
      " " +
      "#735。間の段の横線が同じ縦線に触れて打ち消しが崩れ、たどった先と結果の担当が食い違う。" +
      "（2 段目を別の塊として同じ位置に差し込むだけの形は、後の組が入れ子になって打ち消し合うので等価で、変異にしない）",
  },
  {
    id: 4687,
    label: "あと選べる数で、ほかの人の取り分（⌊L ÷ 人数⌋）を空きに残さない（枠だけで止める）",
    patch: "m4687-amida-core-claim-ignores-others-share.patch",
    pkg: "packages/amida-core",
    tests: ["tests/amida.test.ts"],
    note:
      RESERVED_4540_4699 +
      " " +
      "#735 の /code-review の指摘。4 本・3 人で早く選んだ 2 人が 2 本ずつ取り、0 本の人が出る（設計 A2 に反する）。",
  },
  {
    id: 4850,
    label: "開く時に、列 → 行き先を、横線をたどった下の位置を通さず τ をそのまま当てる",
    patch: "m4850-amida-core-permutation-ignores-ladder.patch",
    pkg: "packages/amida-core",
    tests: ["tests/amida.test.ts"],
    note: RESERVED_4850_4949 + " " + "#764。画面でたどった先と結果の担当が食い違う（道を見て着く先を当てられない／当てたのと違う）。",
  },
  {
    id: 4851,
    label: "投影で、選ぶ段の写しに横線を載せない（横線を空で配る）",
    patch: "m4851-amida-core-picking-view-without-ladder.patch",
    pkg: "packages/amida-core",
    tests: ["tests/projection.test.ts"],
    note: RESERVED_4850_4949 + " " + "#764。選ぶ時点で縦と横の線を全員に見せる、が崩れ、盤に縦線だけが出る。",
  },
  {
    id: 4852,
    label: "選んだ人の道（pathOf）で、右へ渡る横線を見ない",
    patch: "m4852-amida-core-pathof-ignores-right-rungs.patch",
    pkg: "packages/amida-core",
    tests: ["tests/ladder.test.ts"],
    note: RESERVED_4850_4949 + " " + "#764。選んだ人の道が実際の横線どおりに曲がらない。",
  },
];
