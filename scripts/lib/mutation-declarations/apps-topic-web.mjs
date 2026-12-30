/**
 * 変異の宣言のうち、置き場（`pkg`）が `apps/topic-web` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */
import {
  RESERVED_5050_5149,
  RESERVED_900_909,
  RESERVED_3400_3499,
  RESERVED_2000_2049,
  RESERVED_4230_4319,
} from "./reservations.mjs";

const RESERVED_2630_2649 =
  "**対応表より後に足した変異。** 2630〜2649 は #665（topic の生成中は作るの欄のボタンを押せなくする）に割り当てた範囲。";

export const PKG_MUTATIONS = [
  {
    id: 89,
    label: "お題ツールの操作可否が参加を見ない",
    patch: "m89-topic-web-operate-ignores-join.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx", "tests/topic-view.test.ts"],
    note:
      "#91 PR 2。`canOperate` が `joined` を見ず `status === 'open'` だけで決める。" +
      "**切断中だけを見るテストはこの変異で緑のまま残る**（切断で `joined` も下りるため、" +
      "参加の判定が壊れていても隠れる・検出力の検証で実測）。殺すのは" +
      "「繋ぎ直して参加の返事を待つ窓」を見るテストである —— `SyncConnection` は" +
      "入り直しの `room.join` より先に送信キューを流すため、参加前に押した操作は" +
      "`NOT_IN_ROOM` で拒まれ、利用者から見ると押したのに何も起きない。",
  },
  {
    id: 90,
    label: "お題ツールの下書きが届いたお題で上書きされる",
    patch: "m90-topic-editor-draft-overwritten.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note:
      "#91 PR 2。`TopicEditor` に `current` が変わるたび下書きを上書きする `useEffect` を" +
      "足す。書いている途中に別の人がお題を変えると、打ちかけの下書きが黙って消える —— " +
      "コンポーネント冒頭のコメントが禁じている性質（「届いたお題で上書きしない」）そのもの。",
  },
  {
    id: 91,
    label: "GENERATION_COOLDOWN の文が書体の base 層から外れる字へ戻る",
    patch: "m91-generation-cooldown-kanji-reverts.patch",
    pkg: "apps/topic-web",
    tests: ["tests/copy-fits-font-base.test.ts"],
    note:
      "#91 PR 2。topic-core の `GENERATION_COOLDOWN` を「暫く待ってから、もう一度" +
      "作ってください。」へ変える。「暫」は書体の常用の層（base）の範囲に無い。元は「少し」だったが、" +
      "#406 で「少」を base 層に足したので、まだ範囲外の「暫」に替えた（2026-10-29）。" +
      "「しばらく」へ言い換えたのは計画を書く段の実測で「少」が外れていたためである" +
      "（global-constraints「実測で spec から外したこと」）。`packages/topic-core/" +
      "tests/error-messages.test.ts` も赤になるが、対応表に載せるのは書体の検査である" +
      "（「base 層に収める」を守っている本体はこちら）。",
  },
  {
    id: 92,
    label: "同期フックの onClose から cancelRetry() を外す",
    patch: "m92-use-topic-sync-onclose-skips-cancel-retry.patch",
    pkg: "apps/topic-web",
    tests: ["tests/use-topic-sync.test.tsx"],
    note:
      "#91 PR 2。混雑で入り直しの待ちが走っている途中に切れると、待っていたタイマーが" +
      "生き残ったまま繋ぎ直り、`onReconnected` の送信と合わせて `room.join` が 2 通" +
      "流れる（2 通目はサーバーが「コマンドの形式が不正です」で拒む）。",
  },
  {
    id: 93,
    label: "planForError が抜けた知らせを left ではなく show へ落とす",
    patch: "m93-join-error-plan-left-falls-to-show.patch",
    pkg: "apps/topic-web",
    // #94 PR 2 で規則を `@tasuki/sync-client` の `planForJoinError` へ寄せた（パッチの対象もそちら）。
    // 単体は sync-client のテストが持ち、ここでは利用側の同期フックの配線で見る。
    tests: ["tests/use-topic-sync.test.tsx"],
    note:
      "#91 PR 2。`LEFT_ROOM` / `REMOVED_FROM_ROOM` / `REMOVED_BY_HOST` の 2 行を消す。" +
      "抜けた・外された知らせが、玄関へ理由つきで戻す `left` ではなく「その場でサーバーの" +
      "文を伝える」`show` へ落ちる。本人は玄関へ戻らず、お題の画面にエラー文だけが" +
      "出た状態に取り残される。",
  },
  // id 94・95（topic-web・timer-web の Markdown の写しを行区切りで止まらなくする）は #91 PR 3 で
  // 削除した。解析は `@tasuki/markdown` の 1 か所へ移り、両アプリの写しは消えた。m107 が引き継ぐ。
  {
    id: 905,
    label: "topic-web の vitest 設定が、vi.fn() の呼び出しの記録をテストごとに消さない（clearMocks を外す）",
    patch: "m905-topic-web-clear-mocks-removed.patch",
    pkg: "apps/topic-web",
    tests: ["tests/mock-isolation.test.ts"],
    note: RESERVED_900_909 + " " + "#499。vi.mock の工場の vi.fn() の記録が次のテストへ漏れ、ランダムな順で前のテストの呼び出しが残って落ちるテストが出る。このテストは記録をファイルの読み込み時（テストより前）に作り、各テストの前に消えていることを見る。テスト同士の順に頼らないので、ランダムな順でも -t で 1 本だけ流しても検出される。",
  },
  {
    id: 2018,
    label: "お題ツールが玄関へ送るとき、元の道具を運ばない",
    patch: "m2018-topic-room-drops-return-tool.patch",
    pkg: "apps/topic-web",
    tests: ["tests/use-topic-sync.test.tsx"],
    note: RESERVED_2000_2049 + " " + "#638。お題ツールの URL から合言葉つきのルームへ入った人が、玄関で通っても戻らない。",
  },
  {
    id: 2630,
    label: "生成中でも、作るの欄のボタン（AI で作る・定型から選ぶ）が押せる",
    patch: "m2630-topic-make-ignores-generating.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: RESERVED_2630_2649 + " " + "#665。E11 の見直し（設計 §11）。",
  },
  {
    id: 2631,
    label: "定型へ縮退して生成が終わっても、作るの欄のボタンが押せないまま戻らない",
    patch: "m2631-topic-make-stays-locked-after-degraded.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: RESERVED_2630_2649 + " " + "#665。`generating` が下りれば（縮退でも）戻る。",
  },
  {
    id: 2632,
    label: "生成中でも「AI で作る」の文言が変わらず、押した場所で作っていると分からない",
    patch: "m2632-topic-make-button-keeps-label.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: RESERVED_2630_2649 + " " + "#665。決めること 3。",
  },
  {
    id: 2633,
    label: "たたんだ作るの欄の見出しの横に、生成中の印が出ない",
    patch: "m2633-topic-make-no-busy-mark.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: RESERVED_2630_2649 + " " + "#665。決めること 3（たたまれている間の見え方）。",
  },
  {
    id: 2634,
    label: "「AI で作る」だけが生成中でも押せる（定型から選ぶは止まる）",
    patch: "m2634-topic-make-ai-button-ignores-generating.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: RESERVED_2630_2649 + " " + "#665。決めること 1。",
  },
  {
    id: 2635,
    label: "生成中に「場に出す」まで押せなくなる（案 B への取り違え）",
    patch: "m2635-topic-editor-locked-while-generating.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: RESERVED_2630_2649 + " " + "#665。決めること 1。自分で書いたお題へ切り替える道を残す。",
  },
  {
    id: 2636,
    label: "押せなくなるボタンにフォーカスがあっても、作るの欄（region）へ移さない",
    patch: "m2636-topic-make-focus-not-moved.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: RESERVED_2630_2649 + " " + "#665。フォーカスが文書の先頭へ落ちる。",
  },
  {
    id: 2637,
    label: "フォーカスがほかにあっても、押せなくなると作るの欄（region）へ奪う",
    patch: "m2637-topic-make-steals-focus.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: RESERVED_2630_2649 + " " + "#665。書く欄で打っている最中でも奪う。",
  },
  {
    id: 2638,
    label: "生成中、出していない「AI で作る」を描かない（2 つの文言を重ねて置く形が崩れる。幅は変わらない）",
    patch: "m2638-topic-make-label-width-not-reserved.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: RESERVED_2630_2649 + " " + "#665。幅を長いほうの文言で取っておく。",
  },
  {
    id: 2639,
    label: "押せるとき、出していない「作っています…」を描かない（ボタンの幅を長いほうで取っておかない）",
    patch: "m2639-topic-make-idle-width-not-reserved.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: RESERVED_2630_2649 + " " + "#665 のレビュー。生成中に文言が長くなるとボタンの幅が変わり、押した場所が約 40px 動く。",
  },
  {
    id: 2640,
    label: "切断でボタンが押せなくなっても、フォーカスを作るの欄へ逃がさない（生成中だけ逃がす）",
    patch: "m2640-topic-make-focus-only-on-generating.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: RESERVED_2630_2649 + " " + "#665。canGenerate が false になる全部の場合で逃がす。",
  },
  {
    id: 2641,
    label: "フォーカスを作るの欄へ移すとき、ページのスクロールを止めない",
    patch: "m2641-topic-make-focus-scrolls-page.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: RESERVED_2630_2649 + " " + "#665 のレビュー。欄の上端が画面の外にあると、フォーカスの移動でページが動き、押したボタンが指の下から逃げる。",
  },
  {
    id: 3448,
    label: "topic の同期フックが呼びかけの知らせを閉じる関数に何もしない関数を返す",
    patch: "m3448-topic-sync-dismiss-noop.patch",
    pkg: "apps/topic-web",
    tests: ["tests/room-call.test.tsx"],
    note: RESERVED_3400_3499 + " " + "#677。「閉じる」を押しても知らせが消えず、お題の画面の上端に居座る。",
  },
  {
    id: 4305,
    label: "場のお題の Markdown で、本文の見出しを 3 段でなく 2 段しか下げない",
    patch: "m4305-topic-markdown-heading-shift-too-small.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-markdown.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。本文の見出しが持ち帰りの全文の節の見出し（2 段目）と同じ段になり、見出しの木が崩れる。",
  },
  {
    id: 4306,
    label: "場のお題の Markdown で、フェンスコードの開きを覚えない（コードの中の # の行も見出しとして下げる）",
    patch: "m4306-topic-markdown-fence-not-tracked.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-markdown.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。コードの中のコメント（# から始まる行）が書き換わり、貼った先でコードが壊れる。",
  },
  {
    id: 4307,
    label: "持ち帰りに入れるの枠の綴りを topic でなく別の綴りにする",
    patch: "m4307-topic-takeaway-wrong-slot.patch",
    pkg: "apps/topic-web",
    tests: ["tests/takeaway.test.tsx"],
    note: RESERVED_4230_4319 + " " + "#741。入れた節が別の枠の節として扱われ、お題を替えて入れ直しても上書きでなく別の節として溜まる。",
  },
  {
    id: 4308,
    label: "持ち帰りの受け取りを見分けない（契約に合わないフレームとして捨てる）",
    patch: "m4308-topic-takeaway-receipt-not-recognized.patch",
    pkg: "apps/topic-web",
    tests: ["tests/takeaway.test.tsx"],
    note: RESERVED_4230_4319 + " " + "#741。入れた結果が画面に出ず、「契約に合わない」として同期が古い印が立つ。",
  },
  {
    id: 4315,
    label: "場のお題の Markdown で、題の Markdown の記号を逃がさない",
    patch: "m4315-topic-markdown-title-not-escaped.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-markdown.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。題の「**」「[」「#」が貼った先で強調・リンク・見出しに読まれる（予備の帯の ID。topic のレビュー前の自己点検で足した）。",
  },
  {
    id: 5065,
    label: "象牙の札のタブの行の帯の添え書きを、暗い地用の象牙の字にする",
    patch: "m5065-topic-band-note-light-on-card.patch",
    pkg: "apps/topic-web",
    tests: ["tests/takeaway.test.tsx"],
    note: RESERVED_5050_5149 + " " + "#766 の 1 回目のレビュー。象牙の札の上で 1.1:1 になり読めない。",
  },
  {
    id: 5093,
    label: "狭い幅用の、札の下の持ち帰りの帯を描かない（札の中の帯だけにする）",
    patch: "m5093-topic-band-always-inside-card.patch",
    pkg: "apps/topic-web",
    tests: ["tests/takeaway.test.tsx"],
    note: RESERVED_5050_5149 + " " + "#766 の 6 回目。約 160px の帯が 390px の札を 522px にし、中身の高さで収まる約束（400px 未満）を破る。",
  },
  {
    id: 5094,
    label: "札の下の持ち帰りの帯だけ、入れ先の枠を別の綴りにする",
    patch: "m5094-topic-below-band-wrong-slot.patch",
    pkg: "apps/topic-web",
    tests: ["tests/takeaway.test.tsx"],
    note: RESERVED_5050_5149 + " " + "#766 の 7 回目。狭い幅で見える下の帯の入れ先を誰も見ておらず、別の枠へ入れても緑だった。",
  },
  {
    label: "足す前に入る行を選ばず、貼った行を全部送る",
    patch: "apps-topic-web--list-add-sends-all-lines.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list-view.test.ts"],
    note: "#448。多すぎる・長すぎる行が 1 つあると、貼った全部が境界で拒まれる",
  },
  {
    label: "足した返事を待つ間も次を送る",
    patch: "apps-topic-web--list-add-sends-while-waiting.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list-view.test.ts","tests/topic-list.test.tsx"],
    note: "#448。控えた行が次の行で上書きされ、足せなかった行が戻らない",
  },
  {
    label: "欄へ戻すとき、一覧にすでにある題を除かない",
    patch: "apps-topic-web--list-restore-keeps-listed.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list-view.test.ts","tests/topic-list.test.tsx"],
    note: "#448。足せていた話題が欄に戻り、もう一度足すと重複で拒まれる",
  },
  {
    label: "足した受け取りを読まない",
    patch: "apps-topic-web--list-receipt-not-read.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。足すたびに「同期できていません」が出て、次の「足す」が効かない",
  },
  {
    label: "届いた topic フレームで自分の失敗の文を下ろす",
    patch: "apps-topic-web--list-topic-frame-clears-error.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-room.test.tsx"],
    note: "#448。ほかの人が一覧を触ると、失敗の文が読む前に消える",
  },
  {
    label: "日本語の変換の確定の Enter で足す・保存する",
    patch: "apps-topic-web--list-composing-enter.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。変換の途中の話題が全員の一覧に足される",
  },
  {
    label: "フォーカスのあった行が消えたとき、次の行へ移さない",
    patch: "apps-topic-web--list-focus-lost-on-removal.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。ほかの人が行を消すと、キーボードの位置が画面の先頭へ戻る",
  },
  {
    label: "直している話題が消されたとき、打った字を足す欄へ移さない",
    patch: "apps-topic-web--list-gone-drops-draft.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。打った字が失われる",
  },
  {
    label: "直す返事を待たずに欄を閉じる",
    patch: "apps-topic-web--list-edit-closes-before-reply.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list-view.test.ts","tests/topic-list.test.tsx"],
    note: "#448。サーバーに拒まれると、打った字が失われる",
  },
  {
    label: "場のお題があるときも一覧の側に持ち帰りの帯を出す",
    patch: "apps-topic-web--list-takeaway-two-bands.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。同じものを入れる帯が 2 つ並ぶ",
  },
  {
    label: "一覧があっても最初は書く面を出す（条件の反転）",
    patch: "apps-topic-web--list-face-always-write.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list-view.test.ts","tests/topic-list.test.tsx"],
    note: "#448。ほかの人が出した話題に気づけない",
  },
  {
    label: "一覧に話題があると、面を一覧へ切り替える",
    patch: "apps-topic-web--list-face-follows-others.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。ほかの人の操作で、書いている欄が隠れる",
  },
  {
    label: "「下書きにコピー」で書く面へ移らない",
    patch: "apps-topic-web--list-copy-stays-on-list.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。写した先が見えず、フォーカスも移らない",
  },
  {
    label: "自分の移動で、押したボタンの位置を保たない",
    patch: "apps-topic-web--list-move-not-kept-in-place.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。続けて押すと、隣の話題に当たる",
  },
  // `apps-topic-web--list-scrolls-before-own-result` は消した（#448）。位置を保つ基準を「触っている要素か開いている行」の
  // 1 つにして、自分の移動の結果を待つ仕組みそのものが無くなった。
  {
    label: "いま場に出ている話題と、前に出した話題を同じ印にする",
    patch: "apps-topic-web--list-mark-ignores-stage.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。いまどれを話しているかが分からない。",
  },
  {
    label: "別の行を開くと、直しかけの欄を閉じる",
    patch: "apps-topic-web--list-edit-dropped-on-toggle.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。打った字が黙って失われる。",
  },
  {
    label: "直した返事を待つ間も、ほかの行の保存を送る",
    patch: "apps-topic-web--list-edit-second-save-while-waiting.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。返事を待つ直しが 2 つになり、失敗の後の待ちがずれる。",
  },
  {
    label: "直した返事を待つ間も、欄を閉じられる",
    patch: "apps-topic-web--list-edit-cancel-while-waiting.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。拒まれた理由が出る先が無くなり、打った字が失われる。",
  },
  {
    label: "返事を待つ間に打ち足した字があっても、直せたら欄を閉じる",
    patch: "apps-topic-web--list-edit-drops-typed-after-send.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list-view.test.ts","tests/topic-list.test.tsx"],
    note: "#448。打ち足した字が消える。",
  },
  {
    label: "changed の後も、直し始めた時の題を送り続ける",
    patch: "apps-topic-web--list-edit-changed-keeps-from.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list-view.test.ts","tests/topic-list.test.tsx"],
    note: "#448。もう一度「保存」を押しても、上書きできない。",
  },
  {
    label: "失敗や入り直しの後も、直した返事を待ち続ける",
    patch: "apps-topic-web--list-edit-stuck-after-lost.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。保存もやめるも効かなくなる。",
  },
  {
    label: "「元に戻す」で、元の位置でなく末尾へ足す",
    patch: "apps-topic-web--list-undo-appends.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。決めた順が崩れる。",
  },
  {
    label: "直している最中の「全部消す」で、「元に戻す」が出ない",
    patch: "apps-topic-web--list-gone-hides-undo.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。消した一覧を戻せない。",
  },
  {
    label: "失敗や入り直しの後も、待っている知らせを忘れない",
    patch: "apps-topic-web--list-lost-keeps-expected.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。ほかの人が消しただけで「消しました」と出る。",
  },
  {
    label: "「元に戻す」のある知らせも、数秒で消す",
    patch: "apps-topic-web--list-undo-notice-expires.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。戻す前にボタンが消える。",
  },
  {
    label: "「元に戻す」の無い知らせが残り続ける",
    patch: "apps-topic-web--list-notice-never-expires.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。帯が画面の下端の行を隠し続ける。",
  },
  {
    label: "フォーカスが無いとき、開いている行の位置を保たない",
    patch: "apps-topic-web--list-open-row-not-kept.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。ほかの人の並べ替えで行が指の下から逃げる。",
  },
  {
    label: "画面の外の欄を基準にして、ページを送る",
    patch: "apps-topic-web--list-offscreen-anchor-scrolls.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。見ている所が、ほかの人の操作で勝手に動く。",
  },
  {
    label: "返事より速く続けて押した移動を、画面の位置から数える",
    patch: "apps-topic-web--list-move-counts-from-rendered.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。2 回押しても 1 つしか動かない。",
  },
  {
    label: "もう一覧にある題も欄へ戻し、理由を 1 行ずつ出す",
    patch: "apps-topic-web--list-duplicates-restored.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list-view.test.ts","tests/topic-list.test.tsx"],
    note: "#448。同じ一覧を貼り直すと、欄と理由が全部の行で埋まる。",
  },
  {
    label: "足せなかった理由を全部の行ぶん出す",
    patch: "apps-topic-web--list-rejected-all-shown.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。一覧が画面の下へ押し出される。",
  },
  {
    label: "欄を空にしても、足せなかった理由が残る",
    patch: "apps-topic-web--list-reasons-outlive-field.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list.test.tsx"],
    note: "#448。もう無い行の理由が出続ける。",
  },
  {
    label: "続けて押す「上へ」「下へ」で、スマホの 2 度打ちの拡大が起きる",
    patch: "apps-topic-web--list-double-tap-zoom.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list-css.test.ts"],
    note: "#448。PR #929 のレビューで投票の画面に出た指摘を、こちらにもそろえた。",
  },
  {
    label: "背の低い画面でも一覧の下端の帯を留める（帯が行をほとんど隠す）",
    patch: "apps-topic-web--list-bar-sticky-on-low-screen.patch",
    pkg: "apps/topic-web",
    tests: ["tests/topic-list-css.test.ts"],
    note: "#448。PR #929 のレビューで投票の画面に出た指摘を、こちらにもそろえた。",
  },
];
