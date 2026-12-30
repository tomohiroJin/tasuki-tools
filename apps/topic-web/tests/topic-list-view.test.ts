import { describe, expect, it } from 'vitest';
import type { TopicList } from '@tasuki/topic-core';
import {
  failsList,
  focusAfterRemove,
  IDLE_ADD,
  initialFace,
  planAdd,
  restoreLines,
  settleAdd,
  settleEdit,
  startEdit,
  submitAdd,
  submitEdit,
} from '../src/topic-list-view';

const listOf = (...titles: string[]): TopicList => ({
  items: titles.map((title, i) => ({ id: `t-${i + 1}`, title, votes: null, raised: false })),
  nextId: titles.length + 1,
});

describe('足す行を決める（planAdd）', () => {
  it('Given 長い行と重複 / When 決める / Then 入る行だけを送り、もうある題は数え、残りは理由つきで残す', () => {
    const long = 'あ'.repeat(201);
    expect(planAdd(listOf('a'), `a\nb\n${long}`)).toEqual({
      send: ['b'],
      keep: [{ title: long, reason: 'too-long' }],
      listed: 1,
    });
  });

  it('Given CRLF・タブ・箇条書きの貼り付け / When 決める / Then 1 行 1 件に分かれ、制御文字で落ちない', () => {
    expect(planAdd(listOf(), '・いち\r\n1.\tに\r\n\r\n- さん').send).toEqual(['いち', 'に', 'さん']);
  });

  it('Given 28 件の一覧に 31 行 / When 決める / Then 入る 2 行だけを送り、残りは full', () => {
    const list = listOf(...Array.from({ length: 28 }, (_, i) => `t${i}`));
    const plan = planAdd(list, Array.from({ length: 31 }, (_, i) => `n${i}`).join('\n'));
    expect(plan.send).toEqual(['n0', 'n1']);
    expect(plan.keep).toHaveLength(29);
    expect(plan.keep[0]).toEqual({ title: 'n2', reason: 'full' });
  });
});

describe('戻す字（restoreLines）', () => {
  it('Given 待つ間に書いた字 / When 戻す / Then 戻す行が先で、書いた字は消えない', () => {
    expect(restoreLines('書きかけ', ['a', 'b'])).toBe('a\nb\n書きかけ');
    expect(restoreLines('', ['a'])).toBe('a');
    expect(restoreLines('書きかけ', [])).toBe('書きかけ');
  });
});

describe('足す欄の待ち', () => {
  it('Given 送った / When もう一度送る / Then 送らない（字は残る）', () => {
    const first = submitAdd({ ...IDLE_ADD, text: 'a' }, listOf());
    expect(first.send).toEqual(['a']);
    expect(first.state).toEqual({ text: '', sent: ['a'], rejected: [], listed: 0 });
    const second = submitAdd({ ...first.state, text: 'b' }, listOf());
    expect(second.send).toBeNull();
    expect(second.state.text).toBe('b');
  });

  it('Given 入る行が無い / When 送る / Then 送らず待ちにもしない', () => {
    const r = submitAdd({ ...IDLE_ADD, text: 'a' }, listOf('a'));
    expect(r.send).toBeNull();
    expect(r.state).toEqual({ text: '', sent: null, rejected: [], listed: 1 });
  });

  it('Given 空の欄 / When 送る / Then 何も変わらない', () => {
    expect(submitAdd(IDLE_ADD, listOf())).toEqual({ state: IDLE_ADD, send: null });
  });

  it('Given 受け取りで 1 行が足せなかった / When 受ける / Then その行だけが欄の先頭へ戻る', () => {
    const waiting = { text: 'あとで', sent: ['a', 'b'], rejected: [], listed: 0 };
    expect(settleAdd(waiting, [{ title: 'b', reason: 'full' }], listOf('a'))).toEqual({
      text: 'b\nあとで',
      sent: null,
      rejected: [{ title: 'b', reason: 'full' }],
      listed: 0,
    });
  });

  it('Given 失敗か入り直し / When 受ける / Then 控えた行を全部戻し、一覧にある題は除く', () => {
    const waiting = { text: 'あとで', sent: ['a', 'b'], rejected: [], listed: 0 };
    expect(settleAdd(waiting, null, listOf('a'))).toEqual({ text: 'b\nあとで', sent: null, rejected: [], listed: 0 });
  });

  it('Given 待っていない / When 受ける / Then 同じ参照（二度届いても二度戻さない）', () => {
    expect(settleAdd(IDLE_ADD, null, listOf())).toBe(IDLE_ADD);
  });

  it('Given ほかの操作の失敗のコード / When 足すの失敗かを見る / Then 違う', () => {
    expect(['AI_UNLOCK_FAILED', 'RATE_LIMITED', 'GENERATION_COOLDOWN', 'JOIN_RATE_LIMITED'].map(failsList)).toEqual([false, false, false, false]);
    expect(failsList('INVALID_COMMAND')).toBe(true);
  });
});

describe('直す', () => {
  const list = listOf('a', 'b');
  const editing = startEdit('t-1', 'a');

  it('Given 重複する題 / When 保存 / Then 送らず理由を出し、字は残る', () => {
    const r = submitEdit(list, { ...editing, draft: 'b' });
    expect(r.send).toBeNull();
    expect(r.state?.draft).toBe('b');
    expect(r.state?.error).toContain('同じ話題');
  });

  it('Given 同じ題 / When 保存 / Then 送らず閉じる', () => {
    expect(submitEdit(list, editing)).toEqual({ state: null, send: null });
  });

  it('Given 別の題 / When 保存を 2 回 / Then 1 回だけ送り、欄は閉じない', () => {
    const r = submitEdit(list, { ...editing, draft: ' c ' });
    expect(r.send).toBe('c');
    expect(r.state?.sent).toBe('c');
    expect(submitEdit(list, r.state!).send).toBeNull();
  });

  it('Given 打たずに保存 / When ほかの人が先に直していた / Then 送らず閉じる', () => {
    expect(submitEdit(listOf('先', 'b'), editing)).toEqual({ state: null, send: null });
  });

  it('Given 直せた返事 / When 打ち足していない・打ち足した / Then 閉じる・送った題から直し続ける', () => {
    const waiting = { ...editing, draft: ' c ', sent: 'c' };
    expect(settleEdit(waiting, null, 'c')).toBeNull();
    expect(settleEdit({ ...waiting, draft: 'cd' }, null, 'c')).toEqual({ ...editing, from: 'c', draft: 'cd' });
  });

  it('Given changed の返事 / When 受ける / Then 今の題を from にして、理由と今の題を出す', () => {
    const next = settleEdit({ ...editing, draft: '後', sent: '後' }, 'changed', '先')!;
    expect(next).toMatchObject({ from: '先', draft: '後', sent: null });
    expect(next.error).toContain('ほかの人が直しました');
    expect(next.error).toContain('「先」');
  });

  it('Given ほかの理由の返事 / When 受ける / Then from は変えず、理由を出す', () => {
    const next = settleEdit({ ...editing, draft: 'b', sent: 'b' }, 'duplicate', 'a')!;
    expect(next).toMatchObject({ from: 'a', draft: 'b', sent: null });
    expect(next.error).toContain('同じ話題');
  });
});

describe('消した後のフォーカス（focusAfterRemove）', () => {
  it('Given 途中・末尾・唯一 / When 消す / Then 次の行・前の行・無し', () => {
    const { items } = listOf('a', 'b', 'c');
    expect(focusAfterRemove(items, 't-2')).toBe('t-3');
    expect(focusAfterRemove(items, 't-3')).toBe('t-2');
    expect(focusAfterRemove(listOf('a').items, 't-1')).toBeNull();
  });
});

describe('最初に出す面（initialFace）', () => {
  it.each([
    ['一覧が空', listOf(), true, 'write'],
    ['一覧があり、書きかけが無い', listOf('a'), true, 'list'],
    ['一覧があり、書きかけがある', listOf('a'), false, 'write'],
  ])('Given %s / When 決める / Then %s', (_label, list, blank, face) => {
    expect(initialFace(list, blank)).toBe(face);
  });
});

describe('もう一覧にある題', () => {
  it('Given サーバーが重複で断った / When 受ける / Then 欄へ戻さず、件数に足す', () => {
    const waiting = { text: '', sent: ['a', 'b'], rejected: [], listed: 1 };
    const refused = [{ title: 'a', reason: 'duplicate' }, { title: 'b', reason: 'full' }] as const;
    expect(settleAdd(waiting, refused, listOf('a'))).toEqual({ text: 'b', sent: null, rejected: [refused[1]], listed: 2 });
  });
});
