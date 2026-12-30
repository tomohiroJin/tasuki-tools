import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RollView } from '@tasuki/dice-core';
import { RollLog } from '../src/components/RollLog';
import { COPY_BUTTON, COPY_DONE, COPY_FAILED, COPY_MANUAL_FIELD, CSV_BUTTON, CSV_DONE } from '../src/copy-result';
import { downloadTextFile } from '../src/platform/download';
import { hiddenRoll, rollView } from './support/dice-states';

vi.mock('../src/platform/download', () => ({ downloadTextFile: vi.fn() }));

const NOW = Date.UTC(2026, 11, 5, 5, 5, 59);

function stubClipboard(writeText: (text: string) => Promise<void>): void {
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  // 古い経路（execCommand）も使えない環境にして、失敗を確定させる
  document.execCommand = vi.fn(() => false);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.mocked(downloadTextFile).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderLog(rolls: RollView[], over: Partial<{ since: number; reducedMotion: boolean }> = {}) {
  return render(
    <RollLog
      rolls={rolls}
      you="p1"
      sinceReceivedMs={over.since ?? 0}
      reducedMotion={over.reducedMotion ?? false}
      canOperate
      scope="all"
      onScopeChange={() => undefined}
      onReveal={() => undefined} onClear={() => undefined} cleared={0}
    />,
  );
}

const settled = (over: Partial<RollView> = {}) => rollView({ elapsedMs: 1000, ...over });
/** 本人（p1）が伏せて振った未公開の 2D6。本人の画面なので値が見えている */
const ownHidden = () =>
  settled({
    id: 'h1',
    expr: '2D6',
    modifier: 0,
    total: 12,
    secret: true,
    dice: [
      { sides: 6, color: 'ruby', value: 6 },
      { sides: 6, color: 'ruby', value: 6 },
    ],
  });

const press = async (name: string): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

/**
 * @requirements #725 設計 §12.5（Markdown でコピー・CSV で保存。コピーできなければ選べる欄・伏せた出目は本人の端末でも入れない）
 */
describe('LogExport（ログの見出しの行）', () => {
  it('Given 見える行が無い / When 見る / Then どちらのボタンも押せない', () => {
    renderLog([]);
    expect(screen.getByRole('button', { name: COPY_BUTTON })).toBeDisabled();
    expect(screen.getByRole('button', { name: CSV_BUTTON })).toBeDisabled();
  });

  it('Given 転がっているだけの振り / When 見る / Then 出す行が無いので押せない', () => {
    renderLog([rollView({ elapsedMs: 0 })], { since: 10 });
    expect(screen.getByRole('button', { name: COPY_BUTTON })).toBeDisabled();
  });

  it('Given 止まった振り / When Markdown でコピー / Then 表をクリップボードへ書き、成功を知らせる', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    renderLog([settled()]);
    expect(screen.getByRole('status')).toHaveTextContent('');
    await press(COPY_BUTTON);
    expect(writeText).toHaveBeenCalledTimes(1);
    const text = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(text).toContain('## ダイスのログ（');
    expect(text).toContain('| 順 | 振った人 | 名前 | 式 |');
    expect(screen.getByRole('status')).toHaveTextContent(COPY_DONE);
    expect(screen.queryByRole('textbox', { name: COPY_MANUAL_FIELD })).toBeNull();
  });

  it('Given 幅が替わってログが作り直される（分をまたぐ） / When 同じ行をコピーする / Then 見出しの時刻は最初の文のまま（入れた文と同じ。#766）', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const rolls = [settled()];
    const stampStore = { current: null };
    const first = render(<RollLog rolls={rolls} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} onClear={() => undefined} cleared={0} exportStamp={stampStore} />);
    await press(COPY_BUTTON);
    first.unmount();
    vi.setSystemTime(NOW + 3 * 60_000);
    render(<RollLog rolls={rolls} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} onClear={() => undefined} cleared={0} exportStamp={stampStore} />);
    await press(COPY_BUTTON);
    const [a, b] = writeText.mock.calls.map((c) => (c as unknown as [string])[0]);
    expect(b).toBe(a);
  });

  it('Given 同じ置き場のまま行が変わる / When コピーする / Then 見出しの時刻は取り直す', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const stampStore = { current: null };
    const view = (rolls: RollView[]) => <RollLog rolls={rolls} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} onClear={() => undefined} cleared={0} exportStamp={stampStore} />;
    const { rerender } = render(view([settled()]));
    await press(COPY_BUTTON);
    vi.setSystemTime(NOW + 3 * 60_000);
    rerender(view([settled(), settled({ id: 'r2' })]));
    await press(COPY_BUTTON);
    const [a, b] = writeText.mock.calls.map((c) => (c as unknown as [string])[0]);
    expect(a!.split('\n')[0]).not.toBe(b!.split('\n')[0]);
  });

  it('Given クリップボードが拒む / When コピー / Then 失敗の一言と選べる欄が出る（2 秒で消えない）', async () => {
    stubClipboard(() => Promise.reject(new Error('denied')));
    renderLog([settled()]);
    await press(COPY_BUTTON);
    expect(screen.getByRole('status')).toHaveTextContent(COPY_FAILED);
    const field = screen.getByRole('textbox', { name: COPY_MANUAL_FIELD });
    expect(field).toHaveAttribute('readonly');
    expect((field as HTMLTextAreaElement).value).toContain('| 順 | 振った人 | 名前 |');
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole('textbox', { name: COPY_MANUAL_FIELD })).toBeInTheDocument();
  });

  it('Given 自分の伏せた未公開の振り（値が見えている） / When Markdown でコピー / Then 出目も合計も入らない', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    renderLog([ownHidden()]);
    // ログの行には本人の値が見えている（出力だけが入れない）
    expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent('12');
    await press(COPY_BUTTON);
    const text = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(text).toContain('伏せて振った');
    expect(text).not.toContain('ルビー 6');
    expect(text).not.toContain(' 12 ');
    expect(text).not.toContain('平均');
  });

  it('Given CSV で保存 / When 押す / Then downloadTextFile が dice-…csv と BOM つきの文で呼ばれ、知らせが出る', async () => {
    renderLog([settled()]);
    await press(CSV_BUTTON);
    expect(downloadTextFile).toHaveBeenCalledTimes(1);
    const [name, text] = vi.mocked(downloadTextFile).mock.calls[0]!;
    expect(name).toMatch(/^dice-\d{8}-\d{4}\.csv$/);
    expect(text.startsWith('﻿')).toBe(true);
    expect(text).toContain('seq,roller,name,expr,values,colors,modifier,total,secret');
    expect(screen.getByRole('status')).toHaveTextContent(CSV_DONE);
  });

  it('Given 自分の伏せた未公開の振り / When CSV で保存 / Then values と total は空・secret は hidden', async () => {
    renderLog([ownHidden()]);
    await press(CSV_BUTTON);
    const text = vi.mocked(downloadTextFile).mock.calls[0]![1];
    expect(text).toContain('"1","あや","","2D6","","ルビー ルビー","0","","hidden"');
  });

  it('Given 他人の伏せた振りに値が誤って届いている / When CSV で保存 / Then 値は入らない', async () => {
    const leaked = {
      ...hiddenRoll({ elapsedMs: 800 }),
      total: 17,
      dice: [{ sides: 20 as const, color: 'ruby' as const, value: 17 }],
    };
    renderLog([leaked]);
    await press(CSV_BUTTON);
    const text = vi.mocked(downloadTextFile).mock.calls[0]![1];
    expect(text).not.toContain('17');
    expect(text).toContain('"hidden"');
  });

  it('Given 動きを減らす設定 / When 転がっている振りがある / Then 行が出ているものを古い順に書き出す', async () => {
    renderLog([rollView({ id: 'a', expr: '1D4', elapsedMs: 0, dice: [{ sides: 4, color: 'ruby', value: 2 }], total: 2, modifier: 0 })], {
      reducedMotion: true,
    });
    await press(CSV_BUTTON);
    expect(vi.mocked(downloadTextFile).mock.calls[0]![1]).toContain('"1","あや","","1D4","2"');
  });

  it('Given ログの出力のボタン / When 描く / Then 「Markdown でコピー」「CSV で保存」は小さい変種にしない（「CSV で保存」と背を揃える・#763）', () => {
    renderLog([rollView({ id: 'a', expr: '1D4', elapsedMs: 0, dice: [{ sides: 4, color: 'ruby', value: 2 }], total: 2, modifier: 0 })]);
    for (const name of [COPY_BUTTON, CSV_BUTTON]) {
      expect(screen.getByRole('button', { name }).className).toBe('ui-button ui-button--secondary');
    }
  });
});

/**
 * @requirements #769 レビュー 5 回目 2（押した後の知らせは、送る領域の見える範囲に入るよう、知らせの位置まで送る）
 */
describe('LogExport の知らせは、押した後に見える位置まで送る', () => {
  it('Given 止まった振り / When CSV で保存を押す / Then 知らせの位置が見える範囲に入る（block: nearest。動きは付けない）', async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, writable: true, value: scrollIntoView });
    renderLog([settled()]);
    expect(scrollIntoView).not.toHaveBeenCalled();
    await press(CSV_BUTTON);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('status'));
    expect(screen.getByRole('status')).toHaveTextContent(CSV_DONE);
  });

  it('Given 同じ CSV をもう一度押す（知らせの文は同じ） / When 押す / Then もう一度送る（見える範囲の外へ送っていても戻す）', async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, writable: true, value: scrollIntoView });
    renderLog([settled()]);
    await press(CSV_BUTTON);
    await press(CSV_BUTTON);
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it('Given クリップボードが拒む / When Markdown でコピーを押す / Then 失敗の知らせの位置まで送る', async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, writable: true, value: scrollIntoView });
    stubClipboard(() => Promise.reject(new Error('denied')));
    renderLog([settled()]);
    await press(COPY_BUTTON);
    expect(screen.getByRole('status')).toHaveTextContent(COPY_FAILED);
    expect(scrollIntoView).toHaveBeenCalled();
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByRole('status'));
  });

  it('Given 前のコピーの「コピーしました」が 2 秒の間残っている / When もう一度コピーを押す / Then コピーが終わった後（古い経路がフォーカスを戻した後）にも、もう一度知らせへ送る（main にもある #769 からの欠陥）', async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, writable: true, value: scrollIntoView });
    let release: () => void = () => undefined;
    let slow = false;
    const writeText = vi.fn(() => (slow ? new Promise<void>((resolve) => { release = resolve; }) : Promise.resolve()));
    stubClipboard(writeText);
    renderLog([settled()]);
    await press(COPY_BUTTON);
    expect(screen.getByRole('status')).toHaveTextContent(COPY_DONE);
    slow = true;
    // 2 秒の間は state が done のまま。もう一度押すと、押した直後は残った知らせの位置へ送れるが、書き込みの後に state は変わらない
    const before = scrollIntoView.mock.calls.length;
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    });
    const afterPress = scrollIntoView.mock.calls.length;
    expect(afterPress).toBe(before + 1);
    await act(async () => {
      release();
    });
    // 書き込みが終わった（legacyCopy がフォーカスを戻して送りが動き得る）後に、もう一度送る
    expect(scrollIntoView.mock.calls.length).toBe(afterPress + 1);
    expect(screen.getByRole('status')).toHaveTextContent(COPY_DONE);
  });

  it('Given scrollIntoView を持たない環境 / When 押す / Then 落ちない', async () => {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, writable: true, value: undefined });
    renderLog([settled()]);
    await press(CSV_BUTTON);
    expect(screen.getByRole('status')).toHaveTextContent(CSV_DONE);
  });
});

describe('手で選ぶ欄に入る文（#856）', () => {
  it('Given コピーが拒まれる / When Markdown でコピー / Then 欄には、書き込もうとした文がそのまま入る', async () => {
    // Given: 書き込みが失敗する
    const writeText = vi.fn((_text: string) => Promise.reject(new Error('denied')));
    stubClipboard(writeText);
    renderLog([settled()]);

    // When: コピーする
    await press(COPY_BUTTON);

    // Then: 欄の中身は、書き込みに渡した文と同じ
    const field = screen.getByRole('textbox', { name: COPY_MANUAL_FIELD }) as HTMLTextAreaElement;
    const written = writeText.mock.calls[0]![0];
    expect(field.value).toBe(written);
    expect(field.value).toContain('## ダイスのログ（');
    expect(field.value).toContain('あや');
  });
});
