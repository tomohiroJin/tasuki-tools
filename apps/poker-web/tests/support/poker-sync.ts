/**
 * `RoomPage` に渡す `PokerSync` の試験用の組み立て（#856）。
 *
 * **守るのは「`PokerSync` に項目を足したとき、直すのがここ 1 か所で済む」こと。**
 * 戻り値の型は `PokerSync` そのもので、`as` を使わない（足りない項目は型検査が落とす）。
 * 試験は、前提が違う項目だけを渡す。
 */
import { vi, type Mock } from 'vitest';
import { clearResumeIdentity, loadResumeIdentity } from '@tasuki/sync-client';
import type { PokerSync } from '../../src/hooks/useSync';

/**
 * 接続済み・入室済みで、ルーム状態はまだ無い `PokerSync`。
 *
 * **復帰の組の読み書き（`storedIdentity` / `forgetIdentity`）は本物を通す。** 偽物にすると、
 * 保存済みの組で入り直す経路（#147）などが「端末の保存を読んでいるか」を確かめられない。
 *
 * 操作は何もしない関数。呼び出しを見る試験は {@link viFns} か自分の `vi.fn()` を渡す。
 * 呼ぶたびに作り直すので、試験どうしで状態を共有しない。
 */
export function makePokerSync(over: Partial<PokerSync> = {}): PokerSync {
  return {
    status: 'open',
    everConnected: true,
    failedAttempts: 0,
    snapshot: null,
    topic: null,
    joinedThisConnection: true,
    error: null,
    syncStale: false,
    notice: 'none',
    departed: null,
    storedIdentity: loadResumeIdentity,
    forgetIdentity: clearResumeIdentity,
    inviteUrl: (roomId: string) => `https://example.test/?room=${roomId}`,
    clearError: () => {},
    joinRoom: () => {},
    checkRoom: () => {},
    vote: () => {},
    reveal: () => {},
    setItem: () => {},
    revote: () => {},
    nextItem: () => {},
    setPoints: () => {},
    setRecording: () => {},
    renameGroup: () => {},
    setSpectator: () => {},
    removeParticipant: () => {},
    exchangeCards: () => {},
    dealAgain: () => {},
    closeGame: () => {},
    ...over,
  };
}

/** `PokerSync` のうち、値を返さない操作の名前。 */
type ActionName = Exclude<
  { [K in keyof PokerSync]-?: PokerSync[K] extends (...args: never[]) => void ? K : never }[keyof PokerSync],
  'storedIdentity' | 'inviteUrl'
>;

/** 名指しした操作を、新しい `vi.fn()` にして返す（{@link makePokerSync} へ広げて渡す）。 */
export function viFns<K extends ActionName>(...names: K[]): Partial<Record<K, Mock>> {
  const fns: Partial<Record<K, Mock>> = {};
  for (const name of names) fns[name] = vi.fn();
  return fns;
}

/** アイテム・参加者・隠しモードの操作。多くの試験がまとめて `vi.fn()` にする組。 */
export const ROOM_ACTIONS = [
  'setItem',
  'revote',
  'nextItem',
  'setPoints',
  'setSpectator',
  'removeParticipant',
  'exchangeCards',
  'dealAgain',
  'closeGame',
] as const;
