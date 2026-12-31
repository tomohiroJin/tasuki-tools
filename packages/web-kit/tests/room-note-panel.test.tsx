/**
 * 「いまどこ」の一行メモ（#941）の画面の部品。**オラクルは文字列を手で書く**。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRoomNotePanel } from '../src/room/index.js';
import type { RoomNotePort } from '../src/room/index.js';

afterEach(cleanup);

/** 送れた保存として番号を 1 から返す。 */
function saveFn() {
  let id = 0;
  return vi.fn((_note: string) => ({ id: ++id, sent: true }));
}

/** 1 回目の保存の状態。 */
const at = (status: NonNullable<RoomNotePort['result']>['status']): Partial<RoomNotePort> => ({
  saving: status === 'saving',
  result: { id: 1, status },
});

function port(over: Partial<RoomNotePort> = {}): RoomNotePort {
  return { note: '', remoteChange: null, saving: false, result: null, save: saveFn(), ...over };
}

function Harness({ value }: { value: RoomNotePort }) {
  const view = useRoomNotePanel(value, { maxLength: 80 });
  return (
    <>
      <div data-testid="starter">{view.starter}</div>
      <div data-testid="body">{view.body}</div>
      {view.announcer}
    </>
  );
}

const announcer = () => document.querySelector('[aria-live="polite"].ui-visually-hidden');

function renderWith(value: RoomNotePort) {
  const utils = render(<Harness value={value} />);
  return { ...utils, update: (next: RoomNotePort) => utils.rerender(<Harness value={next} />) };
}

const start = () => screen.getByRole('button', { name: 'いまどこを書く' });
const input = () => screen.getByRole('textbox', { name: 'いまどこ' }) as HTMLInputElement;

describe('表示', () => {
  it('Given まだ分からない / When 描く / Then 何も出さない（古いサーバー）', () => {
    renderWith(port({ note: null }));
    expect(screen.getByTestId('starter').textContent).toBe('');
    expect(screen.getByTestId('body').textContent).toBe('');
  });

  it('Given 空 / When 描く / Then 書き始めるボタンだけで、本文は場所を取らない', () => {
    renderWith(port());
    expect(start()).toBeTruthy();
    expect(screen.getByTestId('body').childElementCount).toBe(0);
  });

  it('Given メモがある / When 描く / Then 本文と直すボタンが出て、書き始めるボタンは無い', () => {
    renderWith(port({ note: 'テストを書いている' }));
    expect(screen.getByTestId('body').textContent).toContain('テストを書いている');
    expect(screen.getByRole('button', { name: 'いまどこを直す' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'いまどこを書く' })).toBeNull();
  });
});

describe('読み上げ', () => {
  it('Given 最初の表示 / When 描く / Then 読み上げの欄は空（置いてある）', () => {
    renderWith(port({ note: 'a' }));
    expect(announcer()?.textContent).toBe('');
  });

  it('Given ほかの人の変更 / When 届く / Then 中身を読み上げる。消されたら消されたと伝える', () => {
    const r = renderWith(port({ note: 'a' }));
    r.update(port({ note: 'b', remoteChange: { seq: 1, note: 'b' } }));
    expect(announcer()?.textContent).toBe('いまどこ: b');
    r.update(port({ note: '', remoteChange: { seq: 2, note: '' } }));
    expect(announcer()?.textContent).toBe('いまどこのメモが消されました');
  });

  it('Given 本文の行 / When 描く / Then 見える本文は読み上げの欄の中に無い（自分の変更を二重に読まない）', () => {
    renderWith(port({ note: 'a' }));
    expect(screen.getByTestId('body').querySelector('[aria-live]')).toBeNull();
  });
});

describe('直す', () => {
  it('Given 書き始める / When 打って Enter / Then 保存を 1 回呼び、欄には上限がある', () => {
    const save = saveFn();
    renderWith(port({ save }));
    fireEvent.click(start());
    expect(document.activeElement).toBe(input());
    expect(input().maxLength).toBe(80);
    fireEvent.change(input(), { target: { value: '次は文言' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(save).toHaveBeenCalledExactlyOnceWith('次は文言');
  });

  it('Given 日本語入力の確定の Enter / When 押す / Then 保存しない', () => {
    const save = saveFn();
    renderWith(port({ save }));
    fireEvent.click(start());
    fireEvent.keyDown(input(), { key: 'Enter', isComposing: true });
    fireEvent.keyDown(input(), { key: 'Enter', keyCode: 229 });
    expect(save).not.toHaveBeenCalled();
  });

  it('Given 返事を待っている / When 描く / Then 保存は押せない', () => {
    const save = saveFn();
    const r = renderWith(port({ save }));
    fireEvent.click(start());
    r.update(port({ save, ...at('saving') }));
    expect((screen.getByRole('button', { name: '保存中' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(save).not.toHaveBeenCalled();
  });

  it('Given 保存できた / When stored になる / Then 閉じて、フォーカスは開いたボタンへ戻る', () => {
    const r = renderWith(port());
    fireEvent.click(start());
    fireEvent.change(input(), { target: { value: 'x' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    r.update(port({ note: 'x', ...at('stored') }));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'いまどこを直す' }));
  });

  it.each([
    ['failed', '保存できませんでした。もう一度押してください。'],
    ['too-soon', '少し待ってから保存してください。'],
    ['too-long', '80 字までです。短くしてください。'],
    ['control', '改行などの文字は使えません。'],
  ] as const)('Given 結果 %s / When 描く / Then 書きかけを残して「%s」', (status, message) => {
    const r = renderWith(port());
    fireEvent.click(start());
    fireEvent.change(input(), { target: { value: '書きかけ' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    r.update(port(at(status)));
    expect(input().value).toBe('書きかけ');
    expect(screen.getByText(message)).toBeTruthy();
  });

  it('Given 直している最中 / When ほかの人が変える / Then 書きかけを残して、変わったことと中身を知らせる', () => {
    const r = renderWith(port({ note: 'a' }));
    fireEvent.click(screen.getByRole('button', { name: 'いまどこを直す' }));
    fireEvent.change(input(), { target: { value: '私の下書き' } });
    r.update(port({ note: 'ほかの人の文', remoteChange: { seq: 1, note: 'ほかの人の文' } }));
    expect(input().value).toBe('私の下書き');
    expect(screen.getByText('いまの内容が変わりました: ほかの人の文')).toBeTruthy();
    expect(announcer()?.textContent).toBe('いまどこ: ほかの人の文');
  });

  it('Given 直している最中 / When Esc か「やめる」 / Then 保存せず閉じる', () => {
    const save = saveFn();
    renderWith(port({ note: 'a', save }));
    fireEvent.click(screen.getByRole('button', { name: 'いまどこを直す' }));
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'いまどこを直す' }));
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });
});

const edit = () => screen.getByRole('button', { name: 'いまどこを直す' });
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const enter = () => fireEvent.keyDown(input(), { key: 'Enter' });

describe('返事を待つ間', () => {
  it('Given 保存の後に打ち足した / When stored になる / Then 欄と下書きを残す', () => {
    const r = renderWith(port());
    fireEvent.click(start());
    type('テスト');
    enter();
    r.update(port({ ...at('saving') }));
    type('テストの続き');
    r.update(port({ note: 'テスト', ...at('saving') }));
    r.update(port({ note: 'テスト', ...at('stored') }));
    expect(input().value).toBe('テストの続き');
    expect(screen.queryByText(/いまの内容が/)).toBeNull();
  });

  it('Given 保存の後にやめて開き直した / When 前の保存が stored になる / Then 開き直した欄は閉じない', () => {
    const r = renderWith(port({ note: 'a' }));
    fireEvent.click(edit());
    type('b');
    enter();
    r.update(port({ note: 'a', ...at('saving') }));
    fireEvent.keyDown(input(), { key: 'Escape' });
    fireEvent.click(edit());
    type('別の下書き');
    r.update(port({ note: 'b', ...at('stored') }));
    expect(input().value).toBe('別の下書き');
  });

  it('Given 前後に空白のある文を保存した / When 整えた中身が先に届く / Then 変わったとは知らせない', () => {
    const r = renderWith(port());
    fireEvent.click(start());
    type(' 文言 ');
    enter();
    r.update(port({ note: '文言', ...at('saving') }));
    expect(screen.queryByText(/いまの内容が/)).toBeNull();
  });
});

describe('保存した後のフォーカス', () => {
  it.each([
    ['', '文言', 'いまどこを直す'],
    ['a', '', 'いまどこを書く'],
  ])('Given 「%s」を「%s」に / When 知らせ→返事の順 / Then 開くボタンへ', (from, to, name) => {
    const r = renderWith(port({ note: from }));
    fireEvent.click(from === '' ? start() : edit());
    type(to);
    enter();
    r.update(port({ note: from, ...at('saving') }));
    r.update(port({ note: to, ...at('saving') }));
    r.update(port({ note: to, ...at('stored') }));
    r.update(port({ note: to }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name }));
  });

  it.each([
    ['', '文言', 'いまどこを直す'],
    ['a', '', 'いまどこを書く'],
  ])('Given 「%s」を「%s」に / When 返事→知らせの順 / Then 開くボタンへ', (from, to, name) => {
    const r = renderWith(port({ note: from }));
    fireEvent.click(from === '' ? start() : edit());
    type(to);
    enter();
    r.update(port({ note: from, ...at('stored') }));
    r.update(port({ note: from }));
    r.update(port({ note: to }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name }));
  });

  it('Given フォーカスがよそにある / When 中身が変わって開くボタンが入れ替わる / Then フォーカスを奪わない', () => {
    const r = renderWith(port({ note: 'a' }));
    r.update(port({ note: '' }));
    expect(document.activeElement).toBe(document.body);
  });
});

describe('直している最中の知らせ', () => {
  it('Given 読み上げない変更（自分の別の画面） / When 中身が変わる / Then 欄の下には知らせる', () => {
    const r = renderWith(port({ note: 'a' }));
    fireEvent.click(edit());
    type('下書き');
    r.update(port({ note: '別の画面の文' }));
    expect(screen.getByText('いまの内容が変わりました: 別の画面の文')).toBeTruthy();
    expect(announcer()?.textContent).toBe('');
  });
});
