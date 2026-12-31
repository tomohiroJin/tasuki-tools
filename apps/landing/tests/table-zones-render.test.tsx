/**
 * 区画を描く部品（#739）。受け取った並びを区画・札・小道具・在席で描く。
 * 並べ方の判断は `table-layout.ts`、在席の数え方は `presence.ts` が持つ（ここは描くだけ）。
 *
 * @requirements #739
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { TableZones } from '../src/table/TableZones.js';
import { tableLayout } from '../src/table/table-layout.js';
import { OFF_HAND_TOOLS, TOOLS } from '../src/tools.js';

afterEach(cleanup);

function show(presence: ReadonlyMap<string, number> = new Map(), code = 'ABC-123', cards: readonly (typeof TOOLS)[number][] = TOOLS) {
  return render(<TableZones code={code} zones={tableLayout(cards, OFF_HAND_TOOLS).zones} presence={presence} />);
}

describe('区画（#739）', () => {
  it('Given いまの並び / When 描く / Then 名前「ツール」の一覧の中に区画が 4 つ、それぞれ h3 の見出しと、見出しで名付けた札の一覧を持つ', () => {
    show();

    const outer = screen.getByRole('list', { name: 'ツール' });
    const zones = within(outer).getAllByRole('heading', { level: 3 });
    expect(zones.map((h) => h.textContent)).toEqual(['始める', '決める', '進める', '記録する']);
    for (const name of ['始める', '決める', '進める', '記録する']) {
      // 区画の中の札の一覧は、見出しの名前で呼ぶ（外側の「ツール」とは別）
      expect(within(outer).getByRole('list', { name })).toBeInTheDocument();
    }
    expect(within(outer).getByRole('list', { name: '進める' }).querySelectorAll('li')).toHaveLength(3);
  });

  it('Given 区画ごとの札 / When 描く / Then --hand-index は区画をまたいで 0 から通しで数える（置き場所の印は付かない）', () => {
    show();

    const lists = ['始める', '決める', '進める', '記録する'].map((name) => screen.getByRole('list', { name }));
    const sizes = lists.map((list) => list.querySelectorAll(':scope > li').length);
    expect(sizes).toEqual([2, 3, 3, 2]); // 決めるは poker・vote（#573）・amida（#735）。記録するは track・memo（#956）
    let seen = 0;
    lists.forEach((list, z) => {
      [...list.querySelectorAll<HTMLElement>(':scope > li')].forEach((li, i) => {
        const where = `${String(z)} 区画の ${String(i)} 枚目`;
        expect(li.style.getPropertyValue('--hand-index'), where).toBe(String(seen));
        expect(li.getAttribute('style') ?? '', where).not.toContain('--hand-start');
        seen += 1;
      });
    });
    expect(seen).toBe(TOOLS.length);
  });

  it('Given 決めるの区画 / When 描く / Then Dice の小道具は札の一覧の外・直後で、行き先は /dice/?room=<encodeURIComponent したコード>', () => {
    show(new Map(), '朝会 a&b=1');

    const hand = screen.getByRole('list', { name: '決める' });
    const prop = screen.getByRole('link', { name: /^Dice/ });
    // 小道具は動かない包み（`.hub-prop-slot`・#766 の 13 回目）の中。包みが札の一覧の直後にある
    expect(hand.nextElementSibling).toBe(prop.parentElement);
    expect(prop.parentElement).toHaveClass('hub-prop-slot');
    expect(hand).not.toContainElement(prop);
    expect(prop).toHaveAttribute('href', `/dice/?room=${encodeURIComponent('朝会 a&b=1')}`);
    expect(prop.closest('li.table-zone')).toBe(hand.closest('li.table-zone'));
  });

  it('Given 札の行き先 / When 描く / Then ルームのコードを encodeURIComponent で付ける', () => {
    show(new Map(), 'a b');

    expect(screen.getByRole('link', { name: /Planning Poker/ })).toHaveAttribute('href', `/poker/?room=${encodeURIComponent('a b')}`);
  });
});

describe('在席（#739・#766 でチップになった）', () => {
  it('Given poker に 2 人 / When 描く / Then Planning Poker の札にチップ（数 2 と「人」・読み上げから隠す）があり、名前に「2 人がいます」を含み、ほかの札にはチップが無い', () => {
    show(new Map([['poker', 2]]));

    const poker = screen.getByRole('link', { name: /Planning Poker/ });
    const chip = poker.querySelector('.presence-chip')!;
    expect(chip.getAttribute('aria-hidden')).toBe('true');
    expect(chip.textContent).toBe('2人');
    expect(chip.querySelector('b')!.textContent).toBe('2');
    // 読み上げの名前に入る（見えない文として）
    expect(poker).toHaveAccessibleName(/2 人がいます/);
    expect(within(poker).getByText('2 人がいます').classList.contains('ui-visually-hidden')).toBe(true);
    expect(document.querySelectorAll('.presence-chip')).toHaveLength(1);
    expect(poker.querySelector('[aria-live]')).toBeNull();
  });

  it('Given dice に 1 人 / When 描く / Then 小道具の中にチップがあり、札にはチップが無い', () => {
    show(new Map([['dice', 1]]));

    const prop = screen.getByRole('link', { name: /^Dice/ });
    expect(prop.querySelector('.presence-chip')!.textContent).toBe('1人');
    expect(prop).toHaveAccessibleName(/1 人がいます/);
    expect(document.querySelectorAll('.tool-card .presence-chip')).toHaveLength(0);
  });

  it('Given 誰も居ない / When 描く / Then チップはどこにも無く、「N 人がいます」の文も無い（場所は CSS が空けておく）', () => {
    show();

    expect(document.querySelectorAll('.presence-chip')).toHaveLength(0);
    expect(screen.queryByText(/人がいます/)).toBeNull();
  });

  it('Given 全道具に人がいる / When 描く / Then 札の数（9）と小道具（1）の分のチップが出て、札のリンクの数は 3 状態で変わらない', () => {
    const none = show();
    const links = screen.getAllByRole('link').length;
    none.unmount();
    const all = new Map<string, number>([...TOOLS, ...OFF_HAND_TOOLS].map((t) => [t.id, 3]));
    show(all);
    expect(document.querySelectorAll('.presence-chip')).toHaveLength(TOOLS.length + OFF_HAND_TOOLS.length);
    expect(screen.getAllByRole('link')).toHaveLength(links);
  });
});

describe('区画の末尾の入口（#766）', () => {
  it('Given foot に記録する区画を渡す / When 描く / Then 「記録する」の区画の札の一覧の後ろに置かれ、ほかの区画には無い', () => {
    render(
      <TableZones
        code="abc"
        zones={tableLayout(TOOLS, OFF_HAND_TOOLS).zones}
        presence={new Map()}
        foot={{ zone: 'record', node: <a href="/x" data-testid="foot">入口</a> }}
      />,
    );
    const feet = screen.getAllByTestId('foot');
    expect(feet).toHaveLength(1);
    const zone = feet[0]!.closest('li.table-zone')!;
    expect(zone.getAttribute('data-zone')).toBe('record');
    expect(zone.lastElementChild).toBe(feet[0]);
    // 札の一覧の外（札の割り方・配る演出に巻き込まない）
    expect(feet[0]!.closest('.hand')).toBeNull();
  });
});

describe('主役の札の置き場は作らない（#739）', () => {
  it('Given 区画の並び / When 描く / Then 主役の道具の一覧は無い', () => {
    show();

    expect(screen.queryByRole('list', { name: '主役の道具' })).toBeNull();
    expect(document.querySelector('.table-feature')).toBeNull();
  });
});
