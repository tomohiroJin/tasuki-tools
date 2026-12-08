/**
 * 端末に残った記録への入口（#95 S5c・#671）。
 *
 * **入口だけを置き、描画は各道具側に残す。** ここで見るのは道の組み立てと開閉だけで、
 * 記録そのものの読み書き・件数は玄関が持たない（`docs/adr/0017`）。
 * 押すと「記録を持つ道具」ごとの道が `TOOLS` の順に並ぶ（#671）。
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { HistoryLink } from '../src/screens/HistoryLink.js';
import { outsideBase } from '@tasuki/test-css/font-base';
import { TOOLS, recordsHref } from '../src/tools.js';

/** 道具 ID で札を引く。**選ぶ鍵に `href` を使わない**（突き合わせが恒真になる）。 */
function toolOf(id: string) {
  const tool = TOOLS.find((t) => t.id === id);
  if (tool === undefined) throw new Error(`札が無い: ${id}`);
  return tool;
}

/** 記録の道の読み上げ名。札の名前と重ならない（行き先が違うのに同じ名前だと、読み上げで見分けられない・WCAG 2.4.4）。 */
function pathName(id: string): string {
  return `${toolOf(id).name} の記録`;
}

function openMenu(): void {
  fireEvent.click(screen.getByRole('button', { name: '記録を見る' }));
}

describe('HistoryLink（端末の記録への入口）', () => {
  it('Given 玄関 / When 描く / Then 最初は閉じていて、道は 1 本も見えない', () => {
    render(<HistoryLink roomCode={null} />);

    const button = screen.getByRole('button', { name: '記録を見る' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryAllByRole('link')).toEqual([]);
  });

  it('Given 閉じている / When 押す / Then 開き、もう一度押すと閉じる', () => {
    render(<HistoryLink roomCode={null} />);
    openMenu();

    expect(screen.getByRole('button', { name: '記録を見る' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('link').length).toBeGreaterThan(0);

    openMenu();
    expect(screen.getByRole('button', { name: '記録を見る' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryAllByRole('link')).toEqual([]);
  });

  it('Given 開いた / When 道の名前を読む / Then どの道の名前も、札の名前そのものとは重ならない', () => {
    render(<HistoryLink roomCode={null} />);
    openMenu();

    const names = screen.getAllByRole('link').map((a) => a.textContent);
    for (const tool of TOOLS) expect(names).not.toContain(tool.name);
  });

  it('Given 開いた / When 道を読む / Then 記録を持つ道具だけが TOOLS の順で並ぶ（poker・topic は無い）', () => {
    render(<HistoryLink roomCode={null} />);
    openMenu();

    const names = within(screen.getByRole('list')).getAllByRole('link').map((a) => a.textContent);
    expect(names).toEqual(
      ['timer', 'roulette', 'agenda', 'checkin', 'track'].map((id) => pathName(id)),
    );
  });

  it('Given 「記録を見る」 / When 道を並べる / Then ダイスは無い（札に載せない道具は記録の道にも出ない・#725）', () => {
    render(<HistoryLink roomCode="朝会-ab12" />);
    openMenu();

    const links = within(screen.getByRole('list')).getAllByRole('link');
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link.textContent).not.toMatch(/dice/i);
      expect(link.getAttribute('href')).not.toMatch(/dice/i);
    }
  });

  it('Given 「記録を見る」 / When 道を並べる / Then 投票の道は無い（札に並ぶが、記録を持たない・#573）', () => {
    render(<HistoryLink roomCode="朝会-ab12" />);
    openMenu();

    const links = within(screen.getByRole('list')).getAllByRole('link');
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link.getAttribute('href')).not.toMatch(/^\/vote\//);
  });

  it('Given ルームに入っていない / When 開く / Then room の付かない道を指す（timer は history・track は saved）', () => {
    render(<HistoryLink roomCode={null} />);
    openMenu();

    expect(screen.getByRole('link', { name: pathName('timer') })).toHaveAttribute(
      'href',
      `${toolOf('timer').href}?view=history`,
    );
    expect(screen.getByRole('link', { name: pathName('agenda') })).toHaveAttribute(
      'href',
      `${toolOf('agenda').href}?view=history`,
    );
    expect(screen.getByRole('link', { name: pathName('track') })).toHaveAttribute(
      'href',
      `${toolOf('track').href}?view=saved`,
    );
  });

  it('Given ルームに入っている / When 開く / Then 全部の道に room を持たせる（戻ってこられるように）', () => {
    render(<HistoryLink roomCode="朝会モブ-a1b2" />);
    openMenu();

    const room = '%E6%9C%9D%E4%BC%9A%E3%83%A2%E3%83%96-a1b2';
    expect(screen.getByRole('link', { name: pathName('timer') })).toHaveAttribute(
      'href',
      `${toolOf('timer').href}?view=history&room=${room}`,
    );
    expect(screen.getByRole('link', { name: pathName('track') })).toHaveAttribute(
      'href',
      `${toolOf('track').href}?view=saved&room=${room}`,
    );
  });
});

describe('HistoryLink の閉じ方', () => {
  it('Given 開いて道へ進んだ / When Esc を押す / Then 閉じて、フォーカスは「記録を見る」に戻る', () => {
    render(<HistoryLink roomCode={null} />);
    openMenu();
    const first = screen.getAllByRole('link')[0]!;
    first.focus();

    fireEvent.keyDown(first, { key: 'Escape' });

    expect(screen.queryAllByRole('link')).toEqual([]);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '記録を見る' }));
  });

  it('Given 開いている / When もう一度ボタンを押す / Then 閉じて、フォーカスはボタンに残る', () => {
    render(<HistoryLink roomCode={null} />);
    const button = screen.getByRole('button', { name: '記録を見る' });
    button.focus();
    fireEvent.click(button);
    fireEvent.click(button);

    expect(document.activeElement).toBe(button);
  });
});

describe('HistoryLink が背景の枠の下に足す余白（#763）', () => {
  it('Given 浮かせた一覧が背景の枠の下端を越える / When 開く・閉じる / Then 越えるぶんと余白を --hub-records-reach に入れ、閉じると外す', () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const bottom = this.classList.contains('site-shell') ? 600 : this.classList.contains('hub-records-list') ? 700 : 0;
      return { bottom, top: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) };
    });
    try {
      const { container } = render(
        <div className="site-shell">
          <HistoryLink roomCode={null} />
        </div>,
      );
      const shell = container.querySelector<HTMLElement>('.site-shell')!;
      expect(shell.style.getPropertyValue('--hub-records-reach')).toBe('');

      openMenu();
      // 一覧の下端 700 + 余白 16 - 枠の下端 600 = 116
      expect(shell.style.getPropertyValue('--hub-records-reach')).toBe('116px');

      openMenu();
      expect(shell.style.getPropertyValue('--hub-records-reach')).toBe('');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('「記録を見る」の文言', () => {
  it('Given 入口の文言 / When 書体の常用の層に当てる / Then 外れる字は無い', () => {
    expect(outsideBase(['記録を見る', 'の記録'])).toEqual([]);
  });
});

describe('recordsHref（道の組み立て）', () => {
  it('Given 記録を持たない道具 / When 引く / Then null（poker・topic）', () => {
    expect(recordsHref(toolOf('poker'), null)).toBeNull();
    expect(recordsHref(toolOf('topic'), null)).toBeNull();
  });

  it('Given 記録を持つ道具 / When 引く / Then 道具の公開パス + ?view=…', () => {
    expect(recordsHref(toolOf('roulette'), null)).toBe(`${toolOf('roulette').href}?view=history`);
    expect(recordsHref(toolOf('checkin'), 'a b')).toBe(`${toolOf('checkin').href}?view=history&room=a%20b`);
  });
});
