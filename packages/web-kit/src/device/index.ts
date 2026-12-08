/**
 * `@tasuki/web-kit/device` —— web アプリをまたいで共有する端末 I/O（`docs/adr/0015` の追記（2026-11-30・#723））。
 * web アプリの端末 I/O・同期フック・画面から読んでよい。**純粋判断からは読まない**（型だけでも読まない）。
 *
 * **ここに置くものは React を読まない。** web-kit の中では `./pure` だけを読める。
 * 検査が見るのは **import の辺だけ**: `scripts/lib/layer-direction.mjs` の許可表（`web-kit/device`）が、`./pure` 以外の
 * `@tasuki/*`・web-kit のほかの入口・`react`・`react-dom`・`partysocket` を読む辺を止める。
 * ほかの外部パッケージと、本文（時計・乱数・DOM の使い方）は見ない（端末 I/O の置き場なので禁じてもいない）。
 * これを読むアプリのファイルは、`WEB_IO_FILES`（名指しの宣言）に載せる。
 * 入れてよいのは、2 つ以上のアプリが使う 20 行以上の同じ知識だけ（`docs/adr/0007`）。
 *
 * **`export *` を書かない**（`scripts/audit-public-surface.mjs`）。
 */
export { audioContextCtor, createFirstGestureHook, createSharedAudioContext, scheduleTones, type SharedAudioContext } from './audio-context.js';
export { openDatabase, requestInStore } from './indexed-db.js';
export { MINI_WINDOW_SIZE, copyRootAttributes, copyStylesInto, isMiniWindowSupported, requestMiniWindow, watchRootAttributes } from './mini-window.js';
export { readVersionedList, safeLocalStorage, writeVersionedList, type Migrations, type VersionedListRead } from './versioned-list.js';
