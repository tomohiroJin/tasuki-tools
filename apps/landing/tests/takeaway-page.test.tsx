/**
 * 持ち帰りのページ（#741・TK-19〜TK-25。#766 で玄関の区画から別のページになった）。同期フックを通さず、画面が受け取った値をどう映し・何を呼ぶかを見る。
 * 同期フックとの配線は `tests/hub/hub-takeaway.test.tsx` が受け持つ。
 *
 * ダウンロードは偽物に差し替える（端末 I/O）。クリップボードはブラウザの口を差し替える。
 *
 * @requirements #741
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { TakeawayPage, type TakeawayPageProps } from '../src/screens/TakeawayPage.js';
import { downloadTextFile } from '../src/platform/download.js';

vi.mock('../src/platform/download.js', () => ({ downloadTextFile: vi.fn() }));

// 2026-12-07 10:02（UTC）。端末の時間帯は 0 に固定する（日付・時刻の期待を手で書く）
const AT = Date.UTC(2026, 11, 7, 10, 2);
const SECTIONS = [
  { tool: 'poker', slot: 'estimates', markdown: '## 見積もりの記録\n- A: 3', putAt: AT },
  { tool: 'timer', slot: 'session', markdown: 'セッションまとめ\n- 5 分', putAt: AT + 60_000 },
];

const clipboard = { writeText: vi.fn<(text: string) => Promise<void>>() };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AT + 3_600_000);
  vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(0);
  clipboard.writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
  vi.mocked(downloadTextFile).mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function show(overrides: Partial<TakeawayPageProps> = {}) {
  const onRemove = vi.fn<(tool: string, slot: string) => boolean>(() => true);
  const view = render(<TakeawayPage code="ab12" sections={SECTIONS} connection="online" onRemove={onRemove} {...overrides} />);
  return { onRemove, ...view };
}

const FULL = '# 2026-12-07 会のまとめ（Tasuki）\n\n## 見積もりの記録\n- A: 3\n\n## TDD Mob Pro Timer\n\nセッションまとめ\n- 5 分\n';
/** 「まだ持ち帰っていないもの」の件数の知らせ。役割 `status` ではなく `aria-live` で引く（玄関の画面の `status` を増やさない） */
const pendingNote = (): HTMLElement => document.querySelector<HTMLElement>('.tk-page [aria-live="polite"]')!;
const COPY_FAILED = 'コピーできませんでした。下の欄から選んでコピーしてください';
/** コピーの結果（成功・失敗）の読み上げの領域（常に在る。1 つ目は件数の知らせ、2 つ目がこれ）。 */
const copyLive = (): HTMLElement => document.querySelectorAll<HTMLElement>('.tk-page [aria-live="polite"]')[1]!;
const COPIED = 'コピーしました。';
/** ボタンのすぐ下の、目に見える「コピーしました」の行（常に在って場所を空けておく）。 */
const copiedLine = (): HTMLElement => document.querySelector<HTMLElement>('.tk-copied')!;
const area = () => document.querySelector('textarea') as HTMLTextAreaElement;
const copyButton = () => screen.getByRole('button', { name: 'まとめてコピー' }) as HTMLButtonElement;
const saveButton = () => screen.getByRole('button', { name: /^\.md で保存/ }) as HTMLButtonElement;

describe('持ち帰りのページ', () => {
  it('Given 箱を受け取っていない（null） / When 描く / Then 一覧・欄・ボタンを描かず、読み込み中の知らせだけを出す（TK-19）', () => {
    show({ sections: null });
    expect(screen.getByRole('heading', { level: 1, name: '持ち帰り' })).toBeInTheDocument();
    expect(screen.getByText('読み込んでいます…')).toBeInTheDocument();
    // 読み込み中も、読み上げへ流れる（役割 status）
    expect(screen.getByRole('status')).toHaveTextContent('読み込んでいます…');
    expect(screen.queryByRole('button', { name: 'まとめてコピー' })).toBeNull();
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('Given ページ / When 描く / Then 見出し（h1）・ルームのコード・共有と消えることを言い切る添え書き・選択画面へ戻るリンクがある（#766）', () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: '持ち帰り' })).toBeInTheDocument();
    expect(screen.getByText('ab12')).toBeInTheDocument();
    expect(document.querySelector('.tk-lead')!.textContent).toBe(
      'このルームの結果をまとめてコピー・保存します。道具の画面で「持ち帰りに入れる」を押した結果が、入れた順に並びます。ルームのみんなで共有しています。このルームが消えると、持ち帰りも消えます。',
    );
    const back = screen.getByRole('link', { name: '選択画面へ戻る' });
    expect(back.getAttribute('href')).toBe('/?room=ab12');
  });

  it('Given 戻るリンク / When ふつうに押す・修飾キーつきで押す / Then 前者は画面を替える口を呼びリンクの移動を止め、後者はブラウザに任せる（新しいタブ）', () => {
    const onBack = vi.fn();
    show({ onBack });
    const back = screen.getByRole('link', { name: '選択画面へ戻る' });
    const plain = fireEvent.click(back);
    expect(plain).toBe(false);
    expect(onBack).toHaveBeenCalledTimes(1);
    const modified = fireEvent.click(back, { ctrlKey: true });
    expect(modified).toBe(true);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('Given 入った直後 / When 描く / Then 見出しにフォーカスがある（画面を替えたときの起点）', () => {
    show();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('Given 2 節 / When 見出しを見る / Then 入っているものの件数と、各節に入れた時刻の言い方がある', () => {
    show();
    expect(screen.getByRole('heading', { level: 2, name: /入っているもの\s*2 件/ })).toBeInTheDocument();
    expect(screen.getByText('10:02').closest('span')!.textContent).toBe('10:02 に入れた');
  });

  it('Given 印を親が持つ（taken・onTake） / When まとめてコピーを押す / Then 持ち帰った節の印を親へ渡す（玄関との行き来で数えが消えない）', async () => {
    const onTake = vi.fn();
    show({ taken: new Set(), onTake });
    fireEvent.click(copyButton());
    await waitFor(() => expect(onTake).toHaveBeenCalled());
    expect([...onTake.mock.calls[0]![0]]).toHaveLength(2);
  });

  it('Given 題を親が持つ（title・onTitleChange） / When 入力する・親の値で描き直す / Then 親へ渡し、親の値が欄と全文に出る（選択画面へ戻っても消えない・#766 の 12 回目）', () => {
    const onTitleChange = vi.fn();
    show({ title: '朝会', onTitleChange });
    expect((screen.getByLabelText('題（なくてもよい）') as HTMLInputElement).value).toBe('朝会');
    expect(area().value.split('\n')[0]).toContain('朝会');
    fireEvent.change(screen.getByLabelText('題（なくてもよい）'), { target: { value: '夕会' } });
    expect(onTitleChange).toHaveBeenCalledWith('夕会');
  });

  it('Given 親が持つ印が全部 / When 描く / Then まだ持ち帰っていないものは 0 件', () => {
    const marks = new Set(SECTIONS.map((x) => `${x.tool}/${x.slot}@${x.putAt}`));
    show({ taken: marks });
    expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 0 件');
  });

  it('Given 2 節 / When ボタンを見る / Then 「まとめてコピー」は主のボタン（金・この画面でいちばん押してほしい）、保存は副（#766 の 1 回目のレビュー）', () => {
    show();
    expect(copyButton().className).toBe('ui-button');
    expect(saveButton().className).toBe('ui-button ui-button--secondary');
  });

  it('Given 空の箱 / When 描く / Then 空の文を出し、コピーと保存を押せない（TK-20）', () => {
    show({ sections: [] });

    expect(screen.getByRole('heading', { name: '持ち帰り' })).toBeInTheDocument();
    expect(screen.getByText(/まだ入っていません/)).toBeInTheDocument();
    expect(copyButton().disabled).toBe(true);
    expect(saveButton().disabled).toBe(true);
  });

  it('Given 2 節 / When 描く / Then 道具の名前・見出し・時刻と外すを並べ、全文を読むだけの欄に出す（TK-21）', () => {
    show();

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('Planning Poker')).toBeInTheDocument();
    expect(within(items[0]!).getByText('見積もりの記録')).toBeInTheDocument();
    expect(within(items[0]!).getByText('10:02')).toBeInTheDocument();
    expect(within(items[0]!).getByRole('button', { name: /外す/ })).toBeInTheDocument();
    // 見出しの無い節（timer）は、1 行目の字が見出しになる（道具の名前を 2 回並べない）
    expect(within(items[1]!).getAllByText('TDD Mob Pro Timer')).toHaveLength(1);
    expect(within(items[1]!).getByText('セッションまとめ')).toBeInTheDocument();
    expect(within(items[1]!).getByText('10:03')).toBeInTheDocument();
    expect(area().readOnly).toBe(true);
    expect(area().value).toBe(FULL);
  });

  it('Given 節の中に HTML・リンクの文字列 / When 描く / Then 欄の文字として出るだけで要素にならない', () => {
    const evil = { tool: 'poker', slot: 'x', markdown: '## <img src=x onerror=alert(1)>\n<script>1</script> [a](javascript:1)', putAt: AT };
    const { container } = show({ sections: [evil] });

    expect(container.querySelector('img, script, .tk-slips a, textarea a')).toBeNull();
    expect(area().value).toContain('<img src=x onerror=alert(1)>');
    // 一覧の見出しも文字（React の文字）
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  });

  it('Given 知らない道具の綴り / When 描く / Then 綴りをそのまま出す', () => {
    show({ sections: [{ tool: 'futuretool', slot: 'x', markdown: '本文', putAt: AT }] });
    expect(screen.getAllByText('futuretool').length).toBeGreaterThan(0);
  });

  it('Given まだ持ち帰っていない 2 件 / When 描く / Then 数を出す', () => {
    show();
    expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 2 件');
  });

  it('Given コピーに成功 / When まとめてコピーを押す / Then 全文を書き、持ち帰っていない数が 0 になる（TK-22）', async () => {
    show();

    fireEvent.click(copyButton());

    await waitFor(() => expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 0 件'));
    expect(clipboard.writeText).toHaveBeenCalledExactlyOnceWith(FULL);
  });

  it('Given コピーに失敗 / When まとめてコピーを押す / Then 失敗の文を出し、数は変わらない（TK-24）', async () => {
    clipboard.writeText.mockRejectedValue(new Error('denied'));
    document.execCommand = vi.fn(() => false);
    show();

    fireEvent.click(copyButton());

    await waitFor(() => expect(copyLive()).toHaveTextContent(COPY_FAILED));
    // 見える文もある（読み上げからは隠れている）
    const visible = screen.getAllByText(COPY_FAILED).filter((el) => el.getAttribute('aria-hidden') === 'true');
    expect(visible).toHaveLength(1);
    // 失敗の文が出た描画の後の処理（effect と、それが起こす描き直し）まで流し切ってから数を見る。
    // 流さずに見ると、「失敗でも持ち帰ったと数える」壊し方（変異 4284）が、数え直しの前に通ってしまう（CI で取り逃がした）
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 2 件');
  });

  it('Given コピーの失敗 / When 読み上げの経路を見る / Then 常に在る aria-live の領域へ流し、役割 status・alert は増やさない（U6）', async () => {
    clipboard.writeText.mockRejectedValue(new Error('denied'));
    document.execCommand = vi.fn(() => false);
    const { container } = show();
    const live = copyLive();
    expect(live).toHaveTextContent('');
    expect(live.classList.contains('ui-visually-hidden')).toBe(true);
    expect(live.getAttribute('role')).toBeNull();

    fireEvent.click(copyButton());
    await waitFor(() => expect(copyLive()).toHaveTextContent(COPY_FAILED));
    // 領域は押す前から在った同じ要素（後から挿入された要素は読まれない）
    expect(copyLive()).toBe(live);
    expect(container.querySelectorAll('[role="status"], [role="alert"]')).toHaveLength(0);
  });

  it('Given コピーの失敗が続く / When もう一度押す / Then 2 回目も読み上げの中身が付け直される', async () => {
    clipboard.writeText.mockRejectedValue(new Error('denied'));
    document.execCommand = vi.fn(() => false);
    show();

    fireEvent.click(copyButton());
    await waitFor(() => expect(copyLive()).toHaveTextContent(COPY_FAILED));
    const first = copyLive().firstElementChild;

    fireEvent.click(copyButton());
    // 結果を待つ間は領域が空になるので、「新しい中身が入った」まで待つ
    await waitFor(() => {
      const now = copyLive().firstElementChild;
      expect(now).not.toBeNull();
      expect(now).not.toBe(first);
    });
    expect(copyLive()).toHaveTextContent(COPY_FAILED);
  });

  it('Given コピーに成功 / When まとめてコピーを押す / Then ボタンのすぐ下に「コピーしました。」が出て、読み上げの領域へは 1 回だけ流し、見える字は読み上げから隠す', async () => {
    const { container } = show();
    const live = copyLive();
    expect(live).toHaveTextContent('');
    expect(copiedLine()).toHaveTextContent('');

    fireEvent.click(copyButton());
    await waitFor(() => expect(copiedLine()).toHaveTextContent(COPIED));

    expect(copyLive()).toBe(live);
    expect(live).toHaveTextContent(COPIED);
    expect(copiedLine()).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getAllByText(COPIED)).toHaveLength(2);
    expect(container.querySelector('.tk-actions')!.nextElementSibling).toBe(copiedLine());
    expect(container.querySelectorAll('[role="status"], [role="alert"]')).toHaveLength(0);
  });

  it('Given コピーに成功した後 / When もう一度押して成功する / Then 読み上げの中身が付け直される', async () => {
    show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(copyLive()).toHaveTextContent(COPIED));
    const first = copyLive().firstElementChild;

    fireEvent.click(copyButton());

    await waitFor(() => {
      const now = copyLive().firstElementChild;
      expect(now).not.toBeNull();
      expect(now).not.toBe(first);
    });
    expect(copyLive()).toHaveTextContent(COPIED);
  });

  it('Given コピーに成功した後 / When もう一度押して結果がまだ出ない / Then 前の「コピーしました」を残さない', async () => {
    show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(copiedLine()).toHaveTextContent(COPIED));
    clipboard.writeText.mockReturnValue(new Promise<void>(() => undefined));

    fireEvent.click(copyButton());

    expect(copiedLine()).toHaveTextContent('');
    expect(copyLive()).toHaveTextContent('');
  });

  it('Given 2 回続けて押した / When 後の回が先に終わり、前の回が後から終わる / Then 「コピーしました。」は残る', async () => {
    // Given
    const done: (() => void)[] = [];
    clipboard.writeText.mockImplementation(() => new Promise<void>((resolve) => done.push(resolve)));
    show();
    fireEvent.click(copyButton());
    fireEvent.click(copyButton());

    // When
    await act(async () => done[1]!());
    await waitFor(() => expect(copiedLine()).toHaveTextContent(COPIED));
    await act(async () => done[0]!());

    // Then
    expect(copiedLine()).toHaveTextContent(COPIED);
    expect(copyLive()).toHaveTextContent(COPIED);
  });

  it('Given コピーに失敗した後 / When もう一度押して結果がまだ出ない / Then 失敗の文はどこにも無い', async () => {
    // Given
    clipboard.writeText.mockRejectedValue(new Error('denied'));
    document.execCommand = vi.fn(() => false);
    show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(copyLive()).toHaveTextContent(COPY_FAILED));
    clipboard.writeText.mockReturnValue(new Promise<void>(() => undefined));

    // When
    fireEvent.click(copyButton());

    // Then
    expect(screen.queryByText(COPY_FAILED)).toBeNull();
  });

  it('Given コピーした直後に同じ中身の節が入れ直された / When もう一度コピーする / Then まだ持ち帰っていないものは 0 件', async () => {
    // Given
    const { rerender, onRemove } = show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 0 件'));
    const again = [SECTIONS[0]!, { ...SECTIONS[1]!, putAt: AT + 120_000 }];
    rerender(<TakeawayPage code="ab12" sections={again} connection="online" onRemove={onRemove} />);
    expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 1 件');

    // When
    fireEvent.click(copyButton());

    // Then
    await waitFor(() => expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 0 件'));
  });

  it('Given コピーに成功した後 / When 次のコピーが失敗する / Then 「コピーしました」は消え、失敗だけを知らせる', async () => {
    show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(copiedLine()).toHaveTextContent(COPIED));
    clipboard.writeText.mockRejectedValue(new Error('denied'));
    document.execCommand = vi.fn(() => false);

    fireEvent.click(copyButton());

    await waitFor(() => expect(copyLive()).toHaveTextContent(COPY_FAILED));
    expect(screen.queryByText(COPIED)).toBeNull();
  });

  it('Given コピーに成功した後 / When 節が増える / Then 「コピーしました」は消える（いまの全文はまだコピーしていない）', async () => {
    const { rerender, onRemove } = show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(copiedLine()).toHaveTextContent(COPIED));

    const added = { tool: 'vote', slot: 'x', markdown: '## 投票', putAt: AT + 120_000 };
    rerender(<TakeawayPage code="ab12" sections={[...SECTIONS, added]} connection="online" onRemove={onRemove} />);

    expect(screen.queryByText(COPIED)).toBeNull();
  });

  it('Given 保存を押す / When 押す / Then ダウンロードを名前と全文で 1 回呼び、数が 0 になる（TK-23）', () => {
    show();

    fireEvent.click(saveButton());

    expect(downloadTextFile).toHaveBeenCalledExactlyOnceWith('tasuki-takeaway-2026-12-07-1102.md', FULL, 'text/markdown;charset=utf-8');
    expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 0 件');
  });

  it('Given コピーした後に 1 節が入れ直された / When 描く / Then その 1 節だけ「まだ」に戻る', async () => {
    const { rerender, onRemove } = show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 0 件'));

    rerender(<TakeawayPage code="ab12" sections={[SECTIONS[0]!, { ...SECTIONS[1]!, putAt: AT + 120_000 }]} connection="online" onRemove={onRemove} />);

    expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 1 件');
  });

  it('Given 2 節 / When 外すの読み上げ名を見る / Then 節ごとに分かれ、見えている字「外す」を含む（U4）', () => {
    show();
    const names = screen.getAllByRole('listitem').map((li) => within(li).getByRole('button', { name: /外す/ }).getAttribute('aria-label'));
    expect(names).toEqual(['Planning Pokerの見積もりの記録を外す', 'TDD Mob Pro Timerのセッションまとめを外す']);
    expect(new Set(names).size).toBe(names.length);
    for (const li of screen.getAllByRole('listitem')) expect(within(li).getByRole('button', { name: /外す/ }).textContent).toBe('外す');
  });

  it('Given 外すを押す / When 押す / Then その節の道具と枠で外す口を呼ぶ（TK-25）', () => {
    const { onRemove } = show();

    fireEvent.click(within(screen.getAllByRole('listitem')[1]!).getByRole('button', { name: /外す/ }));

    expect(onRemove).toHaveBeenCalledExactlyOnceWith('timer', 'session');
  });

  it('Given 接続が閉じていて送れない / When 外すを押す / Then 失敗の文を出す（TK-25）', () => {
    show({ onRemove: () => false, connection: 'reconnecting' });

    fireEvent.click(within(screen.getAllByRole('listitem')[0]!).getByRole('button', { name: /外す/ }));

    expect(screen.getByText('接続し直しています。もう一度押してください。')).toBeInTheDocument();
  });

  it('Given 題を入れる / When 全文を見る / Then 1 行目に出る', () => {
    show();

    fireEvent.change(screen.getByLabelText('題（なくてもよい）'), { target: { value: 'リファインメント' } });

    expect(area().value.split('\n')[0]).toBe('# 2026-12-07 リファインメント（Tasuki）');
  });

  it('Given 題の欄 / When 見る / Then 60 字までに絞る', () => {
    show();
    expect((screen.getByLabelText('題（なくてもよい）') as HTMLInputElement).maxLength).toBe(60);
  });

  it('Given 全文に参加者の名前 / When 見る / Then 玄関は名前もコードも足さない', () => {
    show();
    expect(area().value).not.toMatch(/朝会|ab12/);
  });
});

describe('持ち帰りのページの一覧の CSS（U4）', () => {
  const css = readFileSync(path.resolve(import.meta.dirname, '../src/takeaway.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (selector: string): string => {
    const escaped = selector.replace(/[.+>*:]/g, '\\$&');
    const m = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(css);
    expect(m, `${selector} の規則がある`).not.toBeNull();
    return m![1]!;
  };

  it('Given 伝票の規則 / When 読む / Then 格子で、字の列は縮めてよく、「外す」の列は右端に固定する', () => {
    const slip = rule('.tk-slip');
    expect(slip).toMatch(/display:\s*grid/);
    expect(slip).toMatch(/grid-template-columns:\s*2\.25rem\s+minmax\(0,\s*1fr\)\s+auto/);
    expect(slip).not.toMatch(/flex-wrap/);
  });

  it('Given CSS 全体 / When 読む / Then 伝票を 4 列にしない（見出しの列が潰れる・#741 の 4 回目）。狭い幅では絵の列を省いて字の列に幅を渡す', () => {
    expect(css).not.toMatch(/'tool label time remove'/);
    expect(css).not.toMatch(/grid-template-columns:[^;]*auto\s+auto\s+auto\s+auto/);
    expect(css).toMatch(/@media \(width < 40rem\)\s*\{\s*\.tk-slip\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto/);
  });

  it('Given 伝票どうし / When 読む / Then 間を空けて並べる（影のある別々の紙片）', () => {
    expect(rule('.tk-slips')).toMatch(/gap:\s*var\(--space-2\)/);
  });

  it('Given 64rem 以上 / When 読む / Then 2 列（一覧・全文）で、全文は画面に留まる', () => {
    expect(css).toMatch(/@media \(width >= 64rem\)\s*\{\s*\.tk-grid\s*\{\s*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(css).toMatch(/\.tk-preview\s*\{\s*position:\s*sticky/);
  });
});

describe('持ち帰りのページの CSS', () => {
  it('Given 「コピーしました」の行の規則 / When 読む / Then 中身が無くても 1 行分の高さを空けておく（出ても下が跳ねない）', () => {
    const css = readFileSync(path.resolve(import.meta.dirname, '../src/takeaway.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = /\.tk-copied\s*\{([^}]*)\}/.exec(css);
    expect(rule, '行の規則がある').not.toBeNull();
    expect(rule![1]!).toMatch(/min-block-size:\s*calc\(1em \* var\(--line-normal\)\)/);
  });

  it('Given 全文の欄の規則 / When 読む / Then 字の大きさを書かない（部品 .ui-input の 16px の下限を割らない・iOS の拡大）', () => {
    const css = readFileSync(path.resolve(import.meta.dirname, '../src/takeaway.css'), 'utf8');
    const rule = /\.tk-area\s*\{([^}]*)\}/.exec(css);
    expect(rule, '全文の欄の規則がある').not.toBeNull();
    expect(rule![1]!.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/font-size/);
  });
});
