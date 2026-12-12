/** 持ち帰りに入れるボタン（#741）。文言は手で書く（実装の定数を引かない）。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TakeawayPutButton, type TakeawayPort, type TakeawayPutStatus } from '../src/room/index.js';
import { TAKEAWAY_PUT_LABEL, TAKEAWAY_PUT_LABEL_PHRASES } from '../src/room/takeaway-put-button.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function port(status: TakeawayPutStatus) {
  const put = vi.fn();
  const p: TakeawayPort = { put, statusOf: () => status };
  return { p, put };
}

/** 状態を後から替えられる口（押しても状態が変わらない「失敗が続く」ような場面を作る）。 */
function mutablePort(first: TakeawayPutStatus) {
  const state = { status: first };
  const put = vi.fn();
  const p: TakeawayPort = { put, statusOf: () => state.status };
  return { p, put, state };
}

/** 読み上げの領域。役割 `status` ではなく `aria-live` で引く。 */
const liveNote = (container: HTMLElement): HTMLElement => container.querySelector<HTMLElement>('[aria-live="polite"]')!;

/** 部品の根の中で「流れに入る」要素（絶対配置で隠したものを除く）の並び。 */
function flowShape(container: HTMLElement): string[] {
  const out: string[] = [];
  const walk = (el: Element, depth: number): void => {
    for (const child of Array.from(el.children)) {
      if (child.classList.contains('ui-visually-hidden')) continue;
      out.push(`${depth}:${child.tagName}`);
      // 結果の字の中（セル）は、状態によらず同じ数で並ぶ。
      walk(child, depth + 1);
    }
  };
  walk(container, 0);
  return out;
}

describe('TakeawayPutButton', () => {
  it('Given どの置き場でも / When 描く / Then 縦の寄せ・横の寄せを自分で言い切らない（横並びの行の中央揃えを上書きしない。伸びる枠は置き場の CSS が寄せる・#763）', () => {
    render(<TakeawayPutButton port={port('idle').p} slot="log" markdown="x" />);
    const button = screen.getByRole('button', { name: '持ち帰りに入れる' });
    expect(button.style.alignSelf).toBe('');
    expect(button.style.justifySelf).toBe('');
    // 自分で言い切るのは「縮めない・親より広くならない」だけ（どの道具の狭い置き場でも同じ大きさで出る）
    expect(button.style.flex).toBe('0 0 auto');
    expect(button.style.maxInlineSize).toBe('100%');
    expect(button.style.width).toBe('');
    expect(button.style.flexGrow).toBe('0');
    expect(button.className).toBe('ui-button ui-button--secondary');
  });

  it('Given idle / When 押す / Then 枠と Markdown をそのまま渡し、読み上げの領域は空', () => {
    const { p, put } = port('idle');
    const { container } = render(<TakeawayPutButton port={p} slot="log" markdown="# 題" />);
    fireEvent.click(screen.getByRole('button', { name: '持ち帰りに入れる' }));
    expect(put).toHaveBeenCalledWith('log', '# 題');
    expect(liveNote(container).textContent).toBe('');
  });

  it('Given どの状態でも / When 描く / Then 役割 status・alert を名乗らない（既存の画面の「status は 1 つ」を崩さない）', () => {
    for (const status of ['idle', 'sending', 'stored', 'too-large', 'full', 'too-soon', 'failed'] as const) {
      const { p } = port(status);
      const { container } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
      expect(screen.queryAllByRole('status')).toEqual([]);
      expect(container.querySelectorAll('[role="status"], [role="alert"]')).toHaveLength(0);
      expect(liveNote(container).getAttribute('aria-atomic')).toBe('true');
      cleanup();
    }
  });

  it('Given 押す前・送信中・成功・失敗 / When 流れに入る要素を並べる / Then 数も並びも同じ（知らせを流れに出さない）', () => {
    const shapes = (['idle', 'sending', 'stored', 'too-large', 'full', 'too-soon', 'failed'] as const).map((status) => {
      const { container } = render(<TakeawayPutButton port={port(status).p} slot="log" markdown="x" />);
      const shape = flowShape(container);
      cleanup();
      return shape;
    });
    for (const shape of shapes) expect(shape).toEqual(shapes[0]);
    // 部品の根（1 つの枠）の直下は「ボタン」「添え書き」「目に見えない読み上げの領域」の 3 つ（行き先のリンクは口がルームのコードを持つときだけ。下の試験）。
    const { container } = render(<TakeawayPutButton port={port('failed').p} slot="log" markdown="x" />);
    expect(container.children).toHaveLength(1);
    expect(Array.from(container.children[0]!.children).map((c) => c.tagName)).toEqual(['BUTTON', 'P', 'P']);
    expect(liveNote(container).classList.contains('ui-visually-hidden')).toBe(true);
  });

  it.each([
    ['idle', '持ち帰りに入れる'],
    ['sending', '入れています…'],
    ['stored', '持ち帰りに入れました'],
    ['too-large', 'コピーで持ち帰って'],
    ['full', '先に外してください'],
    ['too-soon', '少し待ってください'],
    ['failed', '押し直してください'],
  ] as const)('Given %s / When 描く / Then ボタンの読み上げ名は見えている字と一致する', (status, label) => {
    const { p } = port(status);
    const { container } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    expect(screen.getByRole('button', { name: label })).toBeTruthy();
    const button = container.querySelector('button')!;
    // 見えている字は 1 つだけ。残りは見えず・読まれない（幅だけを取る）。
    const cells = Array.from(button.querySelectorAll<HTMLElement>('span > span'));
    expect(cells).toHaveLength(7);
    const visible = cells.filter((c) => c.style.visibility === 'visible');
    expect(visible.map((c) => c.textContent)).toEqual([label]);
    for (const c of cells.filter((x) => !visible.includes(x))) {
      expect(c.style.visibility).toBe('hidden');
      expect(c.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('Given すべての状態 / When 字を重ねる / Then 同じセルに置き、いちばん長い字で幅を取る', () => {
    const { container } = render(<TakeawayPutButton port={port('idle').p} slot="log" markdown="x" />);
    const cells = Array.from(container.querySelectorAll<HTMLElement>('button span > span'));
    for (const c of cells) expect(c.style.gridArea).toBe('1 / 1');
    expect(cells.map((c) => c.textContent)).toContain('押し直してください');
  });

  it('Given sending / When 描く / Then `disabled` でなく aria-disabled（フォーカスを持ったまま・押しても送らない）', () => {
    const { p, put } = port('sending');
    render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    const button = screen.getByRole('button') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(put).not.toHaveBeenCalled();
  });

  it('Given 押せる状態 / When 描く / Then aria-disabled を付けない', () => {
    for (const status of ['idle', 'stored', 'too-large', 'full', 'too-soon', 'failed'] as const) {
      render(<TakeawayPutButton port={port(status).p} slot="log" markdown="x" />);
      expect(screen.getByRole('button').hasAttribute('aria-disabled')).toBe(false);
      cleanup();
    }
  });

  it('Given キーボードで押す / When 押す・送信中・成功の後 / Then フォーカスはボタンに残り、送信中の 2 回目は送らない（#741 の 4 回目・V2）', () => {
    const { p, put, state } = mutablePort('idle');
    const { rerender } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    const button = screen.getByRole('button') as HTMLButtonElement;
    button.focus();
    expect(document.activeElement).toBe(button);
    state.status = 'sending';
    fireEvent.click(button);
    expect(put).toHaveBeenCalledTimes(1);
    rerender(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(put).toHaveBeenCalledTimes(1);
    state.status = 'stored';
    rerender(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(put).toHaveBeenCalledTimes(2);
  });

  it('Given disabled 指定 / When 描く / Then 押せない', () => {
    const { p } = port('idle');
    render(<TakeawayPutButton port={p} slot="log" markdown="x" disabled />);
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([
    ['sending', '入れています…'],
    ['stored', '持ち帰りに入れました。選択画面の「持ち帰り」で見られます。'],
    ['too-large', '大きすぎて入れられません。コピーで持ち帰ってください'],
    ['full', '持ち帰りがいっぱいです。選択画面の「持ち帰り」で外してから入れてください'],
    ['too-soon', '少し待ってから押してください'],
    ['failed', '入れられませんでした。もう一度押してください'],
  ] as const)('Given %s / When 描く / Then 詳しい文は目に見えない読み上げの領域に入る', (status, text) => {
    const { p } = port(status);
    const { container } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    expect(liveNote(container).textContent).toBe(text);
    expect(liveNote(container).classList.contains('ui-visually-hidden')).toBe(true);
  });

  it('Given 失敗のまま押しても失敗が続く / When 2 回押す / Then 2 回目も読み上げが付け直され、ボタンの字も一度「入れています…」を経る', () => {
    vi.useFakeTimers();
    const { p, put, state } = mutablePort('failed');
    const { container } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    const before = liveNote(container).firstElementChild;
    expect(before?.textContent).toBe('入れられませんでした。もう一度押してください');
    fireEvent.click(screen.getByRole('button'));
    expect(put).toHaveBeenCalledTimes(1);
    expect(state.status).toBe('failed');
    const after = liveNote(container).firstElementChild;
    expect(after?.textContent).toBe('入れられませんでした。もう一度押してください');
    expect(after).not.toBe(before);
    expect(screen.getByRole('button', { name: '入れています…' })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByRole('button', { name: '押し直してください' })).toBeTruthy();
    const mid = liveNote(container).firstElementChild;
    fireEvent.click(screen.getByRole('button'));
    expect(liveNote(container).firstElementChild).not.toBe(mid);
  });

  it('Given 元の字 / When 押して返事がすぐ来る / Then 結果の字をすぐ見せる（早い返事を遅らせない）', () => {
    const { p, state } = mutablePort('idle');
    render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    state.status = 'stored';
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeTruthy();
  });

  it('Given 結果が出た / When 数秒たつ / Then ボタンの字は元へ戻り、読み上げの領域は空になる', () => {
    vi.useFakeTimers();
    const { p } = port('stored');
    const { container } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(screen.getByRole('button', { name: '持ち帰りに入れる' })).toBeTruthy();
    expect(liveNote(container).textContent).toBe('');
  });

  it.each([
    ['too-large', 'コピーで持ち帰って', '大きすぎて入れられません。コピーで持ち帰ってください'],
    ['full', '先に外してください', '持ち帰りがいっぱいです。選択画面の「持ち帰り」で外してから入れてください'],
    ['too-soon', '少し待ってください', '少し待ってから押してください'],
    ['failed', '押し直してください', '入れられませんでした。もう一度押してください'],
  ] as const)('Given 失敗（%s） / When 長く待つ / Then 字も読み上げも残る（読む前に消えない・#741 の 4 回目 V5）', (status, label, detail) => {
    vi.useFakeTimers();
    const { p } = port(status);
    const { container } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByRole('button', { name: label })).toBeTruthy();
    expect(liveNote(container).textContent).toBe(detail);
  });

  it.each(['too-large', 'full', 'too-soon', 'failed'] as const)(
    'Given 失敗（%s）の字が出ている / When 送る中身が変わる / Then 元の字へ戻り、読み上げの領域は空になる（#741 の 4 回目 V5）',
    (status) => {
      const { p } = port(status);
      const { container, rerender } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
      expect(screen.queryByRole('button', { name: '持ち帰りに入れる' })).toBeNull();
      rerender(<TakeawayPutButton port={p} slot="log" markdown="xy" />);
      expect(screen.getByRole('button', { name: '持ち帰りに入れる' })).toBeTruthy();
      expect(liveNote(container).textContent).toBe('');
    },
  );

  it('Given 成功の字が出ている / When 送る中身が変わる / Then 成功の字は 4 秒の間そのまま（中身が変わっても失敗のようには消さない）', () => {
    const { p } = port('stored');
    const { rerender } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    rerender(<TakeawayPutButton port={p} slot="log" markdown="xy" />);
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeTruthy();
  });

  it('Given 失敗の字 / When 見える字を数える / Then どれも 10 字以内（ボタンの幅はいちばん長い字で決まる）', () => {
    for (const label of ['コピーで持ち帰って', '先に外してください', '少し待ってください', '押し直してください', '持ち帰りに入れました']) {
      expect([...label].length, label).toBeLessThanOrEqual(10);
    }
  });

  it('Given 送信中 / When 長く待つ / Then 字は戻らない（返事が来るまで「入れています…」）', () => {
    vi.useFakeTimers();
    render(<TakeawayPutButton port={port('sending').p} slot="log" markdown="x" />);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByRole('button', { name: '入れています…' })).toBeTruthy();
  });

  it('Given どの状態でも / When 描く / Then 押す前から見える添え書きがあり、ボタンの説明（aria-describedby）として結ばれる（#766）', () => {
    render(<TakeawayPutButton port={port('idle').p} slot="log" markdown="x" />);
    const note = screen.getByText('ルームの「持ち帰り」に入れます。ほかの道具の結果とまとめてコピー・保存できます。ルームが消えると、持ち帰りも消えます。');
    expect(note.classList.contains('ui-visually-hidden')).toBe(false);
    expect(note.getAttribute('aria-hidden')).toBeNull();
    expect(note.style.visibility).toBe('visible');
    expect(screen.getByRole('button').getAttribute('aria-describedby')).toBe(note.id);
    expect(note.id).not.toBe('');
  });

  it('Given 口がルームのコードを持つ / When 入れた後（stored） / Then 添え書きの場所に、新しいタブで開く行き先のリンクが入れ替わり、href は /?room=コード&view=takeaway', () => {
    const p: TakeawayPort = { put: vi.fn(), statusOf: () => 'stored', roomCode: '朝会 モブ-a1b2' };
    const { container } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    const link = screen.getByRole('link', { name: '持ち帰りを開く（新しいタブ）' }) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/?room=%E6%9C%9D%E4%BC%9A+%E3%83%A2%E3%83%96-a1b2&view=takeaway');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    // 添え書きと同じセル（同じ格子の同じ場所）に重ねる。添え書きは場所だけ残して隠し、帯の高さを変えない（#766 の 1 回目のレビュー）
    // リンクは一言と並ぶ行（storedStyle）に入り、その行が添え書きと同じセルに重なる（#766 の 2 回目のレビュー）
    const row = link.parentElement as HTMLElement;
    expect(row.style.gridArea).toBe('1 / 1');
    expect(row.parentElement).toBe(container.querySelector('p.ui-note'));
    const note = screen.getByText(/^ルームの「持ち帰り」に入れます/);
    expect(note.style.gridArea).toBe('1 / 1');
    expect(note.style.visibility).toBe('hidden');
    expect(row.parentElement?.style.display).toBe('grid');
  });

  it('Given 口がルームのコードを持つ / When 入れた後（stored） / Then 帯の中にチェックの印つきの一言「持ち帰りに入れました」（ボタンと同じ言葉）がリンクと同じ塊で並ぶ。入れる前は出ない（#766 の 3 回目のレビュー）', () => {
    const stored: TakeawayPort = { put: vi.fn(), statusOf: () => 'stored', roomCode: 'room-1' };
    const { container } = render(<TakeawayPutButton port={stored} slot="log" markdown="x" />);
    // 言葉がボタンと同じなので、字でなく要素（data-put-stored）で引き当てる
    const said = container.querySelector<HTMLElement>('[data-put-stored]')!;
    expect(said.textContent).toBe('持ち帰りに入れました');
    expect(said.parentElement).toBe(screen.getByRole('link', { name: '持ち帰りを開く（新しいタブ）' }).parentElement);
    expect(said.closest('[aria-hidden="true"]')).toBeNull();
    // チェックの印は飾り（読み上げの名前に混ざらない）
    const mark = said.querySelector('svg')!;
    expect(mark.getAttribute('aria-hidden')).toBe('true');
    cleanup();
    const idle = render(<TakeawayPutButton port={{ put: vi.fn(), statusOf: () => 'idle', roomCode: 'room-1' }} slot="log" markdown="x" />);
    expect(idle.container.querySelector('[data-put-stored]')).toBeNull();
  });

  it('Given 入れた後の一言とリンクの行 / When 折り返す / Then 2 行を詰めて上に寄せる（align-content: flex-start）。間は小さい（rowGap は --space-1）', () => {
    const stored: TakeawayPort = { put: vi.fn(), statusOf: () => 'stored', roomCode: 'room-1' };
    render(<TakeawayPutButton port={stored} slot="log" markdown="x" />);
    const row = screen.getByRole('link', { name: '持ち帰りを開く（新しいタブ）' }).parentElement as HTMLElement;
    expect(row.style.alignContent).toBe('flex-start');
    expect(row.style.rowGap).toBe('var(--space-1)');
    // 一言の中でも、印と字が並ばない狭さでは字を下の行へ回す
    expect((screen.getByText('持ち帰りに入れました', { selector: '[data-put-stored] span' }).parentElement as HTMLElement).style.flexWrap).toBe('wrap');
  });

  it('Given 入れた後 / When 送る中身が変わる（ダイスの振り直しなど） / Then 一言は消え、リンクは残る。押し直すと一言が戻る', () => {
    const state = { status: 'idle' as TakeawayPutStatus };
    const p: TakeawayPort = { put: vi.fn(), statusOf: () => state.status, roomCode: 'room-1' };
    const { container, rerender } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    fireEvent.click(screen.getByRole('button'));
    state.status = 'stored';
    rerender(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    expect(container.querySelector('[data-put-stored]')).not.toBeNull();
    rerender(<TakeawayPutButton port={p} slot="log" markdown="y" />);
    expect(container.querySelector('[data-put-stored]'), '中身が変わったら「入れました」と言わない').toBeNull();
    expect(screen.getByRole('link', { name: '持ち帰りを開く（新しいタブ）' }), 'リンクは残す').toBeTruthy();
    fireEvent.click(screen.getByRole('button'));
    expect(container.querySelector('[data-put-stored]'), '押し直せば、いまの中身を入れたので一言が戻る').not.toBeNull();
  });

  // #766 の 4 回目のレビュー: 入れた中身を枠ごとに口（port）が 1 か所で持つ。どの部品も「入れた中身」と「今の中身」を比べ、同じ時だけ一言を出す。
  // 前は部品ごとの `presses > 0` でしか消えず、押していない側（ポーカーのシート・作り直された部品）が「入れました」のまま残った。
  it('Given 口が入れた中身を持つ / When 押していない部品が、入れた中身と同じ中身を描く / Then 一言を出す。違う中身を描く部品は一言を出さず、ボタンの字も元へ戻る（どの部品でも同じ答え）', () => {
    const stored: TakeawayPort = { put: vi.fn(), statusOf: () => 'stored', roomCode: 'room-1', putContentOf: () => 'x' };
    const same = render(<TakeawayPutButton port={stored} slot="log" markdown="x" />);
    expect(same.container.querySelector('[data-put-stored]'), '入れた中身と同じ').not.toBeNull();
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeTruthy();
    cleanup();
    const other = render(<TakeawayPutButton port={stored} slot="log" markdown="xy" />);
    expect(other.container.querySelector('[data-put-stored]'), '入れていない中身には言わない（一度も押していない部品でも）').toBeNull();
    expect(screen.getByRole('button', { name: '持ち帰りに入れる' }), 'ボタンの字も元へ戻る').toBeTruthy();
    expect(screen.getByRole('link', { name: '持ち帰りを開く（新しいタブ）' }), 'リンクは残す').toBeTruthy();
  });

  it('Given 口が入れた中身を持つ / When 部品が作り直される（key が変わる）・別の場所の部品が描く / Then 同じ口なら同じ答え', () => {
    const state = { content: 'x' };
    const p: TakeawayPort = { put: vi.fn(), statusOf: () => 'stored', roomCode: 'room-1', putContentOf: () => state.content };
    const { container, rerender } = render(<TakeawayPutButton key="a" port={p} slot="log" markdown="x" />);
    expect(container.querySelector('[data-put-stored]')).not.toBeNull();
    rerender(<TakeawayPutButton key="b" port={p} slot="log" markdown="z" />);
    expect(container.querySelector('[data-put-stored]'), '作り直された部品が新しい中身を描く').toBeNull();
    state.content = 'z';
    rerender(<TakeawayPutButton key="c" port={p} slot="log" markdown="z" />);
    expect(container.querySelector('[data-put-stored]'), '入れ直して同じ中身になれば戻る').not.toBeNull();
  });

  // #766 の 5 回目のレビュー: 失敗の字も、一言と同じく「口が持つ入れた中身」で比べる。
  it('Given 口の入れた中身が失敗した / When 作り直された部品が入れていない新しい中身を描く / Then 失敗の字を出さず元の字に戻る。同じ中身なら失敗の字を出す', () => {
    const failed = (content: string): TakeawayPort => ({ put: vi.fn(), statusOf: () => 'too-soon', roomCode: 'r', putContentOf: () => content });
    render(<TakeawayPutButton key="old" port={failed('old')} slot="result" markdown="old" />);
    expect(screen.getByRole('button', { name: '少し待ってください' }), '入れた中身と同じなら失敗の字').toBeTruthy();
    cleanup();
    render(<TakeawayPutButton key="new" port={failed('old')} slot="result" markdown="new" />);
    expect(screen.getByRole('button', { name: '持ち帰りに入れる' }), '入れていない新しい中身には失敗の字を出さない').toBeTruthy();
    expect(document.querySelector('[aria-live]')?.textContent, '読み上げも空').toBe('');
  });

  it('Given ボタンの字・一言・リンク / When 描く / Then 語の切れ目に <wbr> を置き、語の途中で折れない（keep-all）。字そのもの（textContent・名前）は変わらない', () => {
    const stored: TakeawayPort = { put: vi.fn(), statusOf: () => 'stored', roomCode: 'room-1' };
    const { container } = render(<TakeawayPutButton port={stored} slot="log" markdown="x" />);
    const cells = Array.from(container.querySelectorAll<HTMLElement>('button span > span'));
    for (const c of cells) {
      expect(c.style.wordBreak, '字のセルは keep-all').toBe('keep-all');
      expect(c.style.overflowWrap, '長すぎる語だけ最後の手段で折る（最小の幅にも効く anywhere）').toBe('anywhere');
      expect(c.querySelectorAll('wbr').length, `${c.textContent ?? ''}: 切れ目がある`).toBeGreaterThanOrEqual(1);
    }
    const said = container.querySelector<HTMLElement>('[data-put-stored]')!;
    expect(said.style.wordBreak).toBe('keep-all');
    // 切れ目は語を 3 字以下にする（文字 200% の最も狭い置き場でも 1 行に入る・#766 の 4 回目）: 持ち／帰りに／入れ／ました
    expect(said.querySelectorAll('wbr')).toHaveLength(3);
    expect(Array.from(said.querySelector('span:last-child')!.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent)).toEqual(['持ち', '帰りに', '入れ', 'ました']);
    const link = screen.getByRole('link', { name: '持ち帰りを開く（新しいタブ）' });
    expect(link.style.wordBreak).toBe('keep-all');
    // 持ち／帰りを／開く／（新しい／タブ）。閉じ括弧は前の語に付く（行頭に来ない）
    expect(link.querySelectorAll('wbr')).toHaveLength(4);
    const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
    const texts: string[] = [];
    for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) texts.push(n.textContent ?? '');
    expect(texts).toEqual(['持ち', '帰りを', '開く', '（新しい', 'タブ）']);
    expect(link.textContent).toBe('持ち帰りを開く（新しいタブ）');
  });

  it('Given 語の切れ目の表 / When つなぐ / Then ボタンの字（TAKEAWAY_PUT_LABEL）と同じ字になる（切れ目の表が字とずれない）', () => {
    for (const status of Object.keys(TAKEAWAY_PUT_LABEL) as TakeawayPutStatus[]) {
      expect(TAKEAWAY_PUT_LABEL_PHRASES[status].join(''), status).toBe(TAKEAWAY_PUT_LABEL[status]);
    }
    // 押す前と入れた後は、文字 200% の最も狭い置き場（320px で字の列が 100px 前後・1 字 32px）に 1 語が 1 行で入る 3 字以下（#766 の 4 回目）
    for (const status of ['idle', 'stored'] as const) {
      for (const phrase of TAKEAWAY_PUT_LABEL_PHRASES[status]) expect(phrase.length, `${status}: ${phrase}`).toBeLessThanOrEqual(3);
    }
  });

  it('Given 口がルームのコードを持つ / When 入れる前・送信中・失敗 / Then リンクは描かない（場所も取らない）。添え書きは見えたまま', () => {
    for (const status of ['idle', 'sending', 'too-large', 'full', 'too-soon', 'failed'] as const) {
      const p: TakeawayPort = { put: vi.fn(), statusOf: () => status, roomCode: 'room-1' };
      const { container } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
      expect(container.querySelector('a')).toBeNull();
      expect(screen.queryByRole('link')).toBeNull();
      expect(screen.getByText(/^ルームの「持ち帰り」に入れます/).style.visibility).toBe('visible');
      cleanup();
    }
  });

  it('Given 口がルームのコードを持たない（試験の偽物） / When 描く / Then リンクを出さない', () => {
    render(<TakeawayPutButton port={port('stored').p} slot="log" markdown="x" />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('Given どの置き場でも / When 帯を描く / Then 帯は 1 行を丸ごと取る横並び（flex）で、字は左揃えを自分で言い切る（置き場の中央揃えを受けない）・縁は真鍮の破線（#766 の 1 回目のレビュー）', () => {
    const { container } = render(<TakeawayPutButton port={port('idle').p} slot="log" markdown="x" />);
    const band = container.firstElementChild as HTMLElement;
    expect(band.style.display).toBe('flex');
    expect(band.style.flex).toBe('1 1 100%');
    expect(band.style.textAlign).toBe('start');
    expect(band.style.border).toBe('1px dashed var(--gold-deep)');
    // 色を `currentColor` に任せない（白い破線・象牙の字で試作より強くなった）
    expect(band.getAttribute('style')).not.toContain('currentColor');
    // 添え書きの字は部品（.ui-note）の色に任せる。インラインで上書きしない
    expect(container.querySelector('p.ui-note')?.getAttribute('style') ?? '').not.toContain('color');
  });

  it('Given どの状態でも / When ボタンを描く / Then 束の絵（飾り）が字の前にあり、読み上げの名前は字だけ', () => {
    render(<TakeawayPutButton port={port('idle').p} slot="log" markdown="x" />);
    const button = screen.getByRole('button', { name: '持ち帰りに入れる' });
    const wrap = button.firstElementChild as HTMLElement;
    // 絵は飾りの箱の中。箱ごと読み上げから隠す
    expect(wrap.getAttribute('aria-hidden')).toBe('true');
    const svg = wrap.firstElementChild as SVGElement;
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.getAttribute('focusable')).toBe('false');
  });

  it('Given 置き場が細い（文字 200% の 320〜390px） / When 絵の箱を読む / Then 絵は字より先に縮んで消える（字の 1000 倍で縮む・最小は 0・はみ出しは切る）。字の列を奪わない', () => {
    render(<TakeawayPutButton port={port('idle').p} slot="log" markdown="x" />);
    const wrap = screen.getByRole('button', { name: '持ち帰りに入れる' }).firstElementChild as HTMLElement;
    expect(wrap.style.flex).toBe('0 1000 auto');
    expect(wrap.style.minInlineSize).toBe('0px');
    expect(wrap.style.overflow).toBe('hidden');
  });

  it('Given 帯 / When 地を読む / Then 卓より一段沈んだ敷き（--felt-sink）。象牙の札の上の置き場は --put-band-ground で敷かずにいられる', () => {
    const { container } = render(<TakeawayPutButton port={port('idle').p} slot="log" markdown="x" />);
    const band = container.firstElementChild as HTMLElement;
    expect(band.style.background).toBe('var(--put-band-ground, var(--felt-sink))');
  });
});
