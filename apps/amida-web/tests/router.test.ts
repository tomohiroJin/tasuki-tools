import { describe, expect, it } from 'vitest';
import { hubPathFor, parseRoute } from '../src/router';

/**
 * あみだくじの入口は玄関の札（`/amida/?room=CODE`）だけである（`docs/adr/0018`）。
 * 解析と玄関への道の表は `packages/room-core/tests/room-route.test.ts`。ここは BASE の結線だけ。
 *
 * @requirements #735 設計 §6.1（公開パスは /amida/）
 */
describe('あみだくじの URL', () => {
  it('Given 自アプリの玄関の札 / When 開く / Then そのルームの画面になる', () => {
    expect(parseRoute('/amida/', '?room=R1')).toEqual({ name: 'room', roomCode: 'R1' });
  });

  it('Given ルームのコードの無い URL / When 開く / Then 玄関へ送り返す', () => {
    expect(parseRoute('/amida/', '')).toEqual({ name: 'redirect', to: '/' });
  });

  it('Given 他アプリの玄関の札 / When 開く / Then 玄関のそのルームへ送る', () => {
    expect(parseRoute('/dice/', '?room=R1')).toEqual({ name: 'redirect', to: '/?room=R1' });
  });

  it('Given 抜けた理由 / When 玄関のそのルームを組み立てる / Then 理由を ?left= で運ぶ', () => {
    expect(hubPathFor('R1', 'self')).toBe('/?room=R1&left=self');
  });
});
