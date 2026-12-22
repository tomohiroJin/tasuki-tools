/**
 * 直前の進みの取り消しの知らせと「取り消す」（#771）。部品だけを描いて、出し分け・押したときに載せる値・押せない条件を見る。
 * ルームを通した流れ（フレームの受け取り・送信・読み上げ）は `agenda-room.test.tsx`。
 *
 * @requirements #771
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { UndoNotice } from '../src/components/UndoNotice';
import { ADVANCED_NOTICE, FINISHED_NOTICE, UNDONE_NOTICE, UNDO_BUTTON, backedNotice } from '../src/copy';

const advanced = { toId: 's-2', seq: 3, remainingMs: 8000 };
const finished = { toId: null, seq: 5, remainingMs: 8000 };

describe('UndoNotice', () => {
  it('Given 取り消せる進みが次のステップへの移りだった / When 描く / Then 進んだと知らせて「取り消す」を出す', () => {
    render(<UndoNotice undo={advanced} undone={false} canOperate onUndo={() => undefined} />);
    expect(screen.getByText(ADVANCED_NOTICE)).toBeTruthy();
    expect(screen.getByRole('button', { name: UNDO_BUTTON })).toBeTruthy();
  });

  it('Given 取り消せる進みが終了だった / When 描く / Then 終了したと知らせて「取り消す」を出す', () => {
    render(<UndoNotice undo={finished} undone={false} canOperate onUndo={() => undefined} />);
    expect(screen.getByText(FINISHED_NOTICE)).toBeTruthy();
    expect(screen.queryByText(ADVANCED_NOTICE)).toBeNull();
  });

  it('Given 取り消せる進み / When 「取り消す」を押す / Then 進んだ先（終了は null）を 1 度だけ渡す', () => {
    const onUndo = vi.fn();
    const first = render(<UndoNotice undo={advanced} undone={false} canOperate onUndo={onUndo} />);
    fireEvent.click(screen.getByRole('button', { name: UNDO_BUTTON }));
    expect(onUndo.mock.calls).toEqual([['s-2', 3]]);
    first.unmount();
    onUndo.mockClear();
    render(<UndoNotice undo={finished} undone={false} canOperate onUndo={onUndo} />);
    fireEvent.click(screen.getByRole('button', { name: UNDO_BUTTON }));
    expect(onUndo.mock.calls).toEqual([[null, 5]]);
  });

  it('Given 操作できない（切断中）/ When 描く / Then 「取り消す」は押せない', () => {
    render(<UndoNotice undo={advanced} undone={false} canOperate={false} onUndo={() => undefined} />);
    expect(screen.getByRole('button', { name: UNDO_BUTTON }).hasAttribute('disabled')).toBe(true);
  });

  it('Given 取り消した直後 / When 描く / Then 取り消したと知らせ、「取り消す」は出さない', () => {
    render(<UndoNotice undo={null} undone canOperate onUndo={() => undefined} />);
    expect(screen.getByText(UNDONE_NOTICE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: UNDO_BUTTON })).toBeNull();
  });

  it('Given 済んだステップへ戻った直後 / When 描く / Then 戻り先の名前で「戻りました」と知らせ、「取り消す」は出さない', () => {
    render(<UndoNotice undo={null} undone={false} returnedTo="Try" canOperate onUndo={() => undefined} />);
    expect(screen.getByText(backedNotice('Try'))).toBeTruthy();
    expect(screen.queryByText(UNDONE_NOTICE)).toBeNull();
    expect(screen.queryByRole('button', { name: UNDO_BUTTON })).toBeNull();
  });

  it('Given 取り消せる進みも取り消した知らせも無い / When 描く / Then 何も出さない', () => {
    const { container } = render(<UndoNotice undo={null} undone={false} canOperate onUndo={() => undefined} />);
    expect(container.textContent).toBe('');
  });

  it('Given キーの案内を渡した（映す表示） / When 取り消せる進みを描く / Then 「取り消す」のボタンの代わりに案内の文を出す', () => {
    render(<UndoNotice undo={advanced} undone={false} canOperate onUndo={() => undefined} keyHint="← で取り消せます" />);
    expect(screen.getByText(ADVANCED_NOTICE)).toBeTruthy();
    expect(screen.getByText('← で取り消せます')).toBeTruthy();
    expect(screen.queryByRole('button', { name: UNDO_BUTTON })).toBeNull();
  });

  it('Given キーの案内を渡したが操作できない（切断中） / When 取り消せる進みを描く / Then 進んだ知らせだけ出し、効かない ← の案内は出さない', () => {
    render(<UndoNotice undo={advanced} undone={false} canOperate={false} onUndo={() => undefined} keyHint="← で取り消せます" />);
    expect(screen.getByText(ADVANCED_NOTICE)).toBeTruthy();
    expect(screen.queryByText('← で取り消せます')).toBeNull();
  });

  it('Given キーの案内を渡した / When 取り消した知らせ・戻った知らせを描く / Then 案内は添えない', () => {
    const first = render(<UndoNotice undo={null} undone canOperate onUndo={() => undefined} keyHint="← で取り消せます" />);
    expect(screen.getByText(UNDONE_NOTICE)).toBeTruthy();
    expect(screen.queryByText('← で取り消せます')).toBeNull();
    first.unmount();
    render(<UndoNotice undo={null} undone={false} returnedTo="Try" canOperate onUndo={() => undefined} keyHint="← で取り消せます" />);
    expect(screen.queryByText('← で取り消せます')).toBeNull();
  });
});
