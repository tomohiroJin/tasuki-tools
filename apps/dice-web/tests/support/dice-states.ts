// 台本つきの偽の WebSocket は共有（`@tasuki/test-css/scripted-web-socket`）。ここには、このアプリの固定データだけを残す
import { fireEvent, screen } from '@testing-library/react';
import type { DiceView, RollView } from '@tasuki/dice-core';

export { ScriptedWebSocket, latestSocket } from '@tasuki/test-css/scripted-web-socket';

/** 端末に置く復帰の組（玄関と同じ鍵 `tasuki:resume:<コード>`）。 */
export const RESUME = { code: 'R1', participantId: 'p1', resumeToken: 't1', displayName: 'あや' };

export const JOINED = { type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' };

export const ROSTER_FRAME = {
  type: 'roster',
  room: {
    code: 'R1',
    participants: [
      { participantId: 'p1', displayName: 'あや', presence: 'online', tools: ['dice'] },
      { participantId: 'p2', displayName: 'ゆう', presence: 'online', tools: ['dice'] },
    ],
  },
};

/** 1 つの振りの見え方（既定: あやが 2D6+1 を振り、4 と 3 が出た。転がる時間 1000ms・受け取った経過 0） */
export function rollView(over: Partial<RollView> = {}): RollView {
  return {
    id: 'r1',
    by: { id: 'p1', name: 'あや' },
    expr: '2D6+1',
    dice: [
      { sides: 6, color: 'ruby', value: 4 },
      { sides: 6, color: 'ruby', value: 3 },
    ],
    modifier: 1,
    total: 8,
    secret: false,
    revealed: false,
    durationMs: 1000,
    elapsedMs: 0,
    ...over,
  };
}

/** 他人（ゆう）が伏せて振った未公開の振り。出目・合計はキーごと無い（サーバーの投影と同じ形） */
export function hiddenRoll(over: Partial<RollView> = {}): RollView {
  return {
    id: 'r2',
    by: { id: 'p2', name: 'ゆう' },
    expr: '1D20',
    dice: [{ sides: 20, color: 'ruby' }],
    modifier: 0,
    secret: true,
    revealed: false,
    durationMs: 800,
    elapsedMs: 0,
    ...over,
  };
}

export function diceView(rolls: RollView[], you = 'p1'): DiceView {
  return { you, rolls };
}

export function diceFrame(rolls: RollView[], you = 'p1') {
  return { type: 'dice', state: diceView(rolls, you) };
}

/**
 * ログを開いて、ログの領域（名前「ログ」の region）を返す（#769。ログは既定で閉じている）。
 * 広い幅（脇のタブ）はタブ「ログ N」を、積む幅（下からのシート）はボタン「ログ N」を押す。jsdom の既定は積む幅
 */
export function openLog(): HTMLElement {
  const tab = screen.queryByRole('tab', { name: /^ログ/ });
  fireEvent.click(tab ?? screen.getByRole('button', { name: /^ログ/ }));
  return screen.getByRole('region', { name: 'ログ' });
}
