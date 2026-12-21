/**
 * 前の盤といまの盤から読み上げる一言（`announcementFor`）の、直前の進みの取り消し（#771）の分。
 * ルームを通した流れは `agenda-room.test.tsx`。
 *
 * @requirements #771
 */
import { describe, expect, it } from 'vitest';
import { announcementFor } from '../src/hooks/use-run-signals';
import { UNDONE_ANNOUNCE, announceStep, backedNotice } from '../src/copy';
import { Driver, MIN } from './support/agenda-states';

describe('announcementFor の取り消し', () => {
  it('Given 次へで進んだ盤 / When 取り消されて前のステップへ戻った盤になる / Then 取り消したと、戻ったステップの名前を読み上げる', () => {
    const d = new Driver([5, 7]).next(1 * MIN);
    const advanced = d.view(1 * MIN + 1000);
    d.undo(1 * MIN + 2000, 's-2');
    const said = announcementFor(advanced, d.view(1 * MIN + 2000), false);
    expect(said).toContain(UNDONE_ANNOUNCE);
    expect(said).toContain(announceStep('S1'));
  });

  it('Given 終了した盤 / When 取り消されて最後のステップへ戻った盤になる / Then 取り消したと読み上げる', () => {
    const d = new Driver([5]).next(1 * MIN);
    const finished = d.view(1 * MIN + 1000);
    d.undo(1 * MIN + 2000, null);
    expect(announcementFor(finished, d.view(1 * MIN + 2000), false)).toContain(UNDONE_ANNOUNCE);
  });

  it('Given 済んだステップへ戻った / When 前の盤といまの盤を比べる / Then 戻り先の名前で「戻りました」と読み、取り消したとは言わない', () => {
    const d = new Driver([5, 7, 9]).next(1 * MIN).next(2 * MIN);
    const before = d.view(2 * MIN + 1000);
    d.back(2 * MIN + 2000, 's-1');
    const said = announcementFor(before, d.view(2 * MIN + 2000), false);
    expect(said).toContain(backedNotice('S1'));
    expect(said).not.toContain(UNDONE_ANNOUNCE);
    expect(said).not.toContain(announceStep('S1'));
  });

  it('Given 終了の後から戻った / When 前の盤といまの盤を比べる / Then 戻り先の名前で「戻りました」と読む', () => {
    const d = new Driver([5]).next(1 * MIN);
    const finished = d.view(1 * MIN + 1000);
    d.back(1 * MIN + 2000, 's-1');
    expect(announcementFor(finished, d.view(1 * MIN + 2000), false)).toContain(backedNotice('S1'));
  });

  it('Given 通常の次へ・延長・一時停止 / When 前の盤といまの盤を比べる / Then 取り消したとは読み上げない', () => {
    const d = new Driver([5, 7]);
    const first = d.view(1000);
    d.next(1 * MIN);
    expect(announcementFor(first, d.view(1 * MIN), false)).not.toContain(UNDONE_ANNOUNCE);
    const d2 = new Driver([5, 7]);
    const running = d2.view(1000);
    d2.pause(2000);
    expect(announcementFor(running, d2.view(2000), false)).not.toContain(UNDONE_ANNOUNCE);
  });
});
