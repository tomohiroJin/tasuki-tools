/**
 * 持ち帰りに入れる部品（#741）が読む項目。web-kit が自分で持つ型で、room-core の型は読まない
 * （web-kit は room-core・protocol を読まない。`audit-dependency-direction`。`room-call-view.ts` と同じ考え）。
 */

/** 1 つの枠の「入れる」の状態。 */
export type TakeawayPutStatus =
  | 'idle'
  | 'sending'
  | 'stored'
  | 'too-large'
  | 'full'
  | 'too-soon'
  | 'failed';

/**
 * 道具の画面が持ち帰りに入れる口。同期フック（`useToolRoomSync`・poker と timer は自前のフックで `useTakeawayPut`）が作り、
 * 画面は部品 `TakeawayPutButton` へ渡すだけ。
 */
export interface TakeawayPort {
  /** その枠へ、いま画面に見えている Markdown を入れる。送れなければ溜めずに `failed`。 */
  put(slot: string, markdown: string): void;
  /** その枠のいまの状態。 */
  statusOf(slot: string): TakeawayPutStatus;
}
