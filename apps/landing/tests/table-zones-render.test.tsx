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
import { handPlacements } from '../src/hand-rows.js';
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

  it('Given 区画ごとの札 / When 描く / Then 札ごとに、区画の枚数で出した置き場所が付き、--hand-index は区画をまたいで 0 から通しで数える', () => {
    show();

    const lists = ['始める', '決める', '進める', '記録する'].map((name) => screen.getByRole('list', { name }));
    const sizes = lists.map((list) => list.querySelectorAll(':scope > li').length);
    expect(sizes).toEqual([2, 1, 3, 1]);
    let seen = 0;
    lists.forEach((list, z) => {
      const expected = handPlacements(sizes[z]!);
      [...list.querySelectorAll<HTMLElement>(':scope > li')].forEach((li, i) => {
        const where = `${String(z)} 区画の ${String(i)} 枚目`;
        expect(li.style.getPropertyValue('--hand-start-2'), where).toBe(expected[i]!.start2 === null ? '' : String(expected[i]!.start2));
        expect(li.style.getPropertyValue('--hand-start-3'), where).toBe(expected[i]!.start3 === null ? '' : String(expected[i]!.start3));
        expect(li.style.getPropertyValue('--hand-index'), where).toBe(String(seen));
        seen += 1;
      });
    });
    expect(seen).toBe(TOOLS.length);
    // 空振りの歯止め: 段の頭の印が付いた札がある（2 列の始まりが 2 の札・3 列の始まりが 3 の札）
    const heads = [...document.querySelectorAll<HTMLElement>('.hand > li')];
    expect(heads.some((li) => li.style.getPropertyValue('--hand-start-2') !== '')).toBe(true);
  });

  it('Given 決めるの区画 / When 描く / Then Dice の小道具は札の一覧の外・直後で、行き先は /dice/?room=<encodeURIComponent したコード>', () => {
    show(new Map(), '朝会 a&b=1');

    const hand = screen.getByRole('list', { name: '決める' });
    const prop = screen.getByRole('link', { name: /^Dice/ });
    expect(hand.nextElementSibling).toBe(prop);
    expect(hand).not.toContainElement(prop);
    expect(prop).toHaveAttribute('href', `/dice/?room=${encodeURIComponent('朝会 a&b=1')}`);
    expect(prop.closest('li.table-zone')).toBe(hand.closest('li.table-zone'));
  });

  it('Given 札の行き先 / When 描く / Then ルームのコードを encodeURIComponent で付ける', () => {
    show(new Map(), 'a b');

    expect(screen.getByRole('link', { name: /Planning Poker/ })).toHaveAttribute('href', `/poker/?room=${encodeURIComponent('a b')}`);
  });
});

describe('在席（#739）', () => {
  it('Given poker に 2 人 / When 描く / Then Planning Poker の札のリンクの中に「2 人がいます」があり、ほかの札には在席の行が無い', () => {
    show(new Map([['poker', 2]]));

    const poker = screen.getByRole('link', { name: /Planning Poker/ });
    expect(within(poker).getByText('2 人がいます')).toBeInTheDocument();
    expect(document.querySelectorAll('.tool-presence')).toHaveLength(1);
    // 読み上げの名前に入る
    expect(poker).toHaveAccessibleName(/2 人がいます/);
    expect(poker.querySelector('[aria-live]')).toBeNull();
  });

  it('Given dice に 1 人 / When 描く / Then 小道具の中に「1 人がいます」があり、札には無い', () => {
    show(new Map([['dice', 1]]));

    const prop = screen.getByRole('link', { name: /^Dice/ });
    expect(within(prop).getByText('1 人がいます')).toBeInTheDocument();
    expect(document.querySelectorAll('.tool-presence')).toHaveLength(0);
  });

  it('Given 誰も居ない / When 描く / Then 在席の行はどこにも無い', () => {
    show();

    expect(document.querySelectorAll('.tool-presence, .hub-prop-presence')).toHaveLength(0);
    expect(screen.queryByText(/人がいます/)).toBeNull();
  });
});

describe('主役の札の置き場は作らない（#739）', () => {
  it('Given 区画の並び / When 描く / Then 主役の道具の一覧は無い', () => {
    show();

    expect(screen.queryByRole('list', { name: '主役の道具' })).toBeNull();
    expect(document.querySelector('.table-feature')).toBeNull();
  });
});
