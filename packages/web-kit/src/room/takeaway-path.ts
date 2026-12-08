/**
 * 持ち帰りのページの経路（#766・`docs/adr/0018` の 2026-12-09 追記）。玄関（`apps/landing`）と道具の画面の両方が読む 1 か所。
 *
 * 持ち帰りは玄関の中の別の画面で、`/?room=CODE&view=takeaway` で開く（`pathname` は `/` のまま・配信の設定は足さない）。
 * ルームコードには日本語も入る（例: `朝会モブ-a1b2`）ので、`URLSearchParams` に任せて符号化する。
 * web-kit は room-core を読めないので、ここに置く（玄関も web-kit を読む）。
 */

/** 持ち帰りの画面を指す `view` の値。 */
export const TAKEAWAY_VIEW = 'takeaway';

/** 持ち帰りのページの経路（`/?room=CODE&view=takeaway`）。 */
export function takeawayPathFor(roomCode: string): string {
  const params = new URLSearchParams({ room: roomCode, view: TAKEAWAY_VIEW });
  return `/?${params.toString()}`;
}

/** 選択画面の経路（`/?room=CODE`。持ち帰りから戻る先）。 */
export function choicePathFor(roomCode: string): string {
  return `/?${new URLSearchParams({ room: roomCode }).toString()}`;
}

/** URL の `?view=` が持ち帰りを指しているか。 */
export function isTakeawayView(href: string): boolean {
  return new URL(href).searchParams.get('view') === TAKEAWAY_VIEW;
}
