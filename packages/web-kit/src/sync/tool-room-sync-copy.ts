/**
 * ツールの部屋の同期（`useToolRoomSync`）が出す文言（#856）。
 *
 * 正本はこの 1 か所。使う道具はどれも同じ文を出すので、アプリに写しを書かない。
 * poker・timer の「混み合っています」は写さない（「混」「雑」が書体の base 層の外）。
 * base 層に収まるかは `tests/tool-room-sync-copy.test.ts` が測る。
 */
export const TOOL_ROOM_SYNC_TEXT = {
  /** 参加や操作の失敗で、サーバーの文が空のとき */
  defaultError: '操作を完了できませんでした',
  /** 混雑で待って入り直しているとき */
  retryWaiting: '参加を待っています。自動で入り直しています…',
  /** 混雑の試行を使い切ったとき */
  retryExhausted: '参加できません。時間をおいてから再読込してください',
} as const;

/** 混雑の知らせ（上の 2 つのどちらか）を、狭い幅の 1 行に収まる文にする（#956・メモの入力欄の上）。 */
export function retryNoticeLine(notice: string): string {
  return notice === TOOL_ROOM_SYNC_TEXT.retryExhausted ? '参加できません。再読込してください' : '参加を待っています…';
}
