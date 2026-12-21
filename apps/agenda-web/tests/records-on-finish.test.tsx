/**
 * 進行が終わって終了の一覧が出たときの、端末への記録（#671）。同じ回は 1 件・文は「Markdown でコピー」と同じ。
 */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RunScreen } from '../src/components/RunScreen';
import { RECORDS_LINK, RECORDS_UNAVAILABLE } from '../src/copy';
import { RECORDS_KEY, loadRecords } from '../src/storage/records';
import { summaryMarkdown } from '../src/summary-markdown';
import { Driver } from './support/agenda-states';

const T1 = new Date(Date.UTC(2026, 10, 23, 5, 5, 0));
const T2 = new Date(Date.UTC(2026, 10, 23, 6, 40, 0));

const finished = new Driver([1, 2], '朝会').next(90_000).next(250_000).view(250_000);
const running = new Driver([1, 2], '朝会').view(30_000);
const noop = () => undefined;
const actions = { next: noop, undo: noop, back: noop, pause: noop, resume: noop, extend: noop, setSkipped: noop, reset: noop };

const screenAt = (view: typeof finished, wallNow: Date, historyHref?: string) => (
  <RunScreen
    view={view}
    wallNow={wallNow}
    now={() => wallNow.getTime()}
    reducedMotion
    striking={false}
    canOperate
    actions={actions}
    soundToggle={null}
    onSpeakSummary={noop}
    projecting={false}
    onProjectingChange={noop}
    consumeStartArrival={() => false}
    historyHref={historyHref}
  />
);

/** この端末が進行中を見てから、終了を見る（記録を残すのは、終了を見た端末のうち、終わった後に入っただけではない端末） */
function finishOn(wallNow: Date, historyHref?: string) {
  const view = render(screenAt(running, wallNow, historyHref));
  view.rerender(screenAt(finished, wallNow, historyHref));
  return view;
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * @requirements #671
 */
describe('終了の一覧が出たときの端末の記録', () => {
  it('Given 終わった後に入っただけの端末（最初の描画から終了）/ When 一覧が出る / Then 記録を残さず、「残せません」も出さない', () => {
    render(screenAt(finished, T1, '/agenda/?view=history'));
    expect(localStorage.getItem(RECORDS_KEY)).toBeNull();
    expect(screen.getByRole('heading', { name: '終了' })).toBeTruthy();
    expect(screen.queryByText(RECORDS_UNAVAILABLE)).toBeNull();
  });

  it('Given 記録を消した / When 終わった部屋へ入り直す（最初の描画から終了）/ Then 記録は戻らない', () => {
    const first = finishOn(T1);
    expect(loadRecords(localStorage)).toHaveLength(1);
    first.unmount();
    localStorage.removeItem(RECORDS_KEY);
    render(screenAt(finished, T2, '/agenda/?view=history'));
    expect(loadRecords(localStorage)).toEqual([]);
  });

  it('Given 進行中 / When 描く / Then 何も残さない', () => {
    render(screenAt(running, T1));
    expect(localStorage.getItem(RECORDS_KEY)).toBeNull();
  });

  it('Given 終了した / When 一覧が出る / Then 「Markdown でコピー」と同じ文を、会の名前・受け取った時刻つきで 1 件残す', () => {
    finishOn(T1);
    const at = { wallMs: T1.getTime(), tzOffsetMin: -T1.getTimezoneOffset() };
    expect(loadRecords(localStorage)).toEqual([
      { id: expect.any(String), savedAtMs: T1.getTime(), title: '朝会', markdown: summaryMarkdown(finished, at) },
    ]);
  });

  it('Given 終了の一覧 / When 再描画・開き直し（同じ結果・日時の行だけが違う）/ Then 増えない', () => {
    const { rerender, unmount } = finishOn(T1);
    rerender(screenAt(finished, T2));
    expect(loadRecords(localStorage)).toHaveLength(1);
    unmount();
    finishOn(T2);
    expect(loadRecords(localStorage)).toHaveLength(1);
    expect(loadRecords(localStorage)[0]?.savedAtMs).toBe(T1.getTime());
  });

  it('Given 別の回が終わった / When 一覧が出る / Then 2 件になる', () => {
    finishOn(T1);
    const other = render(screenAt(new Driver([1, 2], '夕会').view(30_000), T2));
    other.rerender(screenAt(new Driver([1, 2], '夕会').next(60_000).next(120_000).view(120_000), T2));
    expect(loadRecords(localStorage).map((r) => r.title).sort()).toEqual(['夕会', '朝会']);
  });

  it('Given 読めない保存 / When 一覧が出る / Then 上書きせず、画面は一覧を出す', () => {
    localStorage.setItem(RECORDS_KEY, '{oops');
    finishOn(T1);
    expect(localStorage.getItem(RECORDS_KEY)).toBe('{oops');
    expect(screen.getByRole('heading', { name: '終了' })).toBeTruthy();
  });

  it('Given 記録の画面への道を渡した / When 終了の一覧を見る / Then 「この端末の記録を見る」の道がある（進行中には無い）', () => {
    const { unmount } = render(screenAt(running, T1, '/agenda/?view=history&room=R1'));
    expect(screen.queryByRole('link', { name: RECORDS_LINK })).toBeNull();
    unmount();
    finishOn(T1, '/agenda/?view=history&room=R1');
    const link = screen.getByRole('link', { name: RECORDS_LINK });
    expect(link.getAttribute('href')).toBe('/agenda/?view=history&room=R1');
    // 同じタブで移るとルームの接続が切れて席を外れる。新しいタブで開く
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('Given 記録のキーだけ書けない（QuotaExceededError）/ When 終了の一覧を見る / Then 記録は残らず「残せません」が出る', () => {
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === RECORDS_KEY) throw new DOMException('quota', 'QuotaExceededError');
      return real.call(this, key, value);
    });
    finishOn(T1, '/agenda/?view=history');
    expect(localStorage.getItem(RECORDS_KEY)).toBeNull();
    expect(screen.getByText(RECORDS_UNAVAILABLE)).toBeTruthy();
  });

  it('Given 保存が使えない（書けない・読めない）/ When 終了の一覧を見る / Then 「記録を見る」の道の近くに「この端末には記録を残せません」が出る。使えるときは出ない', () => {
    const { unmount } = finishOn(T1, '/agenda/?view=history');
    expect(screen.queryByText(RECORDS_UNAVAILABLE)).toBeNull();
    unmount();
    localStorage.clear();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const writeFailed = finishOn(T1, '/agenda/?view=history');
    expect(screen.getByText(RECORDS_UNAVAILABLE)).toBeTruthy();
    writeFailed.unmount();
    vi.restoreAllMocks();
    localStorage.setItem(RECORDS_KEY, '{oops');
    finishOn(T1, '/agenda/?view=history');
    expect(screen.getByText(RECORDS_UNAVAILABLE)).toBeTruthy();
  });
});

/**
 * 終了を取り消したとき・もう一度終了したとき（#771）。取り消した終了の記録は外し、もう一度終了したら残し直す（同じ会の記録を重複して増やさない）。
 *
 * @requirements #771
 */
describe('終了を取り消してもう一度終了したときの端末の記録', () => {
  const d = new Driver([1, 2], '朝会').next(90_000).next(250_000);
  const firstFinish = d.view(250_000);
  const backToRunning = new Driver([1, 2], '朝会').next(90_000).next(250_000).undo(255_000, null).view(255_000);
  const secondFinish = new Driver([1, 2], '朝会').next(90_000).next(250_000).undo(255_000, null).next(400_000).view(400_000);

  it('Given 終了して記録が残った / When 取り消して最後のステップへ戻り、もう一度終了する / Then 前の記録を置き換え、1 件のまま（中身は 2 回目）', () => {
    const view = render(screenAt(running, T1));
    view.rerender(screenAt(firstFinish, T1));
    expect(loadRecords(localStorage)).toHaveLength(1);
    view.rerender(screenAt(backToRunning, T1));
    view.rerender(screenAt(secondFinish, T2));
    const records = loadRecords(localStorage);
    expect(records).toHaveLength(1);
    expect(records[0]?.savedAtMs).toBe(T2.getTime());
    expect(records[0]?.markdown).toBe(summaryMarkdown(secondFinish, { wallMs: T2.getTime(), tzOffsetMin: -T2.getTimezoneOffset() }));
  });

  it('Given 終了して記録が残った / When 済んだステップへ戻り、もう一度終了する / Then 戻った会の記録は外れ、2 回目の終了で 1 件だけ残る', () => {
    const view = render(screenAt(running, T1));
    view.rerender(screenAt(firstFinish, T1));
    expect(loadRecords(localStorage)).toHaveLength(1);
    const wentBackTo = new Driver([1, 2], '朝会').next(90_000).next(250_000).back(255_000, 's-1');
    view.rerender(screenAt(wentBackTo.view(255_000), T1));
    expect(loadRecords(localStorage)).toEqual([]);
    const again = wentBackTo.next(300_000).next(400_000).view(400_000);
    view.rerender(screenAt(again, T2));
    const records = loadRecords(localStorage);
    expect(records).toHaveLength(1);
    expect(records[0]?.markdown).toBe(summaryMarkdown(again, { wallMs: T2.getTime(), tzOffsetMin: -T2.getTimezoneOffset() }));
  });

  it('Given 終了して記録が残った / When 終了を取り消す（もう一度終了する前）/ Then 終わっていない会の記録は残らない', () => {
    const view = render(screenAt(running, T1));
    view.rerender(screenAt(firstFinish, T1));
    expect(loadRecords(localStorage)).toHaveLength(1);
    view.rerender(screenAt(backToRunning, T1));
    expect(loadRecords(localStorage)).toEqual([]);
  });

  it('Given 取り消す前に別の日の記録がある / When 別の会の終了を取り消す / Then 別の記録は消えない', () => {
    finishOn(T1);
    const other = render(screenAt(new Driver([1, 2], '夕会').view(30_000), T2));
    other.rerender(screenAt(new Driver([1, 2], '夕会').next(60_000).next(120_000).view(120_000), T2));
    other.rerender(screenAt(new Driver([1, 2], '夕会').next(60_000).next(120_000).undo(125_000, null).view(125_000), T2));
    expect(loadRecords(localStorage).map((r) => r.title)).toEqual(['朝会']);
  });

  it('Given 終了した記録がある / When 取り消さずに最初からやり直す（この画面が無くなる）/ Then 終わった会の記録は残る', () => {
    const view = render(screenAt(running, T1));
    view.rerender(screenAt(firstFinish, T1));
    view.unmount();
    expect(loadRecords(localStorage)).toHaveLength(1);
  });

  it('Given 取り消す前に別の会の記録がある / When 取り消してもう一度終了する / Then 別の会の記録は残る', () => {
    finishOn(T1);
    const other = render(screenAt(new Driver([1, 2], '夕会').view(30_000), T2));
    other.rerender(screenAt(new Driver([1, 2], '夕会').next(60_000).next(120_000).view(120_000), T2));
    other.rerender(screenAt(new Driver([1, 2], '夕会').next(60_000).next(120_000).undo(125_000, null).view(125_000), new Date(T2.getTime() + 60_000)));
    other.rerender(screenAt(new Driver([1, 2], '夕会').next(60_000).next(120_000).undo(125_000, null).next(200_000).view(200_000), new Date(T2.getTime() + 60_000)));
    expect(loadRecords(localStorage).map((r) => r.title).sort()).toEqual(['夕会', '朝会']);
  });
});
