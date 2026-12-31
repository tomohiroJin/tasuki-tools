/**
 * 「いまどこ」の保存（#941）。同期の部品と画面の部品を**実物どうし**でつなぎ、どの結果がどの保存のものかを固定する。
 * 保存の番号は、画面が 1 から数える。
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRoomNotePanel } from '../src/room/index.js';
import { useRoomNoteSync, type RoomNoteSync } from '../src/sync/index.js';

let sync: RoomNoteSync;
let online = true;
const sendIfOpen = vi.fn((_payload: Record<string, unknown>) => online);
const encode = (note: string, id: number): Record<string, unknown> => ({ note, id });

function Probe() {
  sync = useRoomNoteSync({ sendIfOpen, encode });
  const view = useRoomNotePanel(sync.port, { maxLength: 80 });
  return (
    <>
      {view.starter}
      {view.body}
      <div data-testid="live">{view.announcer}</div>
      <textarea aria-label="よその欄" />
    </>
  );
}

const box = () => screen.queryByRole('textbox', { name: 'いまどこ' }) as HTMLInputElement | null;
const other = () => screen.getByRole('textbox', { name: 'よその欄' });
const type = (value: string) => fireEvent.change(box()!, { target: { value } });
const enter = () => fireEvent.keyDown(box()!, { key: 'Enter' });
const open = () => fireEvent.click(screen.getByRole('button', { name: /^いまどこを(書く|直す)$/ }));
const frame = (note: string, mine?: boolean) => act(() => sync.onFrame({ note, mine }));
const receipt = (id: number, result: string) => act(() => sync.onReceipt({ id, result }));
const closed = () => {
  online = false;
  act(() => sync.onClosed());
};
const timeout = () => act(() => vi.advanceTimersByTime(10_000));
const live = () => screen.getByTestId('live').textContent;

beforeEach(() => {
  vi.useFakeTimers();
  online = true;
  sendIfOpen.mockClear();
  render(<Probe />);
  frame('');
  open();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('保存ごとの結果', () => {
  it('Given 返事の前に切れた / When 切断中に書き直して押し、入り直しで前の文が届く / Then 書き直した文の欄は閉じない', () => {
    type('A');
    enter();
    closed();
    type('B');
    enter();
    expect(sendIfOpen).toHaveBeenCalledTimes(2);
    online = true;
    frame('A');
    expect(box()?.value).toBe('B');
    expect(screen.getByText(/保存できませんでした/)).toBeTruthy();
    expect(live()).toBe('');
  });

  it('Given 返事の前に切れた / When 切断中に同じ文を押し直し、入り直しで送った文が届く / Then 保存できた扱いで閉じ、読み上げない', () => {
    type('A');
    enter();
    closed();
    enter();
    online = true;
    frame('A');
    expect(screen.queryByText(/保存できませんでした/)).toBeNull();
    expect(box()).toBeNull();
    expect(live()).toBe('');
  });

  it('Given 時間切れの後に切れた / When 入り直しで送った文が届く / Then 保存できた扱いで閉じ、読み上げない', () => {
    type('A');
    enter();
    timeout();
    closed();
    online = true;
    frame('A');
    expect(screen.queryByText(/保存できませんでした/)).toBeNull();
    expect(box()).toBeNull();
    expect(live()).toBe('');
  });

  it('Given 時間切れの後に送り直した / When 前の保存の返事が遅れて届く / Then いまの保存の結果にしない', () => {
    type('A');
    enter();
    timeout();
    type('B');
    enter();
    frame('A', true);
    receipt(1, 'stored');
    expect(box()?.value).toBe('B');
    expect(screen.getByRole('button', { name: '保存中' })).toBeTruthy();
    receipt(2, 'too-soon');
    expect(box()?.value).toBe('B');
    expect(screen.getByText(/少し待って/)).toBeTruthy();
  });

  it('Given やめて開き直した欄 / When 前の保存が失敗で返る / Then その欄には出さない', () => {
    type('A');
    enter();
    fireEvent.keyDown(box()!, { key: 'Escape' });
    open();
    type('B');
    receipt(1, 'too-soon');
    expect(screen.queryByText(/少し待って/)).toBeNull();
    expect(box()?.value).toBe('B');
  });

  it('Given 返事の前にルームを離れた / When 次のルームで切れて入り直し、同じ文が届く / Then 前の保存と照らさず読み上げる', () => {
    type('A');
    enter();
    act(() => sync.reset());
    online = true;
    frame('');
    closed();
    online = true;
    frame('A');
    expect(live()).toBe('いまどこ: A');
  });

  it('Given 入り直しの 1 通が違う文 / When その後に送った文が届く / Then ほかの人の変更として読み上げる', () => {
    type('A');
    enter();
    closed();
    online = true;
    frame('ほかの文');
    frame('A');
    expect(live()).toBe('いまどこ: A');
  });
});

describe('閉じるときのフォーカス', () => {
  it('Given よその欄へ移った / When 入り直しで保存できた扱いになる / Then フォーカスを奪わない', () => {
    type('A');
    enter();
    closed();
    other().focus();
    online = true;
    frame('A');
    expect(box()).toBeNull();
    expect(document.activeElement).toBe(other());
  });

  it('Given よその欄へ移った / When ふつうに保存できる / Then フォーカスを奪わない', () => {
    type('A');
    enter();
    other().focus();
    frame('A', true);
    receipt(1, 'stored');
    expect(box()).toBeNull();
    expect(document.activeElement).toBe(other());
  });

  it('Given フォーカスが body / When 保存できる / Then 直すボタンへ引き継ぐ', () => {
    type('A');
    enter();
    box()!.blur();
    frame('A', true);
    receipt(1, 'stored');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'いまどこを直す' }));
  });
});
