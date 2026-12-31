/**
 * ルームの画面でのお題の一覧とのつなぎ（#423 段 3b）。偽の WebSocket で、届く `topic` フレームと送るコマンドを見る。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { PollView } from '@tasuki/vote-core';
import { App } from '../src/App';
import {
  APPLY_AGAIN,
  APPLY_AGENDA_LINK,
  APPLY_BUTTON,
  APPLY_DONE,
  APPLY_NONE,
  APPLY_NOTE,
  APPLY_TOPIC_LINK,
  APPLY_ADD_LINK,
  OPEN_BUTTON,
  RESULT_LABEL,
  importButton,
} from '../src/copy';
import { skippedNotice } from '../src/vote-view';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, closedPoll, latestSocket, voteFrame } from './support/vote-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/vote/?room=R1');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const deliver = (msg: unknown): void => {
  act(() => {
    latestSocket().deliver(msg);
  });
};

function renderRoom(poll: PollView | null): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
  });
  deliver(JOINED);
  deliver(ROSTER_FRAME);
  deliver(voteFrame(poll));
}

const sent = (command: string) => latestSocket().sentJson().filter((m) => m.command === command);

/** サーバーが送る形の `topic` フレーム */
const topicFrame = (...titles: string[]) => ({
  type: 'topic',
  state: {
    topic: null,
    generating: false,
    degraded: false,
    aiUnlocked: false,
    list: { items: titles.map((title, i) => ({ id: `t-${i + 1}`, title, votes: null, raised: false })), nextId: titles.length + 1 },
  },
});

describe('お題の一覧を候補にする', () => {
  it('Given 参加した / When 投票の写しの後に一覧が届く / Then ボタンが件数つきで出て、始めると optionKeys つきの vote.open を送る', () => {
    renderRoom(null);
    expect(screen.queryByRole('button', { name: /お題の一覧を候補にする/ })).toBeNull();
    deliver(topicFrame('手順', '待ち'));
    fireEvent.click(screen.getByRole('button', { name: importButton(2) }));
    fireEvent.click(screen.getByRole('button', { name: OPEN_BUTTON }));
    expect(sent('vote.open')).toEqual([
      { command: 'vote.open', question: '', options: ['手順', '待ち'], multiple: false, visibility: 'anonymous', dots: 3, optionKeys: ['t-1', 't-2'] },
    ]);
  });

  it('Given 一覧の無いフレーム（古いサーバー） / When 届く / Then ボタンは出ない', () => {
    renderRoom(null);
    deliver(topicFrame('手順', '待ち'));
    expect(screen.getByRole('button', { name: importButton(2) })).toBeInTheDocument();
    deliver({ type: 'topic', state: { topic: null, generating: false, degraded: false, aiUnlocked: false } });
    expect(screen.queryByRole('button', { name: /お題の一覧を候補にする/ })).toBeNull();
  });
});

const css = readFileSync(resolve(import.meta.dirname, '../src/index.css'), 'utf8');

describe('戻す前の置き場の CSS', () => {
  it('Given 行き先と写し / When 規則を読む / Then 場所を残して隠す（display: none にすると下の並びが動く）', () => {
    expect(css).toMatch(/\.vote-apply-sizer,\s*\.vote-apply > a\[data-hidden\]\s*\{\s*visibility:\s*hidden;\s*\}/);
  });
});

/** 順を戻せる、開票した持ち票の投票 */
const dotsClosed = (over: Partial<PollView> = {}): PollView =>
  closedPoll({ dots: 3, canApply: true, applied: false, yourChoices: [0], ...over });
const applyButton = (): HTMLElement => screen.getByRole('button', { name: APPLY_BUTTON });
const note = (): string => document.querySelector('.vote-apply-status')?.textContent ?? '';
const applySends = () => sent('vote.applyOrder');

describe('この順をお題の一覧に戻す', () => {
  it('Given 戻せる投票 / When 見る / Then 結果の並びの下に操作と、今の順が消えることの 1 文がある', () => {
    renderRoom(dotsClosed());
    const list = screen.getByRole('list', { name: RESULT_LABEL });
    expect(applyButton().compareDocumentPosition(list) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(note()).toBe(APPLY_NOTE);
    // 行き先の場所は取っておくが、戻すまでは見せない（CSS が data-hidden を visibility: hidden にする）
    expect(document.querySelector('.vote-apply > a')).toHaveAttribute('data-hidden');
  });

  it('Given 戻せない投票（canApply が無い） / When 開票を見る / Then 操作は出ない', () => {
    renderRoom(closedPoll({ dots: 3 }));
    expect(screen.queryByRole('button', { name: APPLY_BUTTON })).toBeNull();
  });

  it('Given 戻せる投票 / When 続けて 2 回押す / Then 1 回だけ送り、返事まで aria-disabled（disabled にせずフォーカスを保つ）', () => {
    renderRoom(dotsClosed());
    applyButton().focus();
    fireEvent.click(applyButton());
    fireEvent.click(applyButton());
    expect(applySends()).toEqual([{ command: 'vote.applyOrder', seq: 1 }]);
    expect(applyButton()).toHaveAttribute('aria-disabled', 'true');
    expect(applyButton()).not.toBeDisabled();
    expect(applyButton()).toHaveFocus();
  });

  it('Given 送った / When 戻した返事 / Then できたことと、お題の一覧への行き方が出て、押し直せる', () => {
    renderRoom(dotsClosed());
    fireEvent.click(applyButton());
    deliver(voteFrame(dotsClosed({ applied: true })));
    expect(note()).toBe(APPLY_DONE);
    expect(screen.getByRole('link', { name: APPLY_TOPIC_LINK })).toHaveAttribute('href', '/topic/?room=R1&view=list');
    expect(screen.getByRole('link', { name: APPLY_TOPIC_LINK })).not.toHaveAttribute('data-hidden');
    expect(applyButton()).toHaveAttribute('aria-disabled', 'false');
  });

  it('Given ほかの人が戻した / When 届く / Then 同じ表示になる', () => {
    renderRoom(dotsClosed());
    deliver(voteFrame(dotsClosed({ applied: true })));
    expect(note()).toBe(APPLY_DONE);
    expect(screen.getByRole('link', { name: APPLY_TOPIC_LINK })).toBeInTheDocument();
  });

  it('Given 一度戻した / When もう一度押して返事を受ける / Then 同じ字のまま知らせを作り直し、ボタンは同じ要素のまま', () => {
    renderRoom(dotsClosed({ applied: true }));
    const before = document.querySelector('.vote-apply-status > *')!;
    const button = applyButton();
    fireEvent.click(button);
    expect(applySends()).toEqual([{ command: 'vote.applyOrder', seq: 1 }]);
    deliver(voteFrame(dotsClosed({ applied: true })));
    expect(document.querySelector('.vote-apply-status > *')).not.toBe(before);
    expect(note()).toBe(APPLY_DONE);
    expect(applyButton()).toBe(button);
    expect(applyButton()).toHaveAttribute('aria-disabled', 'false');
  });

  it('Given 送った / When 失敗が返る / Then 送信中を下ろし、理由を出して押し直せる', () => {
    renderRoom(dotsClosed());
    fireEvent.click(applyButton());
    deliver({ type: 'error', code: 'VOTE_CANNOT_APPLY', message: 'この投票の順は戻せません' });
    expect(screen.getByRole('alert')).toHaveTextContent('この投票の順は戻せません');
    expect(applyButton()).toHaveAttribute('aria-disabled', 'false');
  });

  it('Given 送った / When 切れて入り直す / Then 送信中のまま固まらない', () => {
    renderRoom(dotsClosed());
    fireEvent.click(applyButton());
    deliver(JOINED);
    deliver(voteFrame(dotsClosed()));
    expect(applyButton()).toHaveAttribute('aria-disabled', 'false');
  });
});

describe('一覧に無かった候補を伝える・戻した後の行き先', () => {
  const links = (): HTMLAnchorElement[] => [...document.querySelectorAll<HTMLAnchorElement>('.vote-apply > a')];
  const shownLinks = (): (string | null)[] => links().filter((a) => !a.hasAttribute('data-hidden')).map((a) => a.textContent);
  const applied = (skipped: number[], over: Partial<PollView> = {}): PollView => dotsClosed({ applied: true, skipped, ...over });
  const applyText = (): string => document.querySelector('.vote-apply-result')?.textContent ?? '';

  it('Given 戻す前 / When 見る / Then 行き先は 2 つとも場所だけ取り、もう一度の注意はまだ出さない', () => {
    renderRoom(dotsClosed());
    expect(links()).toHaveLength(2);
    expect(shownLinks()).toEqual([]);
    expect(applyText()).toBe(APPLY_NOTE);
  });

  it('Given 全部結べた / When 戻した / Then 「この順にしました」ともう一度の注意、行き先は 2 つ', () => {
    renderRoom(applied([]));
    expect(note()).toBe(APPLY_DONE);
    expect(applyText()).toBe(`${APPLY_DONE}${APPLY_AGAIN}`);
    expect(shownLinks()).toEqual([APPLY_TOPIC_LINK, APPLY_AGENDA_LINK]);
    expect(screen.getByRole('link', { name: APPLY_AGENDA_LINK })).toHaveAttribute('href', '/agenda/?room=R1');
  });

  it('Given 一部が結べない / When 戻した / Then 入れなかった候補の名前を、写しの並び（票の多い順）で出す', () => {
    renderRoom(applied([2, 0]));
    expect(note()).toBe(`${APPLY_DONE}${skippedNotice(['パン', 'そば'])}`);
    expect(skippedNotice(['パン', 'そば'])).toBe('一覧に無い 2 件: パン、そば');
    expect(shownLinks()).toHaveLength(2);
  });

  it('Given 4 件以上が結べない / When 文にする / Then 件数を先に書き、名前は打ち切らずに並べる（切るのは画面の幅）', () => {
    expect(skippedNotice(['a', 'b', 'c', 'd', 'e'])).toBe('一覧に無い 5 件: a、b、c、d、e');
  });

  it('Given 一部が結べない / When 戻した後 / Then もう一度の注意の代わりに、入れなかった候補の 1 行を出す（高さを増やさない）', () => {
    renderRoom(applied([1]));
    expect(applyText()).toBe(`${APPLY_DONE}${skippedNotice(['カレー'])}`);
  });

  it('Given 1 つも結べない / When 戻した / Then 「しました」と言わず、時間割への行き先は出さない', () => {
    renderRoom(applied([0, 1, 2]));
    expect(note()).toBe(APPLY_NONE);
    expect(applyText()).toBe(APPLY_NONE);
    expect(shownLinks()).toEqual([APPLY_TOPIC_LINK]);
  });

  it('Given 戻せる投票 / When 見る / Then 見えない写しが、出し得る形のすべての大きさを持つ（戻しても高さが変わらない）', () => {
    renderRoom(dotsClosed());
    const sizer = document.querySelector('.vote-apply-sizer')!;
    expect(sizer).toHaveAttribute('aria-hidden', 'true');
    const forms = [...sizer.children].map((form) => [...form.children].map((p) => p.getAttribute('data-text')));
    expect(forms).toEqual([[APPLY_NOTE], [APPLY_DONE, APPLY_AGAIN], [APPLY_NONE], [APPLY_DONE, skippedNotice(['あ'])]]);
    expect(sizer.textContent).toBe('');
  });

  it('Given skipped の無い写し（古いサーバー） / When 戻した後 / Then 全部結べた形で読む', () => {
    renderRoom(dotsClosed({ applied: true }));
    expect(note()).toBe(APPLY_DONE);
  });
});

describe('見えない写しの CSS', () => {
  it('Given 写し / When 規則を読む / Then 字を擬似要素で描いて大きさを持つ', () => {
    expect(css).toMatch(/\.vote-apply-sizer p::before\s*\{\s*content:\s*attr\(data-text\);/);
  });
});

describe('「戻す」のまとまりの CSS（高さを変えない・操作を動かさない）', () => {
  const rule = (selector: string): string => css.match(new RegExp(`\\n${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';

  it('Given 入れなかった候補の行 / When 規則を読む / Then 折り返さない 1 行で、はみ出しは「…」で切り、幅を押し広げない', () => {
    const skipped = rule('.vote-apply-skipped');
    expect(skipped).toMatch(/white-space:\s*nowrap;/);
    expect(skipped).toMatch(/text-overflow:\s*ellipsis;/);
    expect(skipped).toMatch(/overflow:\s*hidden;/);
    expect(skipped).toMatch(/inline-size:\s*0;/);
  });

  it('Given 広い板 / When 規則を読む / Then 行き先は「戻す」と同じ行に置き、文は次の段', () => {
    expect(rule('.vote-apply')).toMatch(/flex-wrap:\s*wrap;/);
    expect(rule('.vote-apply > .vote-apply-text')).toMatch(/order:\s*1;/);
  });
});

describe('切断中は順を戻さない', () => {
  it('Given 戻せる投票 / When 接続が切れる / Then 押す前から aria-disabled で、押しても何も送らない', () => {
    renderRoom(dotsClosed());
    expect(applyButton()).toHaveAttribute('aria-disabled', 'false');
    act(() => {
      latestSocket().drop();
    });
    // 押した後に見ると「送信中」でも true になるので、押す前に見る
    expect(applyButton()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(applyButton());
    expect(ScriptedWebSocket.instances.flatMap((ws) => ws.sentJson()).filter((m) => m.command === 'vote.applyOrder')).toEqual([]);
  });
});

describe('隠れる行き先にいた時', () => {
  const agenda = (): HTMLElement => screen.getByRole('link', { name: APPLY_AGENDA_LINK });
  const noneApplied = () => dotsClosed({ applied: true, skipped: [0, 1, 2] });

  it('Given 時間割へのリンクにフォーカス / When ほかの人の操作でリンクが隠れる / Then 「戻す」へ移す', () => {
    renderRoom(dotsClosed({ applied: true, skipped: [] }));
    agenda().focus();
    deliver(voteFrame(noneApplied()));
    expect(applyButton()).toHaveFocus();
  });

  it('Given リンクの外にいる / When リンクが隠れる / Then フォーカスは動かさない', () => {
    renderRoom(dotsClosed({ applied: true, skipped: [] }));
    const copyButton = screen.getAllByRole('button').find((b) => b !== applyButton())!;
    copyButton.focus();
    deliver(voteFrame(noneApplied()));
    expect(copyButton).toHaveFocus();
  });
});

describe('一部が結べない時の、次の一手と目立たせ方', () => {
  const rule = (selector: string): string => css.match(new RegExp(`\\n${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
  const topicLink = (): HTMLElement => document.querySelector<HTMLElement>('.vote-apply > a')!;

  it('Given 一覧へのリンクにフォーカス / When 一部が結べない形に変わる / Then 同じ要素のまま「お題の一覧に足す」になり、フォーカスは落ちない', () => {
    renderRoom(dotsClosed({ applied: true, skipped: [] }));
    const link = screen.getByRole('link', { name: APPLY_TOPIC_LINK });
    link.focus();
    deliver(voteFrame(dotsClosed({ applied: true, skipped: [1] })));
    expect(topicLink()).toBe(link);
    expect(link).toHaveTextContent(APPLY_ADD_LINK);
    expect(APPLY_ADD_LINK).toBe('お題の一覧に足す');
    expect(link).toHaveAttribute('href', '/topic/?room=R1&view=list');
    expect(link).toHaveFocus();
  });

  it.each([
    ['全部結べた', []],
    ['1 つも結べない', [0, 1, 2]],
  ] as const)('Given %s / When 戻した / Then 一覧への行き先は「お題の一覧を見る」のまま', (_name, skipped) => {
    renderRoom(dotsClosed({ applied: true, skipped: [...skipped] }));
    expect(topicLink()).toHaveTextContent(APPLY_TOPIC_LINK);
  });

  it('Given 一部が結べない / When 規則を読む / Then 金色は抜けた行で、「この順にしました」は普通の色（光る動きは残す）', () => {
    expect(rule('.vote-apply-status > .vote-apply-skipped')).toMatch(/color:\s*var\(--gold-bright\);/);
    expect(rule('.vote-apply-status > p[data-done]:not(:has(+ .vote-apply-skipped))')).toMatch(/color:\s*var\(--gold-bright\);/);
    expect(rule('.vote-apply-status > p[data-done]')).not.toMatch(/color:/);
    expect(rule('.vote-apply-status > p[data-done]')).toMatch(/animation:\s*vote-apply-flash/);
  });
});
