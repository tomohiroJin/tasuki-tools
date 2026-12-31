/**
 * メモ（#956）の UI 文言のすべて。
 *
 * **画面（`.tsx`）に日本語を直書きしない。** `tests/copy-fits-font-base.test.ts` が、ここにある
 * 文言（関数は仮の名前で呼んだ結果）を書体の常用の層（base）に当てて守っている。
 * 断られた理由の文は memo-core の文言表（`memoErrorMessageFor`）が持つ。
 */

export const PAGE_HEADING = 'メモ';

/** 操作の失敗の一言を閉じる */
export const CLOSE_BUTTON = '閉じる';

/** 一覧（スクロールする領域）の読み上げ名 */
export const LIST_LABEL = 'メモの一覧';
export const EMPTY_LIST = 'まだメモはありません。調べたことや決めたことを、下の欄に書いて足してください';
/** キーワードと内容の両方がある 1 件の間の印 */
export const SEPARATOR = '…';

export const COMPOSER_LABEL = 'メモを足す';
export const KEYWORD_LABEL = 'キーワード';
export const BODY_LABEL = '内容';
export const ADD_BUTTON = '足す';
/** 入力欄のそばに常に出す 2 つの文（設計 §5）。文ごとに「。」で終える */
export const NOTICE_EPHEMERAL = 'このメモはルームが消えると消えます。';
export const NOTICE_SECRET = 'パスワードやトークンを書かないでください。';

/** 状態の行（入力欄の上の 1 行） */
export const REJOINING = '参加し直しています…';
export const unsentCount = (count: number): string => `${count} 件を足せていません`;
export const SEE_BUTTON = '見る';

/** 足せなかった・返事の来なかった 1 件の欄の名前と操作 */
export const UNSENT_LABEL = '足せていないメモ';
export const RESTORE_BUTTON = '欄に戻す';
export const DISCARD_BUTTON = '消す';
export const RESTORE_BLOCKED = '欄に書きかけがあるので、欄を空にすると戻せます';
/** 返事が遅い 1 件に添える */
export const SENDING = '送っています';
export const UNCONFIRMED = '返事が来る前に接続が切れたので、足せたか分かりません。一覧を見てから戻してください';

/** ほかの人が足した知らせ（画面の読み上げ） */
export const ADDED_ONE = (name: string, text: string): string => `${name}さんが足しました: ${text}`;
export const addedMany = (count: number): string => `ほかの人が ${count} 件足しました`;
