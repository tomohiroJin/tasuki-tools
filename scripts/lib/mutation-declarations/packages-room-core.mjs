/**
 * 変異の宣言のうち、置き場（`pkg`）が `packages/room-core` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */
import {
  RESERVED_3400_3499,
  RESERVED_2000_2049,
  RESERVED_4230_4319,
} from "./reservations.mjs";

export const PKG_MUTATIONS = [
  {
    id: 4,
    label: "normalizeDisplayName の正規化を1段無効化（制御文字の除去を外す）",
    patch: "m04-display-name-control-chars.patch",
    pkg: "packages/room-core",
    tests: ["tests/display-name.test.ts"],
  },
  // id 48（normalizeDisplayName の段を #284 以前の順序へ戻す）は #284 の 3 巡目で削除した。
  // **等価変異になったためである。** 段の順序は「制御文字でラベルの見出しを割る」ことを
  // 防いでいたが、3 巡目でラベルの照合が**伏せた写し**の上で行われるようになり、
  // その写しは `\p{Cc}`（制御文字を含む）も伏せる。順序を戻しても出力は変わらない
  // —— 生成した 30 万件で差 0 件を実測した。いま同じ性質を守るのは id 49（照合を生の
  // 文字列に戻す）と id 53（伏せる集合を狭める）である。
  // 番号は詰めない —— 過去の記録が id で変異を指しているため。
  {
    id: 49,
    label: "ラベルの照合を「目に映る姿」ではなく生の文字列に戻す（画面に出ない文字で見出しを割れる）",
    patch: "m49-label-match-without-view.patch",
    pkg: "packages/room-core",
    tests: ["tests/display-name.test.ts"],
    note:
      "#284。**対応表より後に足した変異。** ラベルの照合を「目に映る姿」ではなく生の文字列に戻す。ZWJ や U+00AD のように**出力からは落とせない**文字で見出しを割れるようになる（総当たりで 544 件）。",
  },
  {
    id: 50,
    label: "第2層の不可視文字を性質から旧列挙へ戻す（見た目が同じ名前の骨格が割れる）",
    patch: "m50-skeleton-invisible-enumeration.patch",
    pkg: "packages/room-core",
    tests: ["tests/display-name.test.ts"],
    note:
      "#284。**対応表より後に足した変異。** 第 2 層（`nameSkeleton`）が不可視を抜いた後の NFKC を外す。抜いたことで解禁された合成が適用されず、`\"Jose\" + ZWJ + U+0301` が `\"José\"` と別の骨格になって曖昧判定が発火しない。",
  },
  {
    id: 51,
    label: "normalizeDisplayName の末尾の NFKC を外す（掛けた回数で答えが変わる）",
    patch: "m51-normalize-not-idempotent.patch",
    pkg: "packages/room-core",
    tests: ["tests/display-name.test.ts"],
    note:
      "#284。**対応表より後に足した変異。** `normalizeDisplayName` 末尾の NFKC を外す。不可視・制御文字を抜くとそこで合成が解禁されるため、掛けた回数で答えが変わる（`\"A\" + U+200B + U+030A`）。玄関が提示した値とサーバーが保存する値が食い違う。",
  },
  {
    id: 52,
    label: "剥がしを 20 回で打ち切る（入れ子 21 段で剥がし残しが通る）",
    patch: "m52-strip-passes-capped.patch",
    pkg: "packages/room-core",
    tests: ["tests/display-name.test.ts"],
    note:
      "#284。**対応表より後に足した変異。** 剥がしの回数上限（20）を戻す。上限 40 文字は正規化の**後**に課されるので「表示名は短いから数回で収まる」は成り立たず、境界の前段が通す 720 文字ぶんだけ入れ子を書ける。21 段で `\"Bob(ID: rqdK)ID: rqdK)\"` がそのまま返り、冪等性も同時に崩れる。",
  },
  {
    id: 53,
    label: "伏せる集合を Default_Ignorable 単独へ狭める（\p{Cf} の 32 点が漏れる）",
    patch: "m53-invisible-source-narrowed.patch",
    pkg: "packages/room-core",
    tests: ["tests/display-name.test.ts"],
    note:
      "#284。**対応表より後に足した変異。** `Default_Ignorable_Code_Point` は `\\p{Cf}` から前置結合記号・割注・聖刻文字の書式制御を差し引いて定義される。単独で使うと U+0600–0605 / U+FFF9–FFFB / U+13430–1343F など 32 点が漏れ、そこでラベルの見出しを割れる。**和集合であることが要件である。**",
  },
  {
    id: 54,
    label: "字面の無い表示名の判定を長さだけに戻す（何も見えない参加者が名簿に並ぶ）",
    patch: "m54-renders-as-nothing-length-only.patch",
    pkg: "packages/room-core",
    tests: ["tests/display-name.test.ts"],
    note:
      "#284。**対応表より後に足した変異。** ZWJ・U+FE0F・U+00AD などは正当な用途のために出力へ残すので、それ 1 文字だけの名前は「長さ 1」で通る。境界も玄関も弾かず、名簿に**何も見えない行**が並ぶ。",
  },
  {
    id: 26,
    label: "attachConnection が前の接続を奪う（1 本模型へ戻す）",
    patch: "m26-attach-steals-connection.patch",
    pkg: "packages/room-core",
    tests: ["tests/room.test.ts"],
    note:
      "#95 S4b（D14・R17）。後から繋いだタブが前のタブの接続を名簿から追い出すので、" +
      "配信の宛先（`connectionsIn`）から前のタブが消え、その画面は以後 1 通も更新を" +
      "受け取らない（黙って古くなる）。復帰の組を localStorage へ置いた D12 によって" +
      "「選択画面とツールを別タブ」が現実的な経路になったため、実害のある変異である。",
  },
  {
    id: 262,
    label: "玄関の room.join の合言葉に、timer と違う上限を掛ける",
    patch: "m262-hub-join-passphrase-without-limit.patch",
    pkg: "packages/room-core",
    tests: ["tests/wire.test.ts"],
    note: "#377。**対応表より後に足した変異。** 入口ごとに合言葉の長さの契約が違う（玄関・topic・roulette だけが超過を通す）。",
  },
  {
    id: 264,
    label: "合言葉を掛けるときに長さの上限を見ない",
    patch: "m264-passphrase-rule-skips-set.patch",
    pkg: "packages/room-core",
    tests: ["tests/wire.test.ts"],
    note: "#377。**対応表より後に足した変異。** 上限を超える合言葉を掛けられ、どの入口からもその合言葉では入れないルームができる。#638 で設定が timer のコマンドから玄関（ハブ）のコマンドへ移ったので、壊す場所を timer の入口の規約からハブの `room.passphrase.set` のスキーマの上限へ移した（`pkg`・`tests` も移動。壊し方は同じ）。",
  },
  {
    id: 397,
    label: "shortParticipantId が先頭 4 文字を取る",
    patch: "m397-room-core-short-id-takes-head.patch",
    pkg: "packages/room-core",
    tests: ["tests/participant-label.test.ts"],
    note: "#419。**対応表より後に足した変異。** 390〜399 は #419 に割り当てた。先頭は p_ で全員同じなので、同名の呼び分けにならない。",
  },
  {
    id: 600,
    label: "parseRoomRoute が先頭の base を確かめない",
    patch: "m600-room-route-base-not-checked.patch",
    pkg: "packages/room-core",
    tests: ["tests/room-route.test.ts"],
    note: "#470。`parseRoomRoute` が pathname の先頭が base かを見ずに長さだけで切る。他アプリの base や大文字違いのパスが入口として通ってしまう。",
  },
  {
    id: 601,
    label: "玄関への道が理由を別の名前で運ぶ",
    patch: "m601-room-route-hub-drops-departure.patch",
    pkg: "packages/room-core",
    tests: ["tests/room-route.test.ts"],
    note: "#470。`roomHubPath` が `DEPARTURE_PARAM` でなく別の名前で理由を運ぶ。玄関が読めず退出の告知が出ない。",
  },
  {
    id: 2013,
    label: "玄関への道が、元の道具（?from=）を運ばない",
    patch: "m2013-room-route-hub-drops-return-tool.patch",
    pkg: "packages/room-core",
    tests: ["tests/room-route.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638。玄関が元の道具を知れず、合言葉を通った人が選択画面で道具を選び直すことになる。",
  },
  {
    id: 2022,
    label: "ハブの合言葉の設定が、余剰フィールドを通す",
    patch: "m2022-hub-passphrase-set-allows-extra-fields.patch",
    pkg: "packages/room-core",
    tests: ["tests/wire.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638。宛先は接続が決める。コード（宛先）を受け取ると、別ルームの合言葉を書き換える経路の入口になる（`docs/adr/0011` 決定 2 の脅威 S3）。",
  },
  {
    id: 3490,
    label: "呼びかけのコマンド（room.call）のスキーマを strict でない v.object にする（余剰の項目が通る）",
    patch: "m3490-room-call-command-not-strict.patch",
    pkg: "packages/room-core",
    tests: ["tests/wire.test.ts"],
    note: RESERVED_3400_3499 + " " + "#677。docs/adr/0011 決定 2 の S3（余剰フィールドを拒む）が新設のコマンドで外れる。",
  },
  {
    id: 3491,
    label: "呼びかけのコマンドの道具の綴りから長さの上限を外す",
    patch: "m3491-room-call-tool-no-max-length.patch",
    pkg: "packages/room-core",
    tests: ["tests/wire.test.ts"],
    note: RESERVED_3400_3499 + " " + "#677。長い値が境界を越えてサーバーの照合とログの手前まで届く。",
  },
  {
    id: 3492,
    label: "呼びかけの知らせの呼んだ人の名前に空文字を通す",
    patch: "m3492-room-call-frame-allows-empty-name.patch",
    pkg: "packages/room-core",
    tests: ["tests/wire.test.ts"],
    note: RESERVED_3400_3499 + " " + "#677。名前の無い知らせ（「さんが呼んでいます」）が画面に出る。",
  },
  {
    id: 4230,
    label: "持ち帰り箱の入れ直しが位置を保たず、節を末尾へ移す",
    patch: "m4230-takeaway-overwrite-moves-to-end.patch",
    pkg: "packages/room-core",
    tests: ["tests/takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。入れ直すたびに会の流れ（最初に入れた順）が崩れる。",
  },
  {
    id: 4231,
    label: "持ち帰り箱の節の鍵を道具だけにする（同じ道具の別の枠を上書きする）",
    patch: "m4231-takeaway-key-ignores-slot.patch",
    pkg: "packages/room-core",
    tests: ["tests/takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。チェックアウトがチェックインを上書きして消す。",
  },
  {
    id: 4232,
    label: "持ち帰り箱の節の数の上限の比較を 1 つずらす（>= を > にする）",
    patch: "m4232-takeaway-section-limit-off-by-one.patch",
    pkg: "packages/room-core",
    tests: ["tests/takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。上限より 1 節多く入る。",
  },
  {
    id: 4233,
    label: "持ち帰り箱の合計字数の上限を、入れ直しでは数えない",
    patch: "m4233-takeaway-total-limit-skips-overwrite.patch",
    pkg: "packages/room-core",
    tests: ["tests/takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。入れ直しを重ねると箱が上限を超えて膨らみ、ハブへ配る 1 通が大きくなる。",
  },
  {
    id: 4234,
    label: "持ち帰りの送る前のバイト数の検めを外す",
    patch: "m4234-takeaway-put-byte-limit-removed.patch",
    pkg: "packages/room-core",
    tests: ["tests/takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。字数は内でも JSON が 64KiB を超える中身を送り、サーバーが道具ごとのエラーで落とす（持ち帰りの知らせに結びつかない）。",
  },
  {
    id: 4235,
    label: "持ち帰りの節を入れるコマンド（takeaway.put）のスキーマを strict でない v.object にする",
    patch: "m4235-takeaway-put-not-strict.patch",
    pkg: "packages/room-core",
    tests: ["tests/takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。docs/adr/0011 決定 2 の S3（余剰フィールドを拒む）が新設のコマンドで外れる。",
  },
  {
    id: 4236,
    label: "持ち帰りの枠の綴りの規則（小文字ではじまる 24 字以内の英数とハイフン）を外す",
    patch: "m4236-takeaway-slot-pattern-removed.patch",
    pkg: "packages/room-core",
    tests: ["tests/takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。任意の文字列が枠として箱に残り、玄関の一覧とファイルの中身に出る。",
  },
  {
    id: 4237,
    label: "HUB_COMMAND_NAMES から takeaway.remove を落とす（道具の接続が節を外せる）",
    patch: "m4237-takeaway-remove-not-a-hub-command.patch",
    pkg: "packages/room-core",
    tests: ["tests/wire.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。外すのは玄関だけ、が既定の拒否から外れ、道具の画面から箱を消せる。",
  },
  {
    label: "「いまどこ」の改行と制御文字の拒否を外す",
    patch: "packages-room-core--room-note-allows-control.patch",
    pkg: "packages/room-core",
    tests: ["tests/room-note.test.ts"],
    note: "#941。改行や制御文字が全員の画面の 1 行に入る。",
  },
  {
    label: "「いまどこ」の長さの上限を 1 字ゆるめる",
    patch: "packages-room-core--room-note-length-off-by-one.patch",
    pkg: "packages/room-core",
    tests: ["tests/room-note.test.ts"],
    note: "#941。決めた 80 字を超える文が置かれる。",
  },
  {
    label: "「いまどこ」の保存の番号の上限を外す",
    patch: "packages-room-core--room-note-save-id-unbounded.patch",
    pkg: "packages/room-core",
    tests: ["tests/room-note.test.ts"],
    note: "#941 のレビュー。境界で上限の無い数を受けて返す。",
  },
];
