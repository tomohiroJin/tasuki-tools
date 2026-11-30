import { describe, expect, it } from 'vitest';
import { historyPathFor, hubPathFor, parseRoute } from '../src/router';

/**
 * 進行タイマーの入口は玄関の札（`/agenda/?room=CODE`）だけである（`docs/adr/0018`）。
 *
 * @requirements #429 spec §5.6
 */
describe('進行タイマーの URL', () => {
  // 解析と玄関への道の表は `packages/room-core/tests/room-route.test.ts`（#470）。ここは BASE の結線だけ。
  it('Given 自アプリの玄関の札 / When 開く / Then そのルームの画面になる', () => {
    expect(parseRoute('/agenda/', '?room=R1')).toEqual({ name: 'room', roomCode: 'R1' });
  });

  it('Given 他アプリの玄関の札 / When 開く / Then 入口ではないので玄関のそのルームへ送る', () => {
    const other = '/topic/';
    expect(parseRoute(other, '?room=R1')).toEqual({ name: 'redirect', to: '/?room=R1' });
  });

  it('Given 知らない下位パス / When 開く / Then 玄関へ送り返す', () => {
    expect(parseRoute('/agenda/room/R1', '')).toEqual({ name: 'redirect', to: '/' });
  });

  it('Given 抜けた理由 / When 玄関のそのルームを組み立てる / Then 理由を ?left= で運ぶ', () => {
    expect(hubPathFor('R1', 'self')).toBe('/?room=R1&left=self');
  });

  // 端末の記録（#671）。ルームの接続を持たないので、コードが無くても開ける。
  it('Given /agenda/?view=history / When 開く / Then 記録の画面（コードは無し）', () => {
    expect(parseRoute('/agenda/', '?view=history')).toEqual({ name: 'history', roomCode: null });
    expect(parseRoute('/agenda', '?view=history')).toEqual({ name: 'history', roomCode: null });
  });

  it('Given ?view=history&room=R1 / When 開く / Then 記録の画面で、コードは戻る道のために預かるだけ', () => {
    expect(parseRoute('/agenda/', '?view=history&room=R1')).toEqual({ name: 'history', roomCode: 'R1' });
    expect(parseRoute('/agenda/', '?room=R1&view=history')).toEqual({ name: 'history', roomCode: 'R1' });
  });

  it('Given ルームの札に別の view / When 開く / Then 記録の画面にならず、今までどおりルーム', () => {
    expect(parseRoute('/agenda/', '?room=R1&view=other')).toEqual({ name: 'room', roomCode: 'R1' });
  });

  it('Given 下位パスの ?view=history / When 開く / Then 記録の画面にならず玄関へ送り返す', () => {
    expect(parseRoute('/agenda/room/R1', '?view=history')).toEqual({ name: 'redirect', to: '/' });
  });

  it('Given 記録の画面への URL / When 組み立てる / Then コードがあれば戻る道のために運ぶ', () => {
    expect(historyPathFor(null)).toBe('/agenda/?view=history');
    expect(historyPathFor('R 1')).toBe('/agenda/?view=history&room=R+1');
  });
});
