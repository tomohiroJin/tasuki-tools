/**
 * 見積もりの記録（#93・spec §4.1）の画面の文言。
 *
 * **書体の base 層に収める**（2026-10-17 に実測。`tests/estimate-copy-fits-font-base.test.ts` が守る）。
 * 「点」「枚」は base 層に無いので使わない（「限」は 2026-12-08 に base 層へ足した。言葉はそのまま。「目」は #725 で、「無」「長」「時」「刻」「上」はそれ以前から、いまは base 層にある。2026-12-06 に実測。この文言は変えていない）。
 * サーバーのエラー文言（`estimate-not-found` / `estimate-open`）は `poker-core` の
 * `messageForRoundError` が持つので、ここには置かない。
 */
export const ESTIMATE_LOG_HEADING = '見積もりの記録';
export const ESTIMATE_ITEM_LABEL = 'いま見積もっているもの';
export const ESTIMATE_OPEN = '見積もり中';
export const ESTIMATE_NO_POINTS = 'ポイントなし';
export const ESTIMATE_POINTS_LABEL = 'ポイント（任意）';
export const ESTIMATE_CHANGE_POINTS = 'ポイントを変える';
export const NEXT_ITEM = '次のアイテムへ';
export const REVOTE = '再投票';
export const ESTIMATE_LOG_EMPTY = '開票すると、ここに残ります';
export const ESTIMATE_LOG_SHOW_ALL = '記録をすべて見る';
export const ESTIMATE_LOG_COPY = '記録をコピー';
export const ESTIMATE_LOG_COPIED = 'コピーしました';
export const ESTIMATE_LOG_COPY_FAILED = 'コピーできません';
/** コピーに失敗したとき、手で選んで持ち出す欄の名前（#653） */
export const ESTIMATE_LOG_MANUAL_COPY = '手動コピー用の Markdown';
export const ESTIMATE_EXPORT_POINTS = 'ポイント';
/** 記録の切り替え（#427・設計 D）。`aria-pressed` で状態を示すので、文言は状態によって替えない */
export const RECORDING_TOGGLE = '記録する';
/** 閉じた束の名前を後から直す欄のラベル（#427・設計 E） */
export const RENAME_GROUP = 'アイテム名を変える';

/** 名前が空のときは、記録の束の通し番号を題に使う。 */
export function estimateTitle(item: string, number: number): string {
  return item === '' ? `見積もり ${number}` : item;
}

/** 同じアイテムの n 回めの開票。数字の後に半角空白を置く。 */
export function attemptLabel(n: number): string {
  return `${n} 回め`;
}
