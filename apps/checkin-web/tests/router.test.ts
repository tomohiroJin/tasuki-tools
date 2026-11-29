import { describe, expect, it } from 'vitest';
import { historyPathFor, hubPathFor, parseRoute } from '../src/router';

/** @requirements #671（この端末の記録は `?view=history`。ルームのコードは戻る道のためだけ） */
describe('この端末の記録の URL', () => {
  it('Given ?view=history だけ / When 開く / Then コードの無い記録の画面になる', () => {
    expect(parseRoute('/checkin/', '?view=history')).toEqual({ name: 'history', roomCode: null });
    expect(parseRoute('/checkin', '?view=history')).toEqual({ name: 'history', roomCode: null });
  });

  it('Given ?view=history&room=R1 / When 開く / Then 戻る道のコードを預かる（ルームの画面にはならない）', () => {
    expect(parseRoute('/checkin/', '?view=history&room=R1')).toEqual({ name: 'history', roomCode: 'R1' });
  });

  it('Given 知らない下位パスの ?view=history / When 開く / Then 玄関へ送る', () => {
    expect(parseRoute('/checkin/x', '?view=history')).toEqual({ name: 'redirect', to: '/' });
  });

  it('Given room だけ / When 開く / Then 今までどおりルームの画面', () => {
    expect(parseRoute('/checkin/', '?room=R1&view=other')).toEqual({ name: 'room', roomCode: 'R1' });
  });

  it('Given コードの有無 / When 記録への URL を作る / Then コードは運ぶだけで、無ければ付けない', () => {
    expect(historyPathFor(null)).toBe('/checkin/?view=history');
    expect(historyPathFor('R 1')).toBe('/checkin/?view=history&room=R+1');
  });
});

/**
 * Check-in Cards の入口は玄関の札（`/checkin/?room=CODE`）だけである（`docs/adr/0018`）。
 *
 * @requirements #406 spec §5.6
 */
describe('Check-in Cards の URL', () => {
  // 解析と玄関への道の表は `packages/room-core/tests/room-route.test.ts`（#470）。ここは BASE の結線だけ。
  it('Given 自アプリの玄関の札 / When 開く / Then そのルームの画面になる', () => {
    expect(parseRoute('/checkin/', '?room=R1')).toEqual({ name: 'room', roomCode: 'R1' });
  });

  it('Given 他アプリの玄関の札 / When 開く / Then 入口ではないので玄関のそのルームへ送る', () => {
    const other = '/topic/';
    expect(parseRoute(other, '?room=R1')).toEqual({ name: 'redirect', to: '/?room=R1' });
  });

  it('Given 知らない下位パス / When 開く / Then 玄関へ送り返す', () => {
    expect(parseRoute('/checkin/room/R1', '')).toEqual({ name: 'redirect', to: '/' });
  });

  it('Given 抜けた理由 / When 玄関のそのルームを組み立てる / Then 理由を ?left= で運ぶ', () => {
    expect(hubPathFor('R1', 'self')).toBe('/?room=R1&left=self');
  });
});
