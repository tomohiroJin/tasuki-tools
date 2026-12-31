/**
 * 組に分ける（#940）の画面。偽の WebSocket と偽の時計で、受け取ったフレームから
 * 決め方の面・組の札・一言・ボタン・コピー・端末の記録がどう動くかを見る。サーバーは立てない。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import {
  GROUP_COUNT_LABEL,
  GROUP_SIZE_LABEL,
  GROUPS_AGAIN_BUTTON,
  GROUPS_BUTTON,
  GROUPS_IDLE,
  GROUPS_LIST_LABEL,
  GROUPS_REPEATED,
  GROUPS_TOO_MANY_TEXT,
  MODE_GROUPS,
  RESULT_COPY_BUTTON,
  groupCountOption,
  groupSizeOption,
  groupsDoneText,
  groupsSpunByText,
  groupsTooFewText,
} from '../src/copy';
import { resultMarkdown } from '../src/result-markdown';
import { recentContentOf, startedGroupSeq } from '../src/recent-view';
import { minPeopleFor } from '../src/groups-view';
import { modeOf, stageViewOf } from '../src/roulette-view';
import { RECENT_KEY, loadRecent } from '../src/storage/recent';
import { RECORDS_KEY } from '../src/storage/records';
import { IDLE_ROULETTE, RESUME, ScriptedWebSocket, latestSocket } from './support/scripted-web-socket';
import { stageCaption } from './support/stage-caption';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/roulette/?room=R1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const NAMES = ['あや', 'ゆう', 'れん', 'みお'];
const rosterOf = (names: readonly string[]) => ({
  type: 'roster',
  room: {
    code: 'R1',
    participants: names.map((n, i) => ({ participantId: `p${i + 1}`, displayName: n, presence: 'online', tools: ['roulette'] })),
  },
});
const E = (i: number) => ({ id: `p${i + 1}`, name: NAMES[i]! });

const groupsState = (over: { by?: 'size' | 'count'; value?: number; result?: unknown } = {}) => ({
  ...IDLE_ROULETTE,
  pickCount: 1,
  mode: 'once',
  order: null,
  grouping: { by: over.by ?? 'size', value: over.value ?? 2, result: over.result ?? null },
});

const result = (seq: number, elapsedMs: number, repeated = 0) => ({
  seq,
  groups: [
    [E(0), E(2)],
    [E(1), E(3)],
  ],
  repeated,
  spunBy: 'ゆう',
  durationMs: 1200,
  elapsedMs,
});

function enterRoom(state: unknown, names: readonly string[] = NAMES): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver(rosterOf(names));
    latestSocket().deliver({ type: 'roulette', state });
  });
}
const deliver = (state: unknown): void => {
  act(() => latestSocket().deliver({ type: 'roulette', state }));
};
const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const drawButton = (name = GROUPS_BUTTON): HTMLButtonElement => screen.getByRole('button', { name });
const sent = (): unknown[] => latestSocket().sent.map((s) => JSON.parse(s));
const cards = (): string[] =>
  within(screen.getByRole('list', { name: GROUPS_LIST_LABEL }))
    .getAllByRole('heading', { level: 3 })
    .map((h) => h.parentElement!.textContent ?? '');

describe('組に分ける: 決め方の面', () => {
  it('組に分けるを選ぶと決め方のコマンドを送り、分け方の 2 つの並びを出す', () => {
    enterRoom({ ...IDLE_ROULETTE, pickCount: 1, mode: 'once', order: null });
    fireEvent.click(screen.getByRole('button', { name: MODE_GROUPS }));
    expect(sent()).toContainEqual({ command: 'roulette.mode.set', mode: 'groups' });

    deliver(groupsState());
    expect(screen.getByRole('button', { name: MODE_GROUPS })).toHaveAttribute('aria-pressed', 'true');
    const size = screen.getByRole('group', { name: GROUP_SIZE_LABEL });
    expect(within(size).getByRole('button', { name: groupSizeOption(2) })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(size).getByRole('button', { name: groupSizeOption(3) }));
    expect(sent()).toContainEqual({ command: 'roulette.group.set', by: 'size', value: 3 });
  });

  it('各組 2 人以上にできないグループの数は選べない', () => {
    enterRoom(groupsState());
    const count = screen.getByRole('group', { name: GROUP_COUNT_LABEL });
    expect(within(count).getByRole('button', { name: groupCountOption(2) })).toBeEnabled();
    expect(within(count).getByRole('button', { name: groupCountOption(3) })).toBeDisabled();
    fireEvent.click(within(count).getByRole('button', { name: groupCountOption(2) }));
    expect(sent()).toContainEqual({ command: 'roulette.group.set', by: 'count', value: 2 });
  });
});

describe('組に分ける: 舞台', () => {
  it('引く前は盤も札の列も出さず、押すと roulette.spin を送る', () => {
    enterRoom(groupsState());
    expect(screen.queryByRole('list', { name: GROUPS_LIST_LABEL })).toBeNull();
    expect(document.querySelector('.wheel')).toBeNull();
    expect(stageCaption()).toHaveTextContent(GROUPS_IDLE);
    fireEvent.click(drawButton());
    expect(sent()).toContainEqual({ command: 'roulette.spin' });
  });

  it('届いた組を札で出し、一言は読み上げに全員の組を持つ', () => {
    enterRoom(groupsState());
    deliver(groupsState({ result: result(1, 0) }));
    expect(cards()).toEqual(['1 組あやれん', '2 組ゆうみお']);
    expect(stageCaption()).toHaveTextContent(groupsDoneText(2));
    expect(stageCaption()).toHaveTextContent('1 組は あや さん、れん さん');
    expect(stageCaption()).toHaveTextContent('2 組は ゆう さん、みお さん');
    expect(stageCaption()).toHaveTextContent(groupsSpunByText('ゆう'));
    expect(stageCaption()).not.toHaveTextContent(GROUPS_REPEATED);
  });

  it('前回も同じ組だった人がいれば一言で知らせる', () => {
    enterRoom(groupsState({ result: result(2, 1200, 1) }));
    expect(stageCaption()).toHaveTextContent(GROUPS_REPEATED);
  });

  it('届いた直後の 1.2 秒は次を押せず、過ぎると押せる', () => {
    enterRoom(groupsState());
    deliver(groupsState({ result: result(1, 0) }));
    expect(drawButton(GROUPS_AGAIN_BUTTON)).toBeDisabled();
    advance(1300);
    expect(drawButton(GROUPS_AGAIN_BUTTON)).toBeEnabled();
  });

  it('同じ結果のフレームがもう一度届いても、押せない時間は延びない', () => {
    enterRoom(groupsState());
    deliver(groupsState({ result: result(1, 0) }));
    advance(800);
    // 経過の基準は最初に受けたときのまま（回転と同じ）。届いたフレームの経過が進んでいなくても延ばさない
    deliver(groupsState({ result: result(1, 0) }));
    advance(500);
    expect(drawButton(GROUPS_AGAIN_BUTTON)).toBeEnabled();
  });

  it('次の結果が届いたら、改めて押せない間ができる', () => {
    enterRoom(groupsState({ result: result(1, 1200) }));
    deliver(groupsState({ result: result(2, 0) }));
    expect(drawButton(GROUPS_AGAIN_BUTTON)).toBeDisabled();
  });

  it('入ったときにもう終わっている結果は、すぐに次を押せる', () => {
    enterRoom(groupsState({ result: result(3, 1200) }));
    expect(drawButton(GROUPS_AGAIN_BUTTON)).toBeEnabled();
  });

  it('2 組に分けられない人数では押せず、何人から分けられるかを言う', () => {
    enterRoom(groupsState({ by: 'size', value: 3 }), NAMES.slice(0, 3));
    expect(drawButton()).toBeDisabled();
    expect(stageCaption()).toHaveTextContent(groupsTooFewText(4));
  });

  it('4 人を 3 人組にする指定でも分けられる', () => {
    enterRoom(groupsState({ by: 'size', value: 3 }));
    expect(drawButton()).toBeEnabled();
  });

  it('結果は引いた時点の名前で出る（抜けた人がいても崩れない）', () => {
    enterRoom(groupsState({ result: result(1, 1200) }), NAMES.slice(0, 2));
    expect(cards()).toEqual(['1 組あやれん', '2 組ゆうみお']);
  });
});

describe('組に分ける: 持ち帰り', () => {
  it('結果をコピーすると、組が並んだ Markdown になる', async () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    enterRoom(groupsState({ result: result(1, 1200) }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: RESULT_COPY_BUTTON }));
    });
    const text = writeText.mock.calls[0]![0];
    expect(text).toContain('- 決め方：組に分ける\n- 組：\n  1. あや、れん\n  2. ゆう、みお');
  });

  it('名前の Markdown の記号は逃がす', () => {
    const text = resultMarkdown({ mode: 'groups', names: ['[a]', 'b'], groups: [['[a]', 'b']], seq: 1 }, 0, 0);
    expect(text).toContain('  1. \\[a\\]、b');
  });

  it('引いたのを見た端末は、記録と前に使ったメンツを残す。入った時点の古い結果は残さない', () => {
    const guests = [{ id: 'g-1', name: 'みお' }];
    enterRoom({ ...groupsState({ result: result(1, 1200) }), guests }, NAMES.slice(0, 3));
    expect(localStorage.getItem(RECORDS_KEY)).toBeNull();
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();

    deliver({ ...groupsState({ result: result(2, 0) }), guests });
    expect(localStorage.getItem(RECORDS_KEY)).toContain('組に分ける');
    expect(loadRecent(localStorage).map((g) => [g.method, g.names])).toEqual([['groups', ['みお']]]);
  });
});

const records = (): { markdown: string; seq: number }[] =>
  JSON.parse(localStorage.getItem(RECORDS_KEY) ?? '{"items":[]}').items;
const onceSpin = (elapsedMs: number) => ({
  ...IDLE_ROULETTE,
  pickCount: 1,
  mode: 'once',
  order: null,
  spin: { seq: 1, wheel: [E(0), E(1), E(2), E(3)], winnerIndex: 0, settle: 0.5, spunBy: 'ゆう', durationMs: 4000, elapsedMs },
});
const copied = async (writeText: ReturnType<typeof vi.fn>): Promise<string> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: RESULT_COPY_BUTTON }));
  });
  return writeText.mock.calls.at(-1)![0] as string;
};

describe('組に分ける: 決め方を行き来しても、記録と日時は結果ごとに 1 つ', () => {
  const stubClipboard = () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    return writeText;
  };

  it('組 → 1 回で決める → 組', async () => {
    const writeText = stubClipboard();
    vi.setSystemTime(Date.UTC(2026, 11, 31, 3, 0, 0));
    enterRoom(groupsState());
    deliver(groupsState({ result: result(1, 0) }));
    const first = await copied(writeText);
    advance(60_000);
    deliver(onceSpin(0));
    advance(10 * 60_000);
    expect(records()).toHaveLength(2);
    deliver({ ...groupsState({ result: result(1, 1200) }), spin: onceSpin(4000).spin });
    advance(1000);
    expect(records()).toHaveLength(2);
    expect(await copied(writeText)).toBe(first);
  });

  it('1 回で決める → 組 → 1 回で決める', async () => {
    const writeText = stubClipboard();
    vi.setSystemTime(Date.UTC(2026, 11, 31, 3, 0, 0));
    enterRoom({ ...IDLE_ROULETTE, pickCount: 1, mode: 'once', order: null });
    deliver(onceSpin(0));
    advance(10_000);
    const first = await copied(writeText);
    advance(60_000);
    deliver({ ...groupsState({ result: result(1, 0) }), spin: onceSpin(4000).spin });
    advance(10 * 60_000);
    deliver(onceSpin(4000));
    advance(1000);
    expect(records()).toHaveLength(2);
    expect(await copied(writeText)).toBe(first);
  });
});

describe('組に分ける: 結果が出た後に分けられなくなった', () => {
  const many = Array.from({ length: 25 }, (_, i) => `p${i}`);
  it.each([
    ['3 人以下', NAMES.slice(0, 3), {}, groupsTooFewText(4)],
    ['25 人以上', many, {}, GROUPS_TOO_MANY_TEXT],
    ['グループの数が多すぎる', NAMES, { by: 'count' as const, value: 6 }, groupsTooFewText(12)],
  ])('%s: 札は残したまま、理由を添える', (_, names, grouping, reason) => {
    enterRoom(groupsState({ ...grouping, result: result(1, 1200) }), names);
    expect(cards()).toHaveLength(2);
    expect(drawButton(GROUPS_AGAIN_BUTTON)).toBeDisabled();
    expect(stageCaption()).toHaveTextContent(groupsDoneText(2));
    expect(stageCaption()).toHaveTextContent(reason);
  });
});

describe('組に分ける: 切れている間の回', () => {
  it('組に分ける状態を見た端末は、切れている間に分けられた回も残す', () => {
    enterRoom(groupsState({ result: result(1, 1200) }));
    deliver(groupsState({ result: result(2, 1200) }));
    expect(records().map((r) => r.seq)).toEqual([2]);
  });

  it('まだ分けていない状態を見た端末は、切れている間の最初の回も残す', () => {
    enterRoom(groupsState());
    deliver(groupsState({ result: result(1, 1200) }));
    expect(records().map((r) => r.seq)).toEqual([1]);
  });

  it('初めて見た状態が終わった組なら、決め方を切り替えた後でも残さない', () => {
    enterRoom({ ...IDLE_ROULETTE, pickCount: 1, mode: 'once', order: null });
    deliver(groupsState({ result: result(3, 1200) }));
    expect(records()).toHaveLength(0);
  });
});

describe('組に分ける: ほぼ同時に押した 2 人目', () => {
  const rejectSpinning = () =>
    act(() => latestSocket().deliver({ type: 'error', code: 'ROULETTE_SPINNING', message: '結果が出るまで待ってください' }));

  it('結果の札が出ていれば、待つようにとは言わない', () => {
    enterRoom(groupsState());
    deliver(groupsState({ result: result(1, 0) }));
    rejectSpinning();
    expect(screen.queryByText('結果が出るまで待ってください')).not.toBeInTheDocument();
  });

  it.each([
    ['回転の決め方', { ...IDLE_ROULETTE, pickCount: 1, mode: 'once', order: null }],
    ['まだ結果の札が無い組', groupsState()],
  ])('%sでは、今までどおり出す', (_, state) => {
    enterRoom(groupsState({ result: result(1, 1200) }));
    deliver(state);
    rejectSpinning();
    expect(screen.getByText('結果が出るまで待ってください')).toBeInTheDocument();
  });
});

describe('組に分ける: 画面の判断', () => {
  const view = (over: Record<string, unknown> = {}) => ({ ...groupsState(), ...over }) as never;

  it('grouping があれば決め方は組に分ける。古い回転は舞台に出さない', () => {
    const spin = { seq: 1, wheel: [E(0), E(1)], winnerIndex: 0, settle: 0.5, spunBy: 'a', durationMs: 4000, elapsedMs: 4000 };
    expect(modeOf(view({ spin }))).toBe('groups');
    expect(stageViewOf(view({ spin })).spin).toBeNull();
  });

  it.each([
    ['size', 2, 4],
    ['size', 3, 4],
    ['size', 5, 4],
    ['count', 2, 4],
    ['count', 6, 12],
  ] as const)('%s=%i は %i 人から分けられる', (by, value, min) => {
    expect(minPeopleFor({ by, value })).toBe(min);
  });

  it('前に使ったメンツには、組に分けるを決め方として残す', () => {
    expect(recentContentOf(view({ guests: [{ id: 'g-1', name: 'みお' }], pickCount: 3 }))).toEqual({
      names: ['みお'],
      method: 'groups',
      pickCount: 1,
    });
  });

  it('新しい結果は、押せない時間の中で届いた、見たことのない通し番号だけ', () => {
    expect(startedGroupSeq(view({ grouping: groupsState({ result: result(2, 0) }).grouping }), 1)).toBe(2);
    expect(startedGroupSeq(view({ grouping: groupsState({ result: result(2, 0) }).grouping }), 2)).toBeNull();
    expect(startedGroupSeq(view({ grouping: groupsState({ result: result(2, 1200) }).grouping }), undefined)).toBeNull();
    // 組に分ける状態を一度でも見ていれば、切れている間に終わった回も新しい
    expect(startedGroupSeq(view({ grouping: groupsState({ result: result(2, 1200) }).grouping }), 1)).toBe(2);
    expect(startedGroupSeq(view({ grouping: groupsState({ result: result(1, 1200) }).grouping }), null)).toBe(1);
  });
});
