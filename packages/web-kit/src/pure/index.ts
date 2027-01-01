/**
 * `@tasuki/web-kit/pure` —— web アプリをまたいで共有する純粋な関数（`docs/adr/0015` の追記（2026-11-30・#723））。
 * web アプリの純粋判断・端末 I/O・同期フック・画面から読んでよい。
 *
 * **ここに置くものは何も読まない**（React・DOM・時計・乱数・`@tasuki/*`・web-kit のほかの入口）。
 * このうち検査が見るのは次の 2 つだけ。
 *
 * - **import の辺**: `scripts/lib/layer-direction.mjs` の許可表（`web-kit/pure`）が、`@tasuki/*`・web-kit のほかの入口・
 *   `react`・`react-dom`・`partysocket` を読む辺を止める。ほかの外部パッケージ（`valibot`・`node:fs` など）は見ない
 * - **時計・乱数・環境の値の語**: `scripts/audit-domain-side-effects.mjs`（`SHARED_PURE_DIRS`）が、このディレクトリの `.ts` に
 *   その語が字面として現れないことを見る。コメントの中の語も拾うので、説明には「現在時刻」「乱数」と書く
 *
 * **DOM に触らないこと（`window`・`document`・`localStorage` など）は、どの検査も見ていない。** 書いても赤にならないので、
 * レビューで守る（端末に触るものは `../device` に置く）。見ていないことの一覧は `docs/adr/0015` の追記（#723）の「影響」。
 *
 * 入れてよいのは、2 つ以上のアプリが使う 20 行以上の同じ知識だけ（`docs/adr/0007`）。
 *
 * **`export *` を書かない**（`scripts/audit-public-surface.mjs`）。
 */
export { formatDateTime } from './date-time.js';
export { markdownText } from './markdown-text.js';
