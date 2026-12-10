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
  /**
   * このルームのコード。入れた後の「持ち帰りを開く」のリンクを作る（#766）。同期フックが作る口が持つ
   * （道具の画面の 10 か所の呼び出しへ手で渡さない）。持たない口（試験の偽物）ではリンクを出さない。
   */
  readonly roomCode?: string;
  /** その枠へ、いま画面に見えている Markdown を入れる。送れなければ溜めずに `failed`。 */
  put(slot: string, markdown: string): void;
  /** その枠のいまの状態。 */
  statusOf(slot: string): TakeawayPutStatus;
  /**
   * その枠へ**最後に入れた（入れようとした）中身**。入れていなければ `undefined`。枠ごとに口が 1 か所で持つ（#766 の 4 回目）。
   * 部品は「入れた中身」と「今の中身」を比べ、同じ時だけ「入れました」と言う。作り直された部品・別の場所の部品（ポーカーの足とシート）でも同じ答えになる。
   * 持たない口（試験の偽物）では、部品が自分で押した中身だけで比べる。
   */
  putContentOf?(slot: string): string | undefined;
}
