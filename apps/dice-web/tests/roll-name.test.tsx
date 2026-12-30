/**
 * @requirements #919 名前のある保存したパターンの札で振ると名前を送り、ログと書き出しに出す。
 * 伏せた未公開の振りの名前は、ほかの人の画面にも、人に渡す書き出しにも出さない
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { MAX_ROLL_NAME, type RollView } from '@tasuki/dice-core';
import { App } from '../src/App';
import { RollLog } from '../src/components/RollLog';
import { LastRoll } from '../src/components/rail/LastRoll';
import { ROLL_BUTTON, patternRollLabel } from '../src/copy-input';
import { MAX_PATTERN_NAME } from '../src/input/patterns';
import { wireRollName } from '../src/input/roll-name';
import { exportRowsOf } from '../src/result/export-rows';
import { logCsv } from '../src/result/log-csv';
import { logMarkdown } from '../src/result/log-markdown';
import { DICE_PATTERNS_KEY } from '../src/storage/dice-patterns';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, diceFrame, hiddenRoll, latestSocket, rollView } from './support/dice-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

const spec = (sides: number) => ({ terms: [{ count: 1, sides, color: 'auto' }], modifier: 0 });
const PATTERNS = [
  { id: 'a', name: '命中', spec: spec(20) },
  { id: 'b', name: '', spec: spec(6) },
];

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: PATTERNS }));
  window.history.replaceState(null, '', '/dice/?room=R1');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderRoom(): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(diceFrame([]));
  });
}

const card = (expr: string): HTMLElement => screen.getByRole('button', { name: patternRollLabel(expr) });
const sentRolls = () => latestSocket().sentJson().filter((m) => m.command === 'dice.roll');

describe('振るときに名前を送る', () => {
  it('Given 名前のある札 / When 短く押す / Then dice.roll にその名前が載る', () => {
    // Given
    renderRoom();
    // When
    fireEvent.click(card('命中 1D20'));
    // Then
    expect(sentRolls()).toEqual([expect.objectContaining({ name: '命中' })]);
  });

  it('Given 名前のある札 / When 長押しして離す / Then 強さと名前の両方が載る', () => {
    // Given
    renderRoom();
    const target = card('命中 1D20');
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 100, bottom: 44, width: 100, height: 44 } as DOMRect);
    const at = { button: 0, isPrimary: true, pointerId: 1, clientX: 50, clientY: 20 };
    // When
    fireEvent.pointerDown(target, at);
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    fireEvent.pointerUp(target, at);
    fireEvent.click(target, { detail: 1 });
    // Then
    expect(sentRolls()).toEqual([expect.objectContaining({ name: '命中', power: 'strong' })]);
  });

  it('Given 名前の無い札 / When 押す / Then name のキーを送らない', () => {
    // Given
    renderRoom();
    // When
    fireEvent.click(card('1D6'));
    // Then
    expect(sentRolls()).toHaveLength(1);
    expect('name' in sentRolls()[0]!).toBe(false);
  });

  it('Given 名前のある札で式を組んだ後 / When 「振る」を押す / Then name を送らない', () => {
    // Given
    renderRoom();
    fireEvent.click(card('命中 1D20'));
    act(() => {
      latestSocket().deliver(diceFrame([]));
    });
    // When
    fireEvent.click(screen.getByRole('button', { name: ROLL_BUTTON }));
    // Then
    expect(sentRolls()).toHaveLength(2);
    expect('name' in sentRolls()[1]!).toBe(false);
  });
});

/** @requirements #917・#919（使う人のものを前に並べ替えた一覧でも、押した札の名前を送る） */
describe('見せる順が保存の順と違っても、押した札の名前と式を送る', () => {
  // 保存の順は 初め → 命中 → 初め → ダメージ → 回避。見せる順は 命中・ダメージ・回避 が前
  const MIXED = [
    { id: 'initial:1D6', name: '', spec: spec(6) },
    { id: 'a', name: '命中', spec: spec(20) },
    { id: 'initial:2D6', name: '', spec: { terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 0 } },
    { id: 'b', name: 'ダメージ', spec: spec(8) },
    { id: 'c', name: '回避', spec: spec(10) },
  ];
  const PICKS = [
    ['命中', '命中 1D20', 20],
    ['ダメージ', 'ダメージ 1D8', 8],
    ['回避', '回避 1D10', 10],
  ] as const;

  beforeEach(() => localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: MIXED })));

  it.each(PICKS)('Given 並べ替えた一覧 / When 「%s」を短く押す / Then その札の名前と式を送る', (name, label, sides) => {
    // Given
    renderRoom();
    expect(card('命中 1D20').compareDocumentPosition(card('1D6')) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    // When
    fireEvent.click(card(label));
    // Then
    expect(sentRolls()).toEqual([expect.objectContaining({ name, terms: [expect.objectContaining({ sides })] })]);
  });

  it.each(PICKS)('Given 並べ替えた一覧 / When 「%s」を長押しして離す / Then その札の名前と式を送る', (name, label, sides) => {
    // Given
    renderRoom();
    const target = card(label);
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 100, bottom: 44, width: 100, height: 44 } as DOMRect);
    const at = { button: 0, isPrimary: true, pointerId: 1, clientX: 50, clientY: 20 };
    // When
    fireEvent.pointerDown(target, at);
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    fireEvent.pointerUp(target, at);
    fireEvent.click(target, { detail: 1 });
    // Then
    expect(sentRolls()).toEqual([expect.objectContaining({ name, power: 'strong', terms: [expect.objectContaining({ sides })] })]);
  });
});

describe('送る名前の整え', () => {
  it('Given 画面の保存の上限と wire の上限 / Then 同じ値', () => {
    // Given（定数そのものを確かめる）
    // When
    const limit = MAX_ROLL_NAME;
    // Then
    expect(limit).toBe(MAX_PATTERN_NAME);
  });

  it.each([
    ['そのまま', '命中', '命中'],
    ['前後の空白・改行・双方向の制御文字', '  命\u202e中\n判定 ', '命中 判定'],
    // `…` はサーバーの整え（NFKC）で 3 字に広がる。切ってから送らないと、その札で振れなくなる
    ['整えると上限を超える名前は上限で切る', '\u2026'.repeat(8), '.'.repeat(20)],
    ['サロゲートペアは 1 字', '🎲'.repeat(21), '🎲'.repeat(20)],
  ])('%s', (_label, raw, expected) => {
    // Given（名前は表の値）
    // When
    const name = wireRollName(raw);
    // Then
    expect(name).toBe(expected);
  });

  it.each([undefined, '', ' \u3000 ', '\u200d'])('%j は名前なし', (raw) => {
    // Given（名前は表の値）
    // When
    const name = wireRollName(raw);
    // Then
    expect(name).toBeUndefined();
  });
});

function renderLog(rolls: RollView[]) {
  return render(
    <RollLog rolls={rolls} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} onClear={() => undefined} cleared={0} />,
  );
}

describe('ログの行の名前', () => {
  it('Given 名前のある振り / When 見る / Then 式の前に名前があり、行の読み上げの名前に名前と式が 1 回ずつ入る', () => {
    // When
    const { container } = renderLog([rollView({ name: '命中', elapsedMs: 1000 })]);
    // Then
    expect(container.querySelector('.dice-entry-head')).toHaveTextContent('あや 命中 2D6+1');
    expect(container.querySelector('.dice-entry-name')).toHaveTextContent('命中');
    expect(screen.getByRole('listitem', { name: 'あや 命中 2D6+1' })).toBeInTheDocument();
  });

  it('Given 名前の無い振り（古いサーバーの枠も同じ） / When 見る / Then 今までどおり振った人と式だけ', () => {
    // When
    const { container } = renderLog([rollView({ elapsedMs: 1000 })]);
    // Then
    expect(container.querySelector('.dice-entry-name')).toBeNull();
    expect(screen.getByRole('listitem', { name: 'あや 2D6+1' })).toBeInTheDocument();
  });

  it('Given 他人の伏せた振りに名前が誤って届いた / When 見る / Then 名前は DOM に出さない', () => {
    // When
    renderLog([hiddenRoll({ name: '呪いの一撃', elapsedMs: 1000 })]);
    // Then
    expect(document.body.innerHTML).not.toContain('呪いの一撃');
    expect(within(document.body).getByRole('listitem', { name: 'ゆう 1D20' })).toBeInTheDocument();
  });
});

const renderLast = (roll: RollView) =>
  render(<LastRoll roll={roll} you="p1" sinceReceivedMs={1000} canReveal onReveal={() => undefined} />);
const lastLine = (container: HTMLElement): HTMLElement => container.querySelector<HTMLElement>('.dice-last-expr')!;

describe('直前の札の名前', () => {
  it('Given 名前のある振り / When 見る / Then 式の行に「名前 式」の順で全部があり、title は持たない', () => {
    // Given
    const name = '命中判定あいうえおかきくけこさしすせそた';
    // When
    const { container } = renderLast(rollView({ name }));
    // Then
    expect(lastLine(container).textContent).toBe(`${name} 2D6+1`);
    expect(lastLine(container).querySelector('.dice-last-roll')?.textContent).toBe(name);
    expect(container.querySelector('[title]')).toBeNull();
    expect(screen.getByRole('group', { name: '直前の結果' })).toHaveTextContent(`あや ${name} 2D6+1`);
  });

  it('Given 名前の無い振り / When 見る / Then 式の行は式だけ', () => {
    // When
    const { container } = renderLast(rollView());
    // Then
    expect(lastLine(container).textContent).toBe('2D6+1');
    expect(container.querySelector('.dice-last-roll')).toBeNull();
  });

  it('Given 他人の伏せた未公開の振りに名前が誤って届いた / When 見る / Then 札の DOM に名前を出さない', () => {
    // When
    const { container } = renderLast(hiddenRoll({ name: '呪いの一撃' }));
    // Then
    expect(container.innerHTML).not.toContain('呪いの一撃');
    expect(lastLine(container).textContent).toBe('1D20');
  });

  it('Given 自分の伏せた未公開の振り / When 見る / Then 本人の札には名前を出す', () => {
    // When
    const { container } = renderLast(rollView({ name: '呪いの一撃', secret: true }));
    // Then
    expect(lastLine(container).textContent).toBe('呪いの一撃 2D6+1');
  });
});

const AT = { wallMs: Date.UTC(2026, 11, 30, 3, 0), tzOffsetMin: 540 };
const rowsOf = (roll: RollView) => exportRowsOf([roll], () => true);

describe('書き出しの名前', () => {
  it.each([
    ['数式', '=1+1', '"\'=1+1"', '=1+1'],
    ['表の区切り', 'a|b', '"a|b"', 'a\\|b'],
    ['改行', 'a\nb', '"a\nb"', 'a b'],
    ['HTML', '<script>', '"<script>"', '\\<script\\>'],
  ])('%s の名前は、振った人の名前と同じ逃がし方で CSV と Markdown に出る', (_label, name, csv, md) => {
    // Given
    const rows = rowsOf(rollView({ name }));
    // When
    const csvLine = logCsv(rows).split('\r\n')[1]!;
    const mdLine = logMarkdown(rows, AT).split('\n')[4]!;
    // Then
    expect(csvLine).toContain(`"あや",${csv},"2D6+1",`);
    expect(mdLine).toContain(`| あや | ${md} | 2D6+1 |`);
  });

  it('Given 名前の無い振りだけ / When 書き出す / Then 名前の列はあり、欄は空', () => {
    // Given
    const rows = rowsOf(rollView());
    // When
    const csv = logCsv(rows).split('\r\n');
    const md = logMarkdown(rows, AT).split('\n');
    // Then
    expect(csv[0]).toContain('seq,roller,name,expr,');
    expect(csv[1]).toContain('"あや","","2D6+1",');
    expect(md[2]).toContain('| 振った人 | 名前 | 式 |');
    expect(md[4]).toContain('| あや |  | 2D6+1 |');
  });

  it('Given 自分の伏せた未公開の振り / When 書き出す / Then 名前は入れない（出力は人に渡すもの）', () => {
    // Given
    const rows = rowsOf(rollView({ name: '呪いの一撃', secret: true }));
    // When
    const text = logCsv(rows) + logMarkdown(rows, AT);
    // Then
    expect(text).not.toContain('呪いの一撃');
  });

  it('Given 見せた後の伏せた振り / When 書き出す / Then 名前を入れる', () => {
    // Given
    const rows = rowsOf(rollView({ name: '呪いの一撃', secret: true, revealed: true }));
    // When
    const text = logMarkdown(rows, AT);
    // Then
    expect(text).toContain('呪いの一撃');
  });
});
