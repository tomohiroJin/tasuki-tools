import { describe, expect, it } from 'vitest';
import { historyPathFor, hubPathFor, parseRoute } from '../src/router';

/**
 * ルーレットの入口は玄関の札（`/roulette/?room=CODE`）だけである（`docs/adr/0018`）。
 *
 * @requirements #94 spec §5.6
 */
describe('ルーレットの URL', () => {
  // 解析と玄関への道の表は `packages/room-core/tests/room-route.test.ts`（#470）。ここは BASE の結線だけ。
  it('Given 自アプリの玄関の札 / When 開く / Then そのルームの画面になる', () => {
    expect(parseRoute('/roulette/', '?room=R1')).toEqual({ name: 'room', roomCode: 'R1' });
  });

  it('Given 他アプリの玄関の札 / When 開く / Then 入口ではないので玄関のそのルームへ送る', () => {
    const other = '/topic/';
    expect(parseRoute(other, '?room=R1')).toEqual({ name: 'redirect', to: '/?room=R1' });
  });

  it('Given 知らない下位パス / When 開く / Then 玄関へ送り返す', () => {
    expect(parseRoute('/roulette/room/R1', '')).toEqual({ name: 'redirect', to: '/' });
  });

  it('Given ?view=history（#671）/ When 開く / Then ルームのコードが無くても記録の画面になり、room は戻る道に預かるだけ', () => {
    expect(parseRoute('/roulette/', '?view=history')).toEqual({ name: 'history', roomCode: null });
    expect(parseRoute('/roulette', '?view=history&room=R1')).toEqual({ name: 'history', roomCode: 'R1' });
    expect(parseRoute('/roulette/', '?room=R1&view=history')).toEqual({ name: 'history', roomCode: 'R1' });
  });

  it('Given 知らない view・知らない下位パスの view=history / When 開く / Then 今までどおり', () => {
    expect(parseRoute('/roulette/', '?room=R1&view=other')).toEqual({ name: 'room', roomCode: 'R1' });
    expect(parseRoute('/roulette/x', '?view=history')).toEqual({ name: 'redirect', to: '/' });
  });

  it('Given 記録への道 / When 組み立てる / Then コードがあれば運ぶ', () => {
    expect(historyPathFor(null)).toBe('/roulette/?view=history');
    expect(historyPathFor('R1')).toBe('/roulette/?view=history&room=R1');
  });

  it('Given 抜けた理由 / When 玄関のそのルームを組み立てる / Then 理由を ?left= で運ぶ', () => {
    expect(hubPathFor('R1', 'self')).toBe('/?room=R1&left=self');
  });
});
