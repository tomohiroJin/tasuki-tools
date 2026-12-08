/**
 * 変異の宣言のうち、置き場（`pkg`）が `apps/amida-web` のもの（#735）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */
import { RESERVED_4500_4699 } from "./reservations.mjs";

export const PKG_MUTATIONS = [
  {
    id: 4600,
    label: "開いた画面で、演出が終わったかを見ずに結果の表を出す（showResult を true に）",
    patch: "m4600-amida-web-table-during-reveal.patch",
    pkg: "apps/amida-web",
    tests: ["tests/revealed.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735。たどる演出の途中で結果が読め、演出の意味が無くなる。",
  },
  {
    id: 4601,
    label: "演出の時計で、動きを減らす設定を見る条件を外す（設定に依らず durationMs まで待つ）",
    patch: "m4601-amida-web-reduced-motion-still-reveals.patch",
    pkg: "apps/amida-web",
    tests: ["tests/revealed.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735。動きを減らす設定の人が、演出の長さだけ結果を見られない。",
  },
  {
    id: 4602,
    label: "結果の表で、手直しした行の字の印（「あり」）を出さない",
    patch: "m4602-amida-web-adjusted-mark-hidden.patch",
    pkg: "apps/amida-web",
    tests: ["tests/revealed.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735。誰かが入れ替えたことが字で見えず、色の分からない人には分からない。",
  },
  {
    id: 4603,
    label: "持ち出しのボタンを押せない条件から「演出が終わっていない」を外す",
    patch: "m4603-amida-web-export-during-reveal.patch",
    pkg: "apps/amida-web",
    tests: ["tests/revealed.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735。演出の途中でコピー・保存・持ち帰りができ、結果が先に読める。",
  },
  {
    id: 4604,
    label: "選ぶ画面で、列を押せる条件から「割り振る人か」を外す",
    patch: "m4604-amida-web-non-member-can-pick.patch",
    pkg: "apps/amida-web",
    tests: ["tests/amida-room.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735。後から来た人が押せるのにサーバーに拒まれ、見るだけだと分からない。",
  },
  {
    id: 4605,
    label: "テンプレートの保存で、件数の上限（MAX_TEMPLATES）の確認を外す",
    patch: "m4605-amida-web-template-cap-removed.patch",
    pkg: "apps/amida-web",
    tests: ["tests/templates.test.ts", "tests/template-panel.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735。端末の保存が際限なく増える。",
  },
  {
    id: 4606,
    label: "結果の表の入れ替えで、Esc を見る字を取り違える（'Escape' を 'Esc' に）",
    patch: "m4606-amida-web-escape-keeps-selection.patch",
    pkg: "apps/amida-web",
    tests: ["tests/revealed.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735。キーボードの人が選んだ行を Esc で外せず、次に押した行と入れ替わる。",
  },
  {
    id: 4607,
    label: "演出の時計で、同じ回の後のフレーム（経過が進んだ）でも基準を取り直す",
    patch: "m4607-amida-web-reanchor-on-every-frame.patch",
    pkg: "apps/amida-web",
    tests: ["tests/revealed.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735。人の出入りでフレームが届くたびに、描いているたどる線が先へ飛ぶ。",
  },
  {
    id: 4608,
    label: "用意の画面で「行き先を伏せる」の既定を切にする",
    patch: "m4608-amida-web-hidden-default-off.patch",
    pkg: "apps/amida-web",
    tests: ["tests/amida-room.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735。既定のまま始めると、行き先が見えた状態で選ぶことになる（設計 A5 は既定で入）。",
  },
  {
    id: 4609,
    label: "保存する CSV の先頭に BOM を付けない",
    patch: "m4609-amida-web-csv-without-bom.patch",
    pkg: "apps/amida-web",
    tests: ["tests/csv-file.test.ts", "tests/revealed.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735。表計算ソフトが UTF-8 と読めず、日本語が化ける。",
  },
  {
    id: 4610,
    label: "行き先の展開で、回数が 2 以上の行に番号を付けない（同じ名前を並べる）",
    patch: "m4610-amida-web-expand-without-numbers.patch",
    pkg: "apps/amida-web",
    tests: ["tests/destinations.test.ts", "tests/amida-room.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735。「朝会」が 10 行並び、どの回の当番か結果から分からない。",
  },
  {
    id: 4611,
    label: "図のたどる線で、左へ渡る横線を見ない",
    patch: "m4611-amida-web-trace-ignores-left-rungs.patch",
    pkg: "apps/amida-web",
    tests: ["tests/ladder-geometry.test.ts"],
    note: RESERVED_4500_4699 + " " + "#735。図の線が、結果の表と違う行き先に着いて見える。",
  },
  {
    id: 4680,
    label: "入れ替えを、開いてから durationMs が過ぎたか（settled）でなく、操作できるかだけで決める",
    patch: "m4680-amida-web-swap-before-settled.patch",
    pkg: "apps/amida-web",
    tests: ["tests/revealed.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735 の E2E の実装役の指摘。動きを減らす設定で、サーバーがまだ拒む入れ替えを押せ、「待ってください」が出る。",
  },
  {
    id: 4681,
    label: "結果の行の dragover で既定を取り消さない",
    patch: "m4681-amida-web-dragover-keeps-default.patch",
    pkg: "apps/amida-web",
    tests: ["tests/revealed.test.tsx"],
    note: RESERVED_4500_4699 + " " + "#735 の敵対的レビュー B の指摘 4。実ブラウザでは drop が起きず、マウスのドラッグ＆ドロップで入れ替えられない。",
  },
];
