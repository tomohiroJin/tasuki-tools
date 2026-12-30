/**
 * 持ち帰りに入れる（#741）。`<main>` の中、段組み（盤・手元）の後ろに「全員のログを持ち帰りに入れる」の帯が出て、
 * 押すとログの「Markdown でコピー」と同じ文字列を `log` の枠で送る。自分の伏せた未公開の出目は、本人の端末でも入れない。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RollView } from '@tasuki/dice-core';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import { COPY_BUTTON, CSV_BUTTON, LOG_TAKEAWAY_EMPTY, LOG_TAKEAWAY_HEADING } from '../src/copy-result';
import { parseDiceTakeawayReceipt } from '../src/server-message';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, diceFrame, latestSocket, rollView } from './support/dice-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

const NOW = Date.UTC(2026, 11, 5, 5, 5, 59);

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/dice/?room=R1');
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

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

const PUT = { name: '持ち帰りに入れる' };

/** 広い幅（脇にログのタブがある）か積む幅か */
function stubWide(wide: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: wide && query === '(width >= 64rem)',
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

/** ルームを描く（`takeaway` の口はルームの同期が持つ。入れた文は送った JSON から読む） */
function renderRoom(rolls: RollView[]): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(diceFrame(rolls));
  });
}

/** 送った `takeaway.put` の Markdown（押した順） */
const putTexts = (): string[] =>
  latestSocket()
    .sentJson()
    .filter((m) => m.command === 'takeaway.put')
    .map((m) => String(m.markdown));

/** @requirements #766 と #769 の合わせ方（利用者が 2026-12-14 に決めた: 持ち帰りの帯は脇のログの外に置く） */
describe('ダイスの持ち帰り（ログ）', () => {
  it('Given 止まった振り・広い幅 / When 持ち帰りに入れるを押す / Then 「Markdown でコピー」と同じ文字列を log の枠で渡す', async () => {
    stubWide(true);
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoom([settled()]);
    fireEvent.click(screen.getByRole('tab', { name: /^ログ/ }));
    fireEvent.click(screen.getByRole('button', PUT));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    });
    const sent = latestSocket().sentJson().filter((m) => m.command === 'takeaway.put');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ slot: 'log' });
    expect(putTexts()[0]).toBe(writeText.mock.calls[0]![0]);
  });

  it('Given 帯を描いた後に分をまたぎ、ログのタブを開く / When 持ち帰りに入れる・Markdown でコピーを押す / Then 2 つは同じ文字列（見出しの時刻の置き場を共有する）', async () => {
    stubWide(true);
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoom([settled()]);
    vi.setSystemTime(NOW + 4 * 60_000);
    fireEvent.click(screen.getByRole('tab', { name: /^ログ/ }));
    fireEvent.click(screen.getByRole('button', PUT));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    });
    expect(putTexts()[0]).toBe(writeText.mock.calls[0]![0]);
  });

  it.each([true, false])('Given 幅が広い=%s / When 帯の置き場を見る / Then `<main>` の中で、段組み（盤・手元）の後ろ（盤と式・「振る」の間に入れない）', (wide) => {
    stubWide(wide);
    renderRoom([settled()]);
    const band = screen.getByRole('button', PUT).closest('.dice-takeaway')!;
    const workspace = document.querySelector('.dice-workspace')!;
    expect(workspace.contains(band)).toBe(false);
    expect(workspace.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([true, false])('Given 幅が広い=%s / When 持ち帰りの帯を見る / Then 見出し「全員のログを持ち帰りに入れる」の組に入っていて、読み上げの名前が同じ', (wide) => {
    stubWide(wide);
    renderRoom([settled()]);
    const group = screen.getByRole('region', { name: LOG_TAKEAWAY_HEADING });
    expect(within(group).getByRole('heading', { name: LOG_TAKEAWAY_HEADING })).toBeTruthy();
    expect(within(group).getByRole('button', PUT)).toBeEnabled();
  });

  it('Given 止まった振り・広い幅 / When ログのタブの見出しの行を見る / Then ボタンは「CSV」で終わり、持ち帰りに入れるは含まれない（脇のログを元の形に保つ）', () => {
    stubWide(true);
    renderRoom([settled()]);
    fireEvent.click(screen.getByRole('tab', { name: /^ログ/ }));
    const head = document.querySelector<HTMLElement>('.dice-log-head')!;
    const names = [...head.querySelectorAll('.dice-log-take > .ui-button')].map((b) => b.textContent);
    expect(names.at(-1)).toBe(CSV_BUTTON);
    expect(document.querySelector('.dice-log')!.querySelector('[data-takeaway-put]')).toBeNull();
  });

  /** @requirements #896（下の 2 本）。200 件を超える、10 個ずつの振り（1 節の上限 16,000 字を超える大きさ） */
  const manyBigRolls = (): RollView[] =>
    Array.from({ length: 210 }, (_, i) =>
      settled({
        id: `b${i + 1}`,
        expr: `10D6+${i + 1}`,
        dice: Array.from({ length: 10 }, () => ({ sides: 6 as const, color: 'ruby' as const, value: 3 })),
        total: 30,
        modifier: i + 1,
      }),
    );

  it('Given 200 件の大きいログ（1 節の上限を超える） / When 持ち帰りに入れるを押す / Then 送らず、大きすぎると知らせる', () => {
    // Given
    stubWide(true);
    renderRoom(manyBigRolls());

    // When
    fireEvent.click(screen.getByRole('button', PUT));

    // Then
    expect(putTexts()).toEqual([]);
    expect(screen.getByRole('button', { name: 'コピーで持ち帰って' })).toBeTruthy();
    expect(screen.getByText('大きすぎて入れられません。コピーで持ち帰ってください')).toBeTruthy();
  });

  it('Given 200 件を超える小さい振り / When 持ち帰りに入れる / Then 表は見える 200 行だけで、通し番号は 1 から', () => {
    // Given
    stubWide(true);
    renderRoom(Array.from({ length: 210 }, (_, i) => settled({ id: `s${i + 1}`, expr: `1D6+${i + 1}`, dice: [{ sides: 6, color: 'ruby', value: 1 }], total: i + 2, modifier: i + 1 })));

    // When
    fireEvent.click(screen.getByRole('button', PUT));

    // Then
    const rows = putTexts()[0]!.split('\n').slice(4);
    expect(rows).toHaveLength(200);
    expect(rows[0]).toMatch(/^\| 1 \| あや \| {2}\| 1D6\+11 \|/);
    expect(rows.at(-1)).toMatch(/^\| 200 \| あや \| {2}\| 1D6\+210 \|/);
  });

  it('Given 見える行が無い / When 画面を見る / Then 持ち帰りに入れるは押せず、理由を帯のすぐ下で言う', () => {
    stubWide(true);
    renderRoom([]);
    expect(screen.getByRole('button', PUT)).toBeDisabled();
    expect(within(screen.getByRole('region', { name: LOG_TAKEAWAY_HEADING })).getByText(LOG_TAKEAWAY_EMPTY)).toBeTruthy();
  });

  it('Given 見える行がある / When 画面を見る / Then 押せない理由は出さない', () => {
    stubWide(true);
    renderRoom([settled()]);
    expect(screen.queryByText(LOG_TAKEAWAY_EMPTY)).toBeNull();
  });

  it('Given 自分の伏せた未公開の振り / When 持ち帰りに入れるを押す / Then 渡す文字列に出目も合計も入らない', () => {
    stubWide(true);
    renderRoom([ownHidden()]);
    fireEvent.click(screen.getByRole('button', PUT));
    const text = putTexts()[0]!;
    expect(text).toContain('伏せて振った');
    expect(text).not.toContain('ルビー 6');
    expect(text).not.toContain(' 12 ');
    expect(text).not.toContain('平均');
  });
});

describe('ダイスの持ち帰り（ルーム）', () => {
  it('Given 止まった振り / When 持ち帰りに入れるを押す / Then takeaway.put を log の枠で送る', () => {
    renderRoom([settled()]);
    fireEvent.click(screen.getByRole('button', PUT));
    const sent = latestSocket().sentJson().filter((m) => m.command === 'takeaway.put');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ command: 'takeaway.put', slot: 'log' });
    expect(sent[0]!.markdown).toEqual(expect.stringContaining('## '));
  });

  it('Given 送った / When 受け取り stored が届く / Then 入れましたを出し 同期の古い印を立てない', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    renderRoom([settled()]);
    fireEvent.click(screen.getByRole('button', PUT));
    act(() => latestSocket().deliver({ type: 'takeaway.receipt', slot: 'log', result: 'stored' }));
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeTruthy();
    expect(screen.getByText('持ち帰りに入れました。選択画面の「持ち帰り」で見られます。')).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('ダイスの受け取りの見分け', () => {
  it('Given 受け取りのフレーム / When 見分ける / Then 枠と結果を返す', () => {
    expect(parseDiceTakeawayReceipt(JSON.stringify({ type: 'takeaway.receipt', slot: 'log', result: 'stored' }))).toMatchObject({
      slot: 'log',
      result: 'stored',
    });
  });

  it.each([
    ['ダイスのフレーム', JSON.stringify({ type: 'dice', state: {} })],
    ['結果が無い受け取り', JSON.stringify({ type: 'takeaway.receipt', slot: 'log' })],
    ['壊れた JSON', '{"type":'],
  ])('Given %s / When 見分ける / Then null', (_label, raw) => {
    expect(parseDiceTakeawayReceipt(raw)).toBeNull();
  });
});
