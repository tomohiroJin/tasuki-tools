/**
 * 変異の宣言のうち、置き場（`pkg`）が `packages/invite-ui` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */
import {
  RESERVED_900_909,
  RESERVED_1360_1369,
  RESERVED_1350_1359,
  RESERVED_1330_1339,
  RESERVED_1240_1249,
  RESERVED_2200_2229,
} from "./reservations.mjs";

export const PKG_MUTATIONS = [
  {
    id: 474,
    label: "見出しの QR を閉じている間も作る（useInviteQr(inviteUrl, true)）",
    patch: "m474-qr-built-while-closed.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/room-header.test.tsx"],
    note: "#447。開かない人まで qrcode を読み込み、閉じた欄に画像が残る。QR は開くまで生成ライブラリを読まない約束。",
  },
  {
    id: 475,
    label: "見出しの QR の欄から hidden を外す",
    patch: "m475-qr-region-not-hidden.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/room-header.test.tsx"],
    note: "#447。閉じたはずの欄（準備中・失敗の案内）が見えたまま残り、ボタンの aria-expanded と見た目が食い違う。",
  },
  {
    id: 476,
    label: "QR のボタンの aria-controls が QR の欄ではなく包む欄を指す",
    patch: "m476-qr-toggle-controls-wrong-id.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/room-header.test.tsx"],
    note: "#447。開閉する先の読み上げが嘘になる。試験は aria-controls から欄を引いて hidden を見るので、指す先がずれると赤くなる。",
  },
  {
    id: 477,
    label: "見出しの戻るリンクが backHref を使わず根へ飛ぶ",
    patch: "m477-back-link-ignores-back-href.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/room-header.test.tsx"],
    note: "#447。ルームの選択画面ではなく玄関の入口へ戻され、ルームを離れる。",
  },
  {
    id: 478,
    label: "titleExtras を見出しの隣ではなく .ui-page-header の直下に置く",
    patch: "m478-title-extras-under-page-header.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/room-header.test.tsx"],
    note: "#447。行の子が 3 つになり、両端寄せの並びで戻るリンクが真ん中に浮く（poker の「お題を隠す」「記録する」を差し込む画面で起きる）。",
  },
  {
    id: 479,
    label: "見出しの URL の欄に aria-label を付ける",
    patch: "m479-invite-url-with-aria-label.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/room-header.test.tsx"],
    note: "#447。設計 R2。揃える向きは「付けない」。role の無い span の aria-label は読み上げの扱いが揺れ、見えている字と名前が二重になる。",
  },
  {
    id: 485,
    label: "compact を受け取っても見出しに詰めた見た目のクラスを付けない",
    patch: "m485-room-header-compact-class-dropped.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/room-header.test.tsx"],
    note: "#447 段 2。timer のセッションで見出しが通常の高さに戻り、広い幅では「仲間を招く」が消えて招待の欄が開いたまま出る。",
  },
  {
    id: 907,
    label: "invite-ui の vitest 設定が、vi.fn() の呼び出しの記録をテストごとに消さない（clearMocks を外す）",
    patch: "m907-invite-ui-clear-mocks-removed.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/mock-isolation.test.ts"],
    note: RESERVED_900_909 + " " + "#499。vi.mock の工場の vi.fn() の記録が次のテストへ漏れ、ランダムな順で前のテストの呼び出しが残って落ちるテストが出る。このテストは記録をファイルの読み込み時（テストより前）に作り、各テストの前に消えていることを見る。テスト同士の順に頼らないので、ランダムな順でも -t で 1 本だけ流しても検出される。",
  },
  {
    id: 1246,
    label: "招待の URL の span に title を付ける",
    patch: "m1246-invite-url-title-added.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/room-header.test.tsx"],
    note: RESERVED_1240_1249 + " " + "#554 のレビュー。URL の span に title を付けると、触る端末ではツールチップが出ず、読み上げで URL が二重になる。",
  },
  {
    id: 1337,
    label: "コピーの結果でボタンの字を変える（main の形に戻す）",
    patch: "m1337-copy-label-changes.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/room-header.test.tsx"],
    note: RESERVED_1330_1339 + " " + "#554 のレビュー。ボタンの幅が変わり、折り返しで見出しの段数が変わる。E2E はコピー失敗の前後で見出しの高さが変わって赤。",
  },
  {
    id: 1359,
    label: "コピーの結果の読み上げの知らせ（aria-live）を消す",
    patch: "m1359-copy-live-region-removed.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/room-header.test.tsx"],
    note: RESERVED_1350_1359 + " " + "#554 のレビュー。見える知らせだけが残り、読み上げ利用者に結果が伝わらない。",
  },
  {
    id: 1360,
    label: "コピーの見える知らせを読み上げから隠さない",
    patch: "m1360-copy-note-not-aria-hidden.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/room-header.test.tsx"],
    note: RESERVED_1360_1369 + " " + "#554 のレビュー。見える知らせが読み上げの知らせと二重に読まれる。",
  },
  {
    id: 1977,
    label: "ダイアログからコピーするときも一時欄を body に置く",
    patch: "m1977-copy-temp-field-outside-dialog.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/use-copy-text.test.ts"],
    note: "#637。モーダルの外にある一時欄では文字を選択できず、記録を持ち出せない。",
  },
  {
    id: 2212,
    label: "コピー失敗の保持を選んでも2秒で消す",
    patch: "m2212-copy-text-clear-persistent-failure.patch",
    pkg: "packages/invite-ui",
    tests: ["tests/use-copy-text.test.ts"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。選択する前に Markdown の手動選択欄が消える。",
  },
];
