/**
 * ログの件数（#896）。サーバーは見せる件数（`LOG_VIEW_LIMIT`）に、同時に転がりうる分の余白を足して持ち、
 * 画面は止まった振りの新しい方から `LOG_VIEW_LIMIT` 件だけを出す。上限に届いた後に誰が振っても、件数は動かない。
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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
    render(<RollLog rolls={settledRolls(count)} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate onReveal={() => undefined} />);
  const notice = (container: HTMLElement): Element | null => container.querySelector('.dice-log-limit');

  it('Given 179 件 / When 見る / Then 知らせの要素が無い', () => {
    const { container } = renderLog(179);
    expect(notice(container)).toBeNull();
  });

  it.each([180, 199])('Given %i 件 / When 見る / Then もうすぐ消えるので書き出しで残せる、と知らせる', (count) => {
    const { container } = renderLog(count);
    expect(notice(container)).toHaveTextContent('直近 200 件を超えると前の振りから消えます。コピー・CSV で残せます');
  });

  it.each([200, 205])('Given %i 件 / When 見る / Then 上限に届いていると知らせ、行は 200 件', (count) => {
    const { container } = renderLog(count);
    expect(notice(container)).toHaveTextContent('直近 200 件まで。前の振りから消えます。コピー・CSV で残せます');
    expect(container.querySelectorAll('.dice-entry')).toHaveLength(LOG_VIEW_LIMIT);
  });

  it('Given 知らせがある / When 置き場を見る / Then 見出しの行の下で、一覧のスクロール領域の外', () => {
    const { container } = renderLog(200);
    expect(container.querySelector('.dice-log > .dice-log-head + .dice-log-limit + .dice-log-scroll')).not.toBeNull();
    expect(screen.getByRole('region', { name: 'ログの一覧' }).querySelector('.dice-log-limit')).toBeNull();
  });
});
