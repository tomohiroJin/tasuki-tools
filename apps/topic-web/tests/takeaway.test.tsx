/**
 * 持ち帰りに入れる（#741）。場のお題の札の下端に「持ち帰りに入れる」が出て、押すと場のお題の Markdown
 * （`topicMarkdown`）を `topic` の枠で送る。お題が無いときと下書きのタブでは出ない。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import * as copy from '../src/copy';
import { parseTopicTakeawayReceipt } from '../src/server-message';
import { topicMarkdown } from '../src/topic-markdown';
import { foundBody, readFromCwd as readCss, rulesOf } from '@tasuki/test-css/css-rules';
import { IDLE_STATE, RESUME, ScriptedWebSocket, latestSocket } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/topic/?room=R1');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const TOPIC = { title: 'FizzBuzz', body: '# 条件\n3 のときは Fizz を出す', source: 'manual' as const };

const NO_LIST = { items: [], nextId: 1 };

function enterWith(state: object): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver({ type: 'topic', state });
  });
}

const PUT = { name: '持ち帰りに入れる' };
const puts = () => latestSocket().sentJson().filter((m) => m.command === 'takeaway.put');

describe('お題の持ち帰り', () => {
  it('Given 場にお題がある / When 持ち帰りに入れるを押す / Then お題の Markdown を topic の枠で送る', () => {
    enterWith({ ...IDLE_STATE, topic: TOPIC });
    fireEvent.click(screen.getByRole('button', PUT));
    expect(puts()).toEqual([{ command: 'takeaway.put', slot: 'topic', markdown: topicMarkdown({ topic: TOPIC, list: NO_LIST }) }]);
    expect(topicMarkdown({ topic: TOPIC, list: NO_LIST })).toBe('## お題\n\n### FizzBuzz\n\n#### 条件\n3 のときは Fizz を出す');
  });

  // 狭い幅の札は中身の高さで収まる約束（400px 未満）。約 160px の帯を札の中に入れると 522px になった（#766 の 6 回目）
  it('Given メディアクエリのある環境 / When 帯の場所を見る / Then 札の中（広い幅）と札の下の別の行（狭い幅）の 2 つがあり、CSS が片方を隠す', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    enterWith({ ...IDLE_STATE, topic: TOPIC });
    const card = document.querySelector('.topic-current')!;
    const buttons = screen.getAllByRole('button', PUT);
    expect(buttons).toHaveLength(2);
    expect(card.contains(buttons[0]!)).toBe(true);
    expect(card.contains(buttons[1]!)).toBe(false);
    expect(card.nextElementSibling?.className).toContain('topic-reader-takeaway--below');
    // 札の下の帯（狭い幅で見える側）も、札の中と同じ枠・同じ Markdown で送る（#766 の 7 回目）
    // 同じ枠の状態を共有する（送っている間は押しても送らない）ので、押すのは札の下の 1 つだけ
    fireEvent.click(buttons[1]!);
    expect(puts()).toEqual([{ command: 'takeaway.put', slot: 'topic', markdown: topicMarkdown({ topic: TOPIC, list: NO_LIST }) }]);
    const css = readCss('src/index.css');
    expect(foundBody(rulesOf(css, '.topic-reader-takeaway--below'), '.topic-reader-takeaway--below')).toMatch(/display:\s*none;/);
    expect(css).toMatch(/@media \(width < 64rem\)\s*\{\s*\.topic-reader-takeaway--in\s*\{\s*display:\s*none;/);
    // 隠す規則は基本の `display: flex` の規則より後ろ（同じ詳細度なので順で決まる。前に書くと両方見えて、札が 522px になった）
    expect(css.indexOf('@media (width < 64rem) {\n  .topic-reader-takeaway--in')).toBeGreaterThan(css.indexOf('.topic-reader-takeaway {\n  display: flex;'));
  });

  it('Given 場にお題が無い / When 画面を見る / Then 持ち帰りに入れるは出ない', () => {
    enterWith(IDLE_STATE);
    expect(screen.queryByRole('button', PUT)).toBeNull();
  });

  it('Given 下書きのタブ / When 画面を見る / Then 持ち帰りに入れるは出ない（下書きは場に出ていない）', () => {
    enterWith({ ...IDLE_STATE, topic: TOPIC });
    fireEvent.click(screen.getByRole('tab', { name: copy.TAB_DRAFT }));
    expect(screen.queryByRole('button', PUT)).toBeNull();
  });

  it('Given 送った / When 受け取り stored が届く / Then 入れましたを出し 同期の古い印を立てない', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    enterWith({ ...IDLE_STATE, topic: TOPIC });
    fireEvent.click(screen.getByRole('button', PUT));
    act(() => latestSocket().deliver({ type: 'takeaway.receipt', slot: 'topic', result: 'stored' }));
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeTruthy();
    expect(screen.getByText('持ち帰りに入れました。選択画面の「持ち帰り」で見られます。')).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('お題の受け取りの見分け', () => {
  it('Given 受け取りのフレーム / When 見分ける / Then 枠と結果を返す', () => {
    expect(parseTopicTakeawayReceipt(JSON.stringify({ type: 'takeaway.receipt', slot: 'topic', result: 'invalid' }))).toMatchObject({
      slot: 'topic',
      result: 'invalid',
    });
  });

  it.each([
    ['お題のフレーム', JSON.stringify({ type: 'topic', state: { topic: null } })],
    ['結果が無い受け取り', JSON.stringify({ type: 'takeaway.receipt', slot: 'topic' })],
    ['壊れた JSON', '{"type":'],
  ])('Given %s / When 見分ける / Then null', (_label, raw) => {
    expect(parseTopicTakeawayReceipt(raw)).toBeNull();
  });
});

describe('場のお題の持ち帰りの帯の字（CSS・#766 の 1 回目のレビュー）', () => {
  it('Given 札（象牙）のタブの行の帯 / When 添え書きの色の規則を読む / Then 札の字の色（--coal-soft）に揃える（暗い地用の象牙の字だと象牙の札の上で 1.1:1 になる）', () => {
    const sel = '.topic-reader-takeaway .ui-note';
    expect(foundBody(rulesOf(readCss('src/index.css'), sel), sel)).toMatch(/color:\s*var\(--coal-soft\);/);
  });
});
