/**
 * 持ち帰りに入れる（#741）。ログの見出しの行の Markdown コピーの隣に「持ち帰りに入れる」が出て、
 * 押すとコピーと同じ文字列を `log` の枠で送る。自分の伏せた未公開の出目は、本人の端末でも入れない。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RollView } from '@tasuki/dice-core';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { App } from '../src/App';
import { RollLog } from '../src/components/RollLog';
import { COPY_BUTTON, CSV_BUTTON, LOG_SCROLL_LABEL } from '../src/copy-result';
import { parseDiceTakeawayReceipt } from '../src/server-message';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, diceFrame, latestSocket, openLog, rollView } from './support/dice-states';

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

function fakePort(): { port: TakeawayPort; put: ReturnType<typeof vi.fn<(slot: string, markdown: string) => void>> } {
  const put = vi.fn<(slot: string, markdown: string) => void>();
  return { port: { put, statusOf: () => 'idle' }, put };
}

function renderLog(rolls: RollView[], takeaway: TakeawayPort) {
  return render(<RollLog rolls={rolls} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate onReveal={() => undefined} takeaway={takeaway} />);
}

describe('ダイスの持ち帰り（ログ）', () => {
  it('Given 止まった振り / When 持ち帰りに入れるを押す / Then コピーと同じ文字列を log の枠で渡す', async () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { port, put } = fakePort();
    renderLog([settled()], port);
    fireEvent.click(screen.getByRole('button', PUT));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    });
    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith('log', writeText.mock.calls[0]![0]);
  });

  // 既存の約束（e2e/specs/dice-result.spec.ts）: 見出しの行の最後のボタン「CSV」の次の Tab はログの領域。
  // 持ち帰りの帯（#766・破線の縁で 1 行を丸ごと取る）は見出しの行に置かず、一覧の領域の末尾に置く（#769 との合わせ方。見出しの行に置くと、
  // 脇の幅 279px で帯が約 190px を取り、見出しの行の 44px のボタンの約束と一覧の行数が崩れた）。
  it('Given 止まった振り / When 見出しの行を見る / Then 見出しの行のボタンは「CSV」で終わり、持ち帰りに入れるは含まれない', () => {
    renderLog([settled()], fakePort().port);
    const head = document.querySelector<HTMLElement>('.dice-log-head')!;
    const names = [...head.querySelectorAll('button')].map((b) => b.textContent);
    expect(names.at(-1)).toBe(CSV_BUTTON);
    expect(head.querySelector('[data-takeaway-put]')).toBeNull();
  });

  it('Given 止まった振り / When 持ち帰りの帯の置き場を見る / Then 一覧の領域の中で、行の一覧の後ろにある（見出しの行の外）', () => {
    renderLog([settled()], fakePort().port);
    const region = screen.getByRole('region', { name: LOG_SCROLL_LABEL });
    const put = screen.getByRole('button', PUT);
    expect(region.contains(put)).toBe(true);
    expect(document.querySelector('.dice-log-head')!.contains(put)).toBe(false);
    const list = region.querySelector('.dice-entries')!;
    // DOM の順で、一覧の後ろ
    expect(list.compareDocumentPosition(put) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Given 見える行が無い / When 画面を見る / Then 持ち帰りに入れるは押せない', () => {
    renderLog([], fakePort().port);
    expect(screen.getByRole('button', PUT)).toBeDisabled();
  });

  it('Given 自分の伏せた未公開の振り / When 持ち帰りに入れるを押す / Then 渡す文字列に出目も合計も入らない', () => {
    const { port, put } = fakePort();
    renderLog([ownHidden()], port);
    fireEvent.click(screen.getByRole('button', PUT));
    const text = put.mock.calls[0]![1];
    expect(text).toContain('伏せて振った');
    expect(text).not.toContain('ルビー 6');
    expect(text).not.toContain(' 12 ');
    expect(text).not.toContain('平均');
  });

  it('Given 口を渡さない / When 画面を見る / Then 持ち帰りに入れるは描かない', () => {
    render(<RollLog rolls={[settled()]} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate onReveal={() => undefined} />);
    expect(screen.queryByRole('button', PUT)).toBeNull();
  });
});

describe('ダイスの持ち帰り（ルーム）', () => {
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

  it('Given 止まった振り / When 持ち帰りに入れるを押す / Then takeaway.put を log の枠で送る', () => {
    renderRoom([settled()]);
    openLog();
    fireEvent.click(screen.getByRole('button', PUT));
    const sent = latestSocket().sentJson().filter((m) => m.command === 'takeaway.put');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ command: 'takeaway.put', slot: 'log' });
    expect(sent[0]!.markdown).toEqual(expect.stringContaining('## '));
  });

  it('Given 送った / When 受け取り stored が届く / Then 入れましたを出し 同期の古い印を立てない', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    renderRoom([settled()]);
    openLog();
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
