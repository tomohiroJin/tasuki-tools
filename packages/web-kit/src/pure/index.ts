/**
 * `@tasuki/web-kit/pure` —— web アプリをまたいで共有する純粋な関数（`docs/adr/0015` の追記（2026-11-30・#723））。
 * web アプリの純粋判断・端末 I/O・同期フック・画面から読んでよい。
 *
 * **ここに置くものは何も読まない**（React・DOM・時計・乱数・`@tasuki/*`・web-kit のほかの入口）。
 * 向きは `scripts/lib/layer-direction.mjs` の許可表（`web-kit/pure`）が見る。
 * 入れてよいのは、2 つ以上のアプリが使う 20 行以上の同じ知識だけ（`docs/adr/0007`）。
 *
 * **`export *` を書かない**（`scripts/audit-public-surface.mjs`）。
 */
export { formatDateTime } from './date-time.js';
