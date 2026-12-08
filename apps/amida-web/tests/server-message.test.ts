import { describe, expect, it } from 'vitest';
import { amidaErrorMessageFor } from '@tasuki/amida-core';
import { amidaErrorText, parseAmidaTakeawayReceipt, parseAmidaWebMessage } from '../src/server-message';
import { amidaFrame, pickingRound, revealedRound } from './support/amida-states';

const parse = (msg: unknown): ReturnType<typeof parseAmidaWebMessage> => parseAmidaWebMessage(JSON.stringify(msg));

/**
 * @requirements #735 設計 §6.2（境界の型安全。見分ける順は topic → amida → ハブ）
 */
describe('parseAmidaWebMessage', () => {
  it('Given 回の無い amida のフレーム / When 読む / Then amida として返り、開いている人を持つ', () => {
    const parsed = parse(amidaFrame(null));
    expect(parsed).toEqual({ type: 'amida', state: { round: null, present: [{ id: 'p1', name: 'あや' }, { id: 'p2', name: 'ゆう' }] } });
  });

  it('Given 伏せた選ぶ段（destinations のキーが無い） / When 読む / Then amida として返り、キーは無いまま', () => {
    const parsed = parse(amidaFrame(pickingRound()));
    expect(parsed?.type).toBe('amida');
    if (parsed?.type === 'amida') expect(parsed.state.round).not.toHaveProperty('destinations');
  });

  it('Given 開いた回 / When 読む / Then 結果を持つ', () => {
    const parsed = parse(amidaFrame(revealedRound()));
    if (parsed?.type !== 'amida') throw new Error('amida として読めない');
    expect(parsed.state.round?.result?.owners).toEqual(['p2', 'p3', 'p1']);
  });

  it('Given topic のフレーム / When 読む / Then topic として返る（amida より先に見分ける）', () => {
    const parsed = parse({ type: 'topic', state: { topic: null, generating: false, degraded: false, aiUnlocked: false } });
    expect(parsed?.type).toBe('topic');
  });

  it('Given エラーフレーム / When 読む / Then error として返る', () => {
    expect(parse({ type: 'error', code: 'AMIDA_LINE_TAKEN', message: 'x' })).toEqual({ type: 'error', code: 'AMIDA_LINE_TAKEN', message: 'x' });
  });

  it('Given 段が決まりの外の amida フレーム / When 読む / Then 捨てる（null）', () => {
    expect(parse(amidaFrame(pickingRound({ phase: 'done' as never })))).toBeNull();
  });

  it('Given 壊れた JSON・知らない type / When 読む / Then null', () => {
    expect(parseAmidaWebMessage('{not json')).toBeNull();
    expect(parse({ type: 'unknown' })).toBeNull();
  });

  it('Given 持ち帰りの受け取り / When 見分ける / Then 中身を返す', () => {
    expect(parseAmidaTakeawayReceipt(JSON.stringify({ type: 'takeaway.receipt', slot: 'result', result: 'stored' }))).toEqual({
      type: 'takeaway.receipt',
      slot: 'result',
      result: 'stored',
    });
  });
});

describe('エラーの文言', () => {
  it('Given あみだのコード / When 文言にする / Then amida-core の文言（サーバーの文に依らない）', () => {
    expect(amidaErrorText('AMIDA_QUOTA_REACHED', '古い文')).toBe(amidaErrorMessageFor('AMIDA_QUOTA_REACHED'));
  });

  it('Given 知らないコード / When 文言にする / Then サーバーの文のまま', () => {
    expect(amidaErrorText('SOMETHING_NEW', 'サーバーの文')).toBe('サーバーの文');
  });
});
