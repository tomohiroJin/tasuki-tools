/**
 * 「ルームが消えるまで」の数字が、同期サーバーの既定と一致することを確かめる（#738・S6）。
 * 「30 分」はページのいちばん大事な数字。landing は tasuki-sync を import できない（層）ので、字で読む
 * （`caddy-fragment-order.test.ts` が `deploy/` を読むのと同じ形）。
 */
import { readFileSync } from 'node:fs';
import { findRepoRoot } from '../support/repo-root.js';
import { describe, expect, it } from 'vitest';
import { RECLAIM_SWEEP_MINUTES, ROOM_IDLE_MINUTES } from '../../src/site/room-lifetime.js';

const ROOT = findRepoRoot() + '/';
const read = (path: string): string => readFileSync(ROOT + path, 'utf8');

/** `1_800_000` のような数字の区切りを外して数にする。 */
const toNumber = (digits: string): number => Number(digits.replaceAll('_', ''));

describe('ルームの寿命は同期サーバーの既定と一致する', () => {
  it('Given 同期サーバーの config.ts / When ROOM_IDLE_TTL_MS の既定を字で読む / Then ROOM_IDLE_MINUTES × 60000 と等しい', () => {
    const m = read('apps/tasuki-sync/src/config.ts').match(/roomIdleTtlMs:\s*intEnv\(env\["ROOM_IDLE_TTL_MS"\],\s*([\d_]+)\)/);
    expect(m, 'config.ts に ROOM_IDLE_TTL_MS の既定が見つからない').not.toBeNull();
    expect(toNumber(m![1]!)).toBe(ROOM_IDLE_MINUTES * 60_000);
  });

  it('Given create-sync-server.ts / When RECLAIM_SWEEP_MS を字で読む / Then RECLAIM_SWEEP_MINUTES × 60000 と等しい', () => {
    const m = read('apps/tasuki-sync/src/create-sync-server.ts').match(/const RECLAIM_SWEEP_MS\s*=\s*([\d_]+);/);
    expect(m, 'create-sync-server.ts に RECLAIM_SWEEP_MS が見つからない').not.toBeNull();
    expect(toNumber(m![1]!)).toBe(RECLAIM_SWEEP_MINUTES * 60_000);
  });

  it('Given deploy/timer/env.example / When ROOM_IDLE_TTL_MS= を読む / Then 同じ値', () => {
    const m = read('deploy/timer/env.example').match(/^ROOM_IDLE_TTL_MS=(\d+)$/m);
    expect(m, 'env.example に ROOM_IDLE_TTL_MS= が見つからない').not.toBeNull();
    expect(Number(m![1])).toBe(ROOM_IDLE_MINUTES * 60_000);
  });
});
