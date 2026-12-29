/**
 * ログの件数（#896）。サーバーは見せる件数（`LOG_VIEW_LIMIT`）に、同時に転がりうる分の余白を足して持ち、
 * 画面は止まった振りの新しい方から `LOG_VIEW_LIMIT` 件だけを出す。上限に届いた後に誰が振っても、件数は動かない。
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { INITIAL_DICE_STATE, LOG_LIMIT, LOG_VIEW_LIMIT, roll, toView } from '@tasuki/dice-core';
import type { DiceState, RollSpec, RollView } from '@tasuki/dice-core';
import { RollLog } from '../src/components/RollLog';
import { shownRollsOf } from '../src/dice-view';
import { logExportRowsOf } from '../src/result/export-rows';
import { rollView } from './support/dice-states';

const spec: RollSpec = { terms: [{ count: 2, sides: 6, color: 'ruby' }], modifier: 0 };
/** 2D6 が止まるより長い間隔（ms） */
const APART = 10_000;

function rollBy(state: DiceState, person: string, now: number): DiceState {
  return roll(state, { by: { id: person, name: person }, spec, secret: false, now, randomInt: () => 0 })._unsafeUnwrap();
}

/** サーバーの上限まで埋まった状態。どれも `now` より前に止まっている */
function fullState(): { state: DiceState; now: number } {
  let state = INITIAL_DICE_STATE;
  let now = 0;
  for (let i = 0; i < LOG_LIMIT + 3; i += 1) {
    now += APART;
    state = rollBy(state, 'filler', now);
  }
  return { state, now: now + APART };
}

const shownIds = (state: DiceState, now: number): string[] => shownRollsOf(toView(state, 'me', now).rolls, 0, false).map((r) => r.id);

describe('上限に届いた後の件数（ドメインと画面の導出）', () => {
  it('Given 上限まで埋まったログ / When 1 人が振る / Then 転がっている間も件数は変わらず、行が出た時に初めていちばん古い行が消える', () => {
    const { state, now } = fullState();
    const before = shownIds(state, now);
    expect(before).toHaveLength(LOG_VIEW_LIMIT);

    const next = rollBy(state, 'solo', now);
    expect(shownIds(next, now), '転がっている間は、出ている行がそのまま').toEqual(before);

    const settled = shownIds(next, now + APART);
    expect(settled).toHaveLength(LOG_VIEW_LIMIT);
    expect(settled.slice(1), '新しい行が先頭に出て、いちばん古い行だけが消える').toEqual(before.slice(0, -1));
  });

  it('Given 上限まで埋まったログ / When 余白と同じ 20 人が同時に振る / Then 転がっている間も止まった後も件数は変わらない', () => {
    const full = fullState();
    let { state } = full;
    const before = shownIds(state, full.now);
    for (let i = 0; i < 20; i += 1) {
      state = rollBy(state, `p${i}`, full.now);
      expect(shownIds(state, full.now), `${i + 1} 人が転がしている`).toEqual(before);
    }
    expect(shownIds(state, full.now + APART)).toHaveLength(LOG_VIEW_LIMIT);
  });
});

/** 古い順に `count` 件の止まった振り */
const settledRolls = (count: number): RollView[] => Array.from({ length: count }, (_, i) => rollView({ id: `r${i + 1}`, elapsedMs: 1000 }));

describe('出力の行はログの行と同じ件数', () => {
  it('Given 見せる件数を超える振り / When 出力の行を作る / Then 古い分は入らず、通し番号は出ている行の古い方から 1', () => {
    const rolls = settledRolls(LOG_VIEW_LIMIT + 5).map((r, i) => ({ ...r, expr: `e${i + 1}` }));
    const rows = logExportRowsOf(rolls, 0, false);
    expect(rows).toHaveLength(LOG_VIEW_LIMIT);
    expect(rows[0]).toMatchObject({ seq: 1, expr: 'e6' });
    expect(rows.at(-1)).toMatchObject({ seq: LOG_VIEW_LIMIT, expr: `e${LOG_VIEW_LIMIT + 5}` });
  });

  it('Given 動きを減らす設定で転がっている振り / When 出力の行を作る / Then 受け取った直後から入り、その分いちばん古い行が外れる', () => {
    const rolls = [...settledRolls(LOG_VIEW_LIMIT), rollView({ id: 'new', expr: 'new', elapsedMs: 0 })];
    const rows = logExportRowsOf(rolls, 0, true);
    expect(rows).toHaveLength(LOG_VIEW_LIMIT);
    expect(rows.at(-1)).toMatchObject({ expr: 'new' });
  });
});

describe('ログの件数の知らせ', () => {
  const renderLog = (count: number) =>
    render(<RollLog rolls={settledRolls(count)} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} />);
  const notice = (container: HTMLElement): Element | null => container.querySelector('.dice-log-limit');

  it('Given 179 件 / When 見る / Then 知らせの要素が無い', () => {
    const { container } = renderLog(179);
    expect(notice(container)).toBeNull();
  });

  it.each([180, 199])('Given %i 件 / When 見る / Then もうすぐ消えるので書き出しで残せる、と知らせる', (count) => {
    const { container } = renderLog(count);
    expect(notice(container)).toHaveTextContent('もうすぐ 200 件。コピーで残せます');
  });

  it.each([200, 205])('Given %i 件 / When 見る / Then 上限に届いていると知らせ、行は 200 件', (count) => {
    const { container } = renderLog(count);
    expect(notice(container)).toHaveTextContent('直近 200 件まで。コピーで残せます');
    expect(container.querySelectorAll('.dice-entry')).toHaveLength(LOG_VIEW_LIMIT);
  });

  it('Given 知らせがある / When 置き場を見る / Then 一覧のスクロール領域の中の先頭（行の上）', () => {
    const { container } = renderLog(200);
    expect(container.querySelector('.dice-log-scroll > .dice-log-limit:first-child + .dice-entries')).not.toBeNull();
    expect(screen.getByRole('region', { name: 'ログの一覧' })).toContainElement(notice(container) as HTMLElement);
  });
});

/**
 * 知らせは行の上に足されるので、読んでいる行は知らせの高さだけ下がる。領域の中に置けば、錨（`use-log-scroll.ts`）が送りで吸収する。
 * 領域の外に置くと、一覧の領域が縮んで行がずれ、低い画面では送る形まで変わった（実画面で 66.8px・2060px）
 */
describe('知らせが出る・文が変わる・消えるときの読んでいる位置', () => {
  const NOTICE_HEIGHT: Record<string, number> = { near: 40, full: 60 };
  const ROW = 100;

  // jsdom は配置を持たない。行の上端は「領域の中の知らせの高さ（文で変わる）＋ DOM の順 × 100px」とする
  const defineLayout = (): void => {
    Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
      configurable: true,
      get(this: HTMLElement) {
        if (this.dataset.roll === undefined) return 0;
        const found = this.closest('.dice-log-scroll')?.querySelector('.dice-log-limit');
        const height = found === null || found === undefined ? 0 : NOTICE_HEIGHT[found.textContent?.includes('まで') ? 'full' : 'near']!;
        return height + [...(this.parentElement?.children ?? [])].indexOf(this) * ROW;
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.roll === undefined ? 0 : ROW;
      },
    });
  };
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'offsetTop');
    Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight');
  });

  /** 行の画面の上の位置（領域の外の上に知らせがあれば、領域ごとその高さだけ下がる） */
  const screenTop = (container: HTMLElement, region: HTMLElement, row: HTMLElement): number => {
    const outside = container.querySelector('.dice-log > .dice-log-limit');
    const pushed = outside === null ? 0 : NOTICE_HEIGHT[outside.textContent?.includes('まで') ? 'full' : 'near']!;
    return pushed + row.offsetTop - region.scrollTop;
  };

  const log = (count: number) => (
    <RollLog rolls={settledRolls(count)} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} />
  );

  it.each([
    ['出る', 179, 180],
    ['文が変わる', 199, 200],
    ['消える', 180, 179],
  ])('Given 途中の行を読んでいる / When 知らせが%s（%i → %i 件） / Then 読んでいる行の画面の上の位置が動かない', (_label, from, to) => {
    defineLayout();
    const { container, rerender } = render(log(from));
    const region = screen.getByRole('region', { name: 'ログの一覧' });
    Object.defineProperty(region, 'scrollTop', { configurable: true, writable: true, value: 1050 });
    fireEvent.scroll(region);
    const row = [...container.querySelectorAll<HTMLElement>('[data-roll]')].find((el) => el.offsetTop + ROW > 1050)!;
    const id = row.dataset.roll!;
    const before = screenTop(container, region, row);

    rerender(log(to));

    const after = screenTop(container, region, container.querySelector<HTMLElement>(`[data-roll="${id}"]`)!);
    expect(after).toBe(before);
  });

  /** 知らせは行の上にあるので、知らせの分だけ送っても、まだいちばん上の行を見ていない所には来ていない */
  it.each([
    ['行が足されない描き直し', 190],
    ['新しい行が足される', 191],
  ])('Given 知らせの範囲まで送っただけ（先頭の行の上端より上） / When %s / Then 送った位置のまま（引き戻さず、先頭の行は上に隠れない）', (_label, to) => {
    defineLayout();
    const { container, rerender } = render(log(190));
    const region = screen.getByRole('region', { name: 'ログの一覧' });
    Object.defineProperty(region, 'scrollTop', { configurable: true, writable: true, value: 30 });
    fireEvent.scroll(region);

    rerender(log(to));

    expect(region.scrollTop).toBe(30);
    expect(container.querySelector<HTMLElement>('[data-roll]')!.offsetTop - region.scrollTop).toBeGreaterThanOrEqual(0);
  });
});
