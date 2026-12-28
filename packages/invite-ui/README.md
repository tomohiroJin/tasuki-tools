# @tasuki/invite-ui

招待のコピー・QR 生成を行う React フックと、それを組んだ見出しの部品（`RoomHeader`）、コピーに失敗したときに手で選ぶ欄（`useManualCopy`・`ManualCopyField`）。
画面は URL・ルームコード・コピーする文を渡し、結果を表示する。ドメインや同期クライアントには依存しない。

- `useCopyText(text, { keepFailure? })` — `copy()` と `state`（`idle` / `done` / `failed`）。
  Clipboard API、従来のコピーの順に試す。`failed` の場合は手動コピーを案内する。
  コピー結果は既定で2秒後に消える。`keepFailure: true` を指定すると、失敗後に文字列を表示して手動で選べる。
- `useManualCopy(text)` — `copy()`・`state`・`manualOpen`。「Markdown でコピー」の類で使う。`manualOpen` は失敗した試みで真になり、成功した試みで偽になる。
  文が変わって `state` が `idle` に戻っても真のまま（選んでいる途中で欄を消さない）。開いているかは呼んだ部品が持つので、
  部品が外れると閉じる。外れても残す画面（checkin の卓）は `useCopyText` を使って外で持つ。
- `ManualCopyField({ label, value, rows, className })` — 手で選ぶ読むだけの欄。フォーカスで全文を選ぶ。出すかどうか・置き場・見た目は呼ぶ側が決める。
- `useInviteQr(url, enabled)` — `dataUrl` と `failed`。
  `enabled` が真になってから qrcode を読み込む。生成失敗時も URL を残す。

- `RoomHeader` — ルーム画面の見出し・戻るリンク・ルームコード・参加用 URL を 1 つに組んだ部品（#447 段 1）。
  QR は普段は閉じておき、開くまで qrcode を読まない。文言の正本は `room-header-copy.ts` の `ROOM_HEADER_TEXT`。
  DOM は `RoomHeader.tsx` が組み、見た目は `packages/ui` の `room-header.css` が持つ。
  `compact`（#447 段 2）は詰めた見た目で、全幅で招待の行を「仲間を招く」でたたむ。40rem 未満では道具名を目に出さず読み上げに残し、1 行にする。timer のセッションと完了の画面が使う（ロビーは通常の見た目）。

選択画面では「参加用 URL をコピー」「QR コードを表示」から共有できる。
ルーム画面（5 つのアプリ）の招待リンクのコピーと QR は、`RoomHeader` を通して同じ処理を使う。

配置の判断: [ADR-0020](../../docs/adr/0020-invite-browser-operations.md)。
