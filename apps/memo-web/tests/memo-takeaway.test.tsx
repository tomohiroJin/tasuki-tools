/**
 * Markdown のコピーと持ち帰り（#956・EARS 18・19・`docs/adr/0040`）。偽の WebSocket で通す。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import { BODY_LABEL, COPY_BUTTON, COPY_DONE, COPY_FAILED, COPY_MANUAL_FIELD, NAMES_LABEL, NOTICE_EPHEMERAL } from '../src/copy';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, item, latestSocket, memoFrame, topicFrame } from './support/memo-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

const written: string[] = [];
const writeText = vi.fn(async (text: string) => {
  written.push(text);
});

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  written.length = 0;
  writeText.mockClear();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  localStorage.clear();
  window.history.replaceState(null, '', '/memo/?room=R1');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (navigator as { clipboard?: unknown }).clipboard;
});

const deliver = (msg: unknown): void => {
  act(() => {
    latestSocket().deliver(msg);
  });
};

function enter(items = [] as ReturnType<typeof item>[]): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
  });
  deliver(JOINED);
  deliver(ROSTER_FRAME);
  deliver(memoFrame(items));
}

const put = () => screen.getByRole('button', { name: '持ち帰りに入れる' });
const copyButton = () => screen.getByRole('button', { name: COPY_BUTTON });
const names = () => screen.getByRole<HTMLInputElement>('checkbox', { name: NAMES_LABEL });
const puts = () => latestSocket().sentJson().filter((m) => m.command === 'takeaway.put');
const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};

describe('メモの持ち出し', () => {
  it('Given 注意書き / Then 消えることと、下の持ち帰りへ残すことを言う', () => {
    enter();
    expect(NOTICE_EPHEMERAL).toBe('ルームが消えると消えます。残すには持ち帰りへ。');
    expect(screen.getByText(NOTICE_EPHEMERAL)).toBeInTheDocument();
  });

  it('Given 画面 / Then 持ち出しの操作は、入力欄のフォームの後ろ・外に置き、名前は入れない方が選ばれている', () => {
    enter([item(1)]);
    const form = document.querySelector('form')!;
    for (const control of [names(), copyButton(), put()]) {
      expect(form.contains(control)).toBe(false);
      expect(form.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(names()).not.toBeChecked();
    expect(NAMES_LABEL).toBe('書いた人の名前を入れる');
  });

  it('Given 1 件も無い / Then 2 つとも押せず、コピーも送りもしない', async () => {
    enter();
    expect(copyButton()).toHaveAttribute('aria-disabled', 'true');
    expect(put()).toBeDisabled();
    await click(copyButton());
    await click(put());
    expect(writeText).not.toHaveBeenCalled();
    expect(puts()).toEqual([]);
  });

  it('Given 一覧 / When コピー / Then 話題の見出しつきの Markdown をコピーして、そう言う', async () => {
    saveResumeIdentity(RESUME);
    enter([item(1, { topicId: 't-1' }), item(2)]);
    deliver(topicFrame([['t-1', '認証']], '認証'));
    await click(copyButton());
    expect(written).toEqual(['## メモ\n\n### 認証\n\n- K1 … B1\n\n### ルーム全体\n\n- K2 … B2']);
    // 読み上げの領域は、字が入る前から在る
    expect(screen.getByText(COPY_DONE)).toHaveAttribute('role', 'status');
  });

  it('Given コピーできない / Then 手で選べる欄に全文を出す', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'));
    enter([item(1)]);
    await click(copyButton());
    expect(screen.getByText(COPY_FAILED)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: COPY_MANUAL_FIELD })).toHaveValue('## メモ\n\n- K1 … B1');
  });

  it('Given 一覧が届く・増える / Then 自動では持ち帰りへ送らない', () => {
    enter([item(1)]);
    deliver(memoFrame([item(1), item(2)]));
    expect(puts()).toEqual([]);
  });

  it('Given 一覧 / When 持ち帰りに入れる / Then 枠 memo で、コピーと同じ Markdown を送り、返事で「入れました」にする', async () => {
    enter([item(1)]);
    await click(put());
    await click(copyButton());
    expect(puts()).toEqual([{ command: 'takeaway.put', slot: 'memo', markdown: written[0] }]);
    deliver({ type: 'takeaway.receipt', slot: 'memo', result: 'stored' });
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeInTheDocument();
    deliver(memoFrame([item(1), item(2)]));
    expect(screen.getByRole('button', { name: '持ち帰りに入れる' })).toBeInTheDocument();
  });

  it('Given 名前を入れるを選ぶ / Then コピーと持ち帰りの両方に名前が入り、端末には残さない', async () => {
    enter([item(1)]);
    const before = JSON.stringify({ ...localStorage });
    fireEvent.click(names());
    await click(copyButton());
    await click(put());
    expect(written).toEqual(['## メモ\n\n- K1 … B1（ゆう）']);
    expect(puts()).toEqual([{ command: 'takeaway.put', slot: 'memo', markdown: written[0] }]);
    expect(JSON.stringify({ ...localStorage })).toBe(before);
  });

  it('Given 欄に書きかけと、返事の来ていない 1 件 / Then 入れるのは保存済みの一覧だけ', async () => {
    enter([item(1)]);
    const body = screen.getByLabelText(BODY_LABEL);
    fireEvent.change(body, { target: { value: '送った分' } });
    fireEvent.keyDown(body, { key: 'Enter', keyCode: 13 });
    fireEvent.change(body, { target: { value: '書きかけ' } });
    await click(copyButton());
    expect(written).toEqual(['## メモ\n\n- K1 … B1']);
  });

  it('Given 大きすぎる一覧 / When 持ち帰りに入れる / Then 送らずに共有の部品の字を出し、コピーは全文を渡す', async () => {
    const items = Array.from({ length: 90 }, (_, i) => item(i + 1, { body: 'あ'.repeat(200) }));
    enter(items);
    await click(put());
    expect(puts()).toEqual([]);
    expect(screen.getByRole('button', { name: 'コピーで持ち帰って' })).toBeInTheDocument();
    await click(copyButton());
    expect(written[0]!.length).toBeGreaterThan(16_000);
  });
});
