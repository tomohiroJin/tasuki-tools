import { describe, expect, it } from 'vitest';
import { parseDiceWebMessage } from '../src/server-message';
import { diceFrame, rollView } from './support/dice-states';

const parse = (msg: unknown): ReturnType<typeof parseDiceWebMessage> => parseDiceWebMessage(JSON.stringify(msg));

/**
 * @requirements #725 設計 §4.3（境界の型安全。見分ける順は topic → dice → ハブ）
 */
describe('parseDiceWebMessage', () => {
  it('Given dice のフレーム / When 読む / Then dice として返る', () => {
    const parsed = parse(diceFrame([rollView()]));
    expect(parsed?.type).toBe('dice');
    if (parsed?.type === 'dice') expect(parsed.state.rolls[0]?.id).toBe('r1');
  });

  it('Given 伏せた振り（value・total が無い） / When 読む / Then dice として返る', () => {
    const hidden = { id: 'r2', by: { id: 'p2', name: 'ゆう' }, expr: '1D20', dice: [{ sides: 20, color: 'ruby' }], modifier: 0, secret: true, revealed: false, durationMs: 800, elapsedMs: 0 };
    expect(parse(diceFrame([hidden as never]))?.type).toBe('dice');
  });

  it('Given topic のフレーム / When 読む / Then topic として返る（dice より先に見分ける）', () => {
    const parsed = parse({ type: 'topic', state: { topic: null, generating: false, degraded: false, aiUnlocked: false } });
    expect(parsed?.type).toBe('topic');
  });

  it('Given エラーフレーム / When 読む / Then コードと文言を持つ error として返る', () => {
    const parsed = parse({ type: 'error', code: 'DICE_STILL_ROLLING', message: '前のダイスが止まるまで待ってください' });
    expect(parsed).toEqual({ type: 'error', code: 'DICE_STILL_ROLLING', message: '前のダイスが止まるまで待ってください' });
  });

  it('Given room.joined（ハブの応答） / When 読む / Then そのまま返る', () => {
    expect(parse({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' })?.type).toBe('room.joined');
  });

  it('Given 面の数が決まりの外の dice フレーム / When 読む / Then 捨てる（null）', () => {
    const bad = rollView({ dice: [{ sides: 7 as never, color: 'ruby', value: 3 }] });
    expect(parse(diceFrame([bad]))).toBeNull();
  });

  it('Given 壊れた JSON / When 読む / Then null', () => {
    expect(parseDiceWebMessage('{not json')).toBeNull();
  });

  it('Given 知らない type / When 読む / Then null', () => {
    expect(parse({ type: 'unknown' })).toBeNull();
  });
});
