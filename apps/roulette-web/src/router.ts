/**
 * URL からルートを決める（#94・`docs/adr/0018`）。
 *
 * 入口は玄関の札（`/roulette/?room=CODE`）だけである。解析と玄関への道は
 * `@tasuki/room-core` に寄せてある（#470）。ここは BASE を渡す薄い結線と、
 * `location` を触る `redirectTo`（テストが `vi.mock` で差し替える）だけを持つ。
 *
 * もう 1 つの入口は「この端末の記録」（#671・`?view=history`）。ルームの接続を持たないので、ルームのコードが無くても開ける。
 */
import { parseRoomRoute, type RoomRoute } from '@tasuki/room-core';

export { roomHubPath as hubPathFor } from '@tasuki/room-core';
/** `history` = 「この端末の記録」。`roomCode` は戻る道のためだけに預かる（接続しない） */
export type Route = RoomRoute | { name: 'history'; roomCode: string | null };

const BASE = '/roulette';
const HISTORY_VIEW = 'history';

export function parseRoute(pathname: string, search = ''): Route {
  const params = new URLSearchParams(search);
  // アプリの置き場そのもの（`/roulette` か `/roulette/`）の `?view=history` だけ。知らない下位パスは今までどおり玄関へ送る
  if (params.get('view') === HISTORY_VIEW && (pathname === BASE || pathname === `${BASE}/`)) {
    return { name: 'history', roomCode: params.get('room') || null };
  }
  return parseRoomRoute(BASE, pathname, search);
}

/** 「この端末の記録」への URL。ルームの画面から行くときは、戻る道のためにコードを運ぶ。 */
export function historyPathFor(roomCode: string | null): string {
  const params = new URLSearchParams({ view: HISTORY_VIEW });
  if (roomCode !== null) params.set('room', roomCode);
  return `${BASE}/?${params.toString()}`;
}

/**
 * 別の URL へ**置き換えて**移動する（履歴に残らない）。遷移はこのモジュールに閉じる
 * （テストは `vi.mock` で差し替える）。`assign` だと戻るボタンで送り返しの往復になる
 * （poker-web の `router.ts` と同じ理由）。
 */
export function redirectTo(to: string): void {
  location.replace(to);
}
