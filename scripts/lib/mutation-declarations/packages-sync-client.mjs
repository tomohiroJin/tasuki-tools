/**
 * 変異の宣言のうち、置き場（`pkg`）が `packages/sync-client` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */
import {
  RESERVED_2400_2429,
} from "./reservations.mjs";

export const PKG_MUTATIONS = [
  {
    id: 2422,
    label: "SyncConnection.send が、溜めたコマンドを「その場で送った」と返す",
    patch: "m2422-connection-send-reports-queued-as-sent.patch",
    pkg: "packages/sync-client",
    tests: ["tests/connection.test.ts"],
    note: RESERVED_2400_2429 + " " + "#642 の再確認。呼び手が、繋ぎ直しで流れる送信と応答ごと失われた送信を区別できない。",
  },
];
