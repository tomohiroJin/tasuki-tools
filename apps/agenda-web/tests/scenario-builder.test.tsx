/**
 * 組む画面（#429 spec §4.2）。**画面はルームを通して描く**（同期フックの差し込みと、他の人の置き換えの
 * フレームを実際の経路で受けるため）。送った中身は `ScriptedWebSocket` が覚えている。
 */
import { flushSync } from 'react-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { TimeoutBehavior } from '@tasuki/agenda-core';
import { App } from '../src/App';
import { ScenarioBuilder } from '../src/components/ScenarioBuilder';
import { SAVED_HEADING } from '../src/copy';
import {
  ADD_STEP_BUTTON,
  CLEAR_DRAFT_BUTTON,
  CLEAR_DRAFT_CONFIRM,
  CLEAR_DRAFT_NO,
  CLEAR_DRAFT_YES,
  BACK_TO_ROOM_SCENARIO_BUTTON,
  MAX_PLANNED_NOTE,
  MAX_STEPS_NOTE,
  ROUNDS_LABEL,
  roundsMinusLabel,
  roundsPlusLabel,
  perRoundSummaryParts,
  LOAD_FIRST_TEXT,
  LOAD_TO_ROOM_BUTTON,
  SAMPLE_MENU_BUTTON,
  SAMPLE_REPLACE_CONFIRM,
  SAMPLE_REPLACE_NO,
  SAMPLE_REPLACE_YES,
  SAMPLE_TITLE,
  SCENARIO_CHANGED_NOTE,
  START_BUTTON,
  plannedSummary,
  stepMoveDownLabel,
  stepMoveUpLabel,
  stepRemoveLabel,
  stepMinutesLabel,
  stepNameLabel,
} from '../src/copy';
import { SAVED_SCENARIOS_KEY } from '../src/storage/saved-scenarios';
import { IDLE_AGENDA, RESUME, ScriptedWebSocket, latestSocket } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/agenda/?room=R1');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 開始前の状態（ステップは名前と分の組） */
function idleAgenda(title: string, steps: readonly (readonly [string, number])[]) {
  return {
    ...IDLE_AGENDA,
    title,
    steps: steps.map(([name, minutes], i) => ({
      id: `s-${i + 1}`,
      name,
      durationSec: minutes * 60,
      onTimeout: 'wait',
      skipped: false,
      extensionSec: 0,
      spentMs: null,
    })),
  };
}

/** 回数つきの開始前の状態（steps は 1 回目の定義を回数ぶん写した展開済みの形） */
function roundsAgenda(title: string, steps: readonly (readonly [string, number])[], rounds: number) {
  const base = idleAgenda(title, steps).steps;
  return {
    ...IDLE_AGENDA,
    title,
    rounds,
    steps: Array.from({ length: rounds }, (_, r) => base.map((s) => ({ ...s, round: r + 1 }))).flat().map((s, i) => ({ ...s, id: `s-${i + 1}` })),
  };
}

const roundsField = () => screen.getByRole('spinbutton', { name: ROUNDS_LABEL }) as HTMLInputElement;

/** 入室して、最初の `agenda` フレームを受けた画面 */
function joinedRoom(state: unknown = IDLE_AGENDA): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver({ type: 'agenda', state });
  });
}

const deliverAgenda = (state: unknown): void => act(() => latestSocket().deliver({ type: 'agenda', state }));

const sentCommands = (name: string) => latestSocket().sentJson().filter((m) => m['command'] === name);

const loadButton = () => screen.getByRole('button', { name: LOAD_TO_ROOM_BUTTON });

const nameField = (n: number) => screen.getByRole('textbox', { name: stepNameLabel(n) }) as HTMLInputElement;

const typeName = (n: number, value: string): void => {
  fireEvent.change(nameField(n), { target: { value } });
};

const menuButton = () => screen.getByRole('button', { name: SAMPLE_MENU_BUTTON });

/** 「サンプルから選ぶ」を開く（開いていれば何もしない） */
const openSamples = (): void => {
  if (menuButton().getAttribute('aria-expanded') !== 'true') fireEvent.click(menuButton());
};

/** 一覧を開いて、名前に label を含む行を押す */
const pickRow = (label: RegExp | string): void => {
  openSamples();
  fireEvent.click(screen.getByRole('button', { name: label }));
};

const pickSample = (): void => pickRow(new RegExp(SAMPLE_TITLE));

/**
 * @requirements #429 spec §4.2（準備）
 */
describe('組む画面', () => {
  it('Given 下書きを編集中 / When 他の人がルームのシナリオを置き換える / Then 下書きは残り「シナリオが変わりました」が出る', () => {
    // Given
    joinedRoom();
    pickSample();
    typeName(1, 'Mine');
    // When
    deliverAgenda(idleAgenda('Other', [['Theirs', 10]]));
    // Then
    expect(nameField(1).value).toBe('Mine');
    expect(screen.getAllByRole('status').some((el) => el.textContent?.includes(SCENARIO_CHANGED_NOTE))).toBe(true);
    // 下書きはルームと違うので、まだ読み込める
    expect(loadButton()).toBeEnabled();
  });

  it('Given 下書きが空 / When ルームのシナリオが届く / Then 下書きはルームのものになり、知らせは出ない', () => {
    joinedRoom();
    deliverAgenda(idleAgenda('Retro', [['Check', 5], ['Talk', 10]]));
    expect(nameField(1).value).toBe('Check');
    expect(nameField(2).value).toBe('Talk');
    expect(document.body.textContent).not.toContain(SCENARIO_CHANGED_NOTE);
    // 下書きはルームと同じなので、読み込めず、開始できる
    expect(loadButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
  });

  it('Given 下書きがルームと同じ / When 他の人が置き換える / Then 下書きも追いつき、知らせは出ない', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    deliverAgenda(idleAgenda('Retro', [['Check', 5], ['Talk', 10]]));
    expect(nameField(2).value).toBe('Talk');
    expect(document.body.textContent).not.toContain(SCENARIO_CHANGED_NOTE);
  });

  it('Given ルームのシナリオに追いついた下書き / When 手元で行の名前を変える / Then 「シナリオが変わりました」は出ず、手元の名前が残る', () => {
    // Given: 空の下書きにルームのシナリオが届いて追いつく
    joinedRoom();
    deliverAgenda(idleAgenda('Retro', [['Check', 5]]));
    // When
    typeName(1, 'Mine');
    // Then: 追いついた状態が保持されていれば、ルームは変わっていないので知らせない
    expect(nameField(1).value).toBe('Mine');
    expect(document.body.textContent).not.toContain(SCENARIO_CHANGED_NOTE);
  });

  it('Given 「シナリオが変わりました」が出ている / When 手元の下書きをルームと同じに直す / Then 知らせが下りる', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    typeName(1, 'Mine');
    deliverAgenda(idleAgenda('Retro', [['Theirs', 5]]));
    expect(document.body.textContent).toContain(SCENARIO_CHANGED_NOTE);
    // When
    typeName(1, 'Theirs');
    // Then: 下書きがルームと同じになったので、知らせは下りる
    expect(document.body.textContent).not.toContain(SCENARIO_CHANGED_NOTE);
  });

  it('Given サンプルを読んだ / When 名前に改行・タブを貼る / Then 改行は欄が捨て、タブが残れば「ルームに読み込む」は押せず、理由が出る', () => {
    joinedRoom();
    pickSample();
    expect(loadButton()).toBeEnabled();
    // 1 行の欄は改行を捨てる（HTML の値の整え。ブラウザも jsdom も同じ）。改行はルームへ届かない
    typeName(1, 'K\nP');
    expect(nameField(1).value).toBe('KP');
    // タブは 1 行の欄でも残る制御文字。残ったら押せないことを固定する
    typeName(1, 'K\tP');
    expect(nameField(1).value).toBe('K\tP');
    expect(loadButton()).toBeDisabled();
    expect(loadButton()).toHaveAccessibleDescription(/ステップ 1/);
  });

  it('Given サンプルを読んだ / When 名前を空白だけにする / Then 「ルームに読み込む」は押せない', () => {
    joinedRoom();
    pickSample();
    typeName(2, '   ');
    expect(loadButton()).toBeDisabled();
    expect(loadButton()).toHaveAccessibleDescription(/ステップ 2/);
  });

  it('Given サンプルを読んだ / When 41 字を入れる / Then 41 字目は入らない', () => {
    joinedRoom();
    pickSample();
    typeName(1, 'a'.repeat(41));
    expect(nameField(1).value).toBe('a'.repeat(40));
    expect(loadButton()).toBeEnabled();
  });

  it('Given ルームも下書きも空 / When サンプルを押す / Then 5 行・合計 60 分になる', () => {
    joinedRoom();
    pickSample();
    const minutes = [1, 2, 3, 4, 5].map((n) => Number((screen.getByRole('spinbutton', { name: stepMinutesLabel(n) }) as HTMLInputElement).value));
    expect(screen.getAllByRole('textbox', { name: /^ステップ \d+ の名前$/ })).toHaveLength(5);
    expect(minutes.reduce((a, b) => a + b, 0)).toBe(60);
    expect(screen.getByText(plannedSummary(60))).toBeDefined();
    // 読み込んだら一覧は閉じる（開閉のボタンは残り、また選べる）
    expect(menuButton().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: new RegExp(SAMPLE_TITLE) })).toBeNull();
  });

  it('Given サンプルの 2 行目を 8 分にした / When 「ルームに読み込む」を押す / Then agenda.scenario.set が 1 通、秒で送られる', () => {
    joinedRoom();
    pickSample();
    fireEvent.change(screen.getByRole('spinbutton', { name: stepMinutesLabel(2) }), { target: { value: '8' } });
    fireEvent.click(loadButton());
    const sent = sentCommands('agenda.scenario.set');
    expect(sent).toHaveLength(1);
    const scenario = sent[0]?.['scenario'] as { title: string; steps: { name: string; durationSec: number; onTimeout: string }[] };
    expect(scenario.steps.map((s) => s.durationSec)).toEqual([300, 480, 60, 2400, 420]);
    expect(scenario.steps.map((s) => s.onTimeout)).toEqual(['wait', 'wait', 'wait', 'wait', 'wait']);
    expect(scenario.title).toBe('KPT のふりかえり');
    // 回数 1 では rounds のキーそのものを送らない（第 1 段の定義と同じ形）
    expect('rounds' in scenario).toBe(false);
  });

  it('Given ルームに読み込んだ / When 自分の置き換えが返る / Then 知らせは出ず、開始で agenda.start を送る', () => {
    joinedRoom();
    pickSample();
    fireEvent.click(loadButton());
    deliverAgenda(
      idleAgenda('KPT のふりかえり', [
        ['K を出す', 5],
        ['P を出す', 7],
        ['投票', 1],
        ['Try の議論', 40],
        ['予備', 7],
      ]),
    );
    expect(document.body.textContent).not.toContain(SCENARIO_CHANGED_NOTE);
    expect(loadButton()).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(sentCommands('agenda.start')).toHaveLength(1);
  });

  it('Given 「+」を押す / When 分が変わる / Then 下書きの分が 1 つ増え、送る秒にも乗る', () => {
    joinedRoom();
    pickSample();
    fireEvent.click(screen.getByRole('button', { name: /ステップ 3 を 1 分ふやす/ }));
    expect((screen.getByRole('spinbutton', { name: stepMinutesLabel(3) }) as HTMLInputElement).value).toBe('2');
    fireEvent.click(loadButton());
    const scenario = sentCommands('agenda.scenario.set')[0]?.['scenario'] as { steps: { durationSec: number }[] };
    expect(scenario.steps[2]?.durationSec).toBe(120);
  });

  it('Given 保存済みが 1 件 / When 一覧を見る / Then 区画は .ui-stack・一覧は .ui-stack--tight（間は部品が持つ）（#553）', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5], ['Talk', 10]]));
    fireEvent.click(screen.getByRole('button', { name: 'この端末に保存' }));
    const list = screen.getByRole('list', { name: '保存済み' });
    expect(list.classList.contains('ui-stack')).toBe(true);
    expect(list.classList.contains('ui-stack--tight')).toBe(true);
    expect(list.closest('section')!.classList.contains('ui-stack')).toBe(true);
  });

  it('Given 下書き / When この端末に保存して一覧から選ぶ / Then 名前・合計・ステップ数が 1 行に出て、選ぶと下書きに入る', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5], ['Talk', 10]]));
    fireEvent.click(screen.getByRole('button', { name: 'この端末に保存' }));
    const list = screen.getByRole('list', { name: '保存済み' });
    expect(within(list).getByText('Retro')).toBeDefined();
    expect(within(list).getByText('2 ステップ・15 分')).toBeDefined();
    expect(localStorage.getItem(SAVED_SCENARIOS_KEY)).toContain('Retro');
    // 下書きを変えてから、保存から戻す
    typeName(1, 'Changed');
    fireEvent.click(within(list).getByRole('button', { name: /^Retro.*ステップ/ }));
    expect(nameField(1).value).toBe('Check');
  });

  it('Given 他の人が置き換えた / When 知らせが出る / Then 読み上げの領域は文だけで、戻すボタンは領域の外', () => {
    joinedRoom();
    pickSample();
    typeName(1, 'Mine');
    deliverAgenda(idleAgenda('Other', [['Theirs', 10]]));
    const region = screen.getAllByRole('status').find((el) => el.textContent?.includes(SCENARIO_CHANGED_NOTE));
    expect(region?.textContent).toBe(SCENARIO_CHANGED_NOTE);
    expect(region?.querySelector('button')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ルームのシナリオに戻す' }));
    expect(nameField(1).value).toBe('Theirs');
    expect(region?.textContent).toBe('');
  });

  it('Given 読み込んだ後に下書きを触った / When 自分の送ったシナリオが返る / Then 「シナリオが変わりました」は出ない', () => {
    joinedRoom();
    pickSample();
    fireEvent.click(loadButton());
    typeName(1, 'After');
    deliverAgenda(
      idleAgenda('KPT のふりかえり', [
        ['K を出す', 5],
        ['P を出す', 7],
        ['投票', 1],
        ['Try の議論', 40],
        ['予備', 7],
      ]),
    );
    expect(document.body.textContent).not.toContain(SCENARIO_CHANGED_NOTE);
    expect(nameField(1).value).toBe('After');
    // 他の人の置き換えなら、同じ下書きでも知らせる（送った鍵だけを見逃す）
    deliverAgenda(idleAgenda('Other', [['Theirs', 10]]));
    expect(document.body.textContent).toContain(SCENARIO_CHANGED_NOTE);
  });

  it('Given 押せない主の操作 / When 描く / Then 理由は常設の status にあり、ボタンの説明に結ばれる', () => {
    joinedRoom();
    pickSample();
    // 下書きがルームと違う: 開始は押せず、理由は「読み込んでから」
    const start = screen.getByRole('button', { name: START_BUTTON });
    expect(start).toBeDisabled();
    expect(start).toHaveAccessibleDescription(LOAD_FIRST_TEXT);
    expect(screen.getAllByRole('status').some((el) => el.textContent === LOAD_FIRST_TEXT)).toBe(true);
    // 検証で落ちる: 同じ status の文が理由に替わる
    typeName(2, ' ');
    expect(screen.getAllByRole('status').some((el) => el.textContent === 'ステップ 2 の名前が空です')).toBe(true);
    expect(loadButton()).toHaveAccessibleDescription('ステップ 2 の名前が空です');
  });

  it('Given 5 行 / When 2 行目を消す / Then フォーカスは次の行（新しい 2 行目）の名前へ。最後の 1 行を消すと「ステップを追加」へ', () => {
    joinedRoom();
    pickSample();
    fireEvent.click(screen.getByRole('button', { name: stepRemoveLabel(2) }));
    expect(nameField(2).value).toBe('投票');
    expect(document.activeElement).toBe(nameField(2));
    // 最後の行を消すと前の行へ
    fireEvent.click(screen.getByRole('button', { name: stepRemoveLabel(4) }));
    expect(document.activeElement).toBe(nameField(3));
    for (let n = 3; n >= 1; n--) fireEvent.click(screen.getByRole('button', { name: stepRemoveLabel(n) }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
  });

  it('Given 2 行目 / When 上へで先頭に着く / Then 押せなくなった上へではなく、同じ行の下へにフォーカス', () => {
    joinedRoom();
    pickSample();
    fireEvent.click(screen.getByRole('button', { name: stepMoveUpLabel(2) }));
    expect(nameField(1).value).toBe('P を出す');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: stepMoveDownLabel(1) }));
    // 端でなければ、押したボタンに留まる
    fireEvent.click(screen.getByRole('button', { name: stepMoveDownLabel(3) }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: stepMoveDownLabel(4) }));
    // 末尾に着いたら上へ
    fireEvent.click(screen.getByRole('button', { name: stepMoveDownLabel(4) }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: stepMoveUpLabel(5) }));
  });

  it('Given ルームも下書きも空 / When 一覧を開く / Then サンプルの名前と区切り・時間の要約が同じボタンにある', () => {
    joinedRoom();
    openSamples();
    const kpt = screen.getByRole('button', { name: /^サンプル：KPT のふりかえり/ });
    expect(within(kpt).getByText('5 ステップ・60 分')).toBeDefined();
  });

  it('Given サンプルを読んだ / When くりかえしを 6 にする / Then 合計が「1 回あたり 2 分 × 6 回 ＝ 全部で 12 分」になる', () => {
    joinedRoom();
    pickRow(/朝会/);
    fireEvent.change(roundsField(), { target: { value: '3' } });
    expect(document.querySelector('.builder-total')?.textContent).toBe(perRoundSummaryParts(2, 3, 6).join(' '));
    fireEvent.change(roundsField(), { target: { value: '6' } });
    expect(document.querySelector('.builder-total')?.textContent).toBe(perRoundSummaryParts(2, 6, 12).join(' '));
    // 意味の塊 3 つに分かれ、各塊は折り返さない。文全体の textContent は変わらない
    const total = document.querySelector('.builder-total');
    expect([...(total?.querySelectorAll('.builder-total-chunk') ?? [])].map((c) => c.textContent)).toEqual(['1 回あたり 2 分', '× 6 回', '＝ 全部で 12 分']);
    expect(total?.textContent).toBe('1 回あたり 2 分 × 6 回 ＝ 全部で 12 分');
  });

  it('Given 回数 1 / When 合計の行を見る / Then 第 1 段と同じ「予定 n 分」', () => {
    joinedRoom();
    pickSample();
    expect(screen.getByText(plannedSummary(60))).toBeDefined();
    expect(roundsField().value).toBe('1');
    expect(document.body.textContent).not.toContain('1 回あたり');
  });

  it('Given 朝会のサンプル / When 押す / Then 回数の欄が 6 になる。−／＋ で動き、下限と上限で押せなくなる', () => {
    joinedRoom();
    pickRow(/朝会/);
    expect(roundsField().value).toBe('6');
    fireEvent.click(screen.getByRole('button', { name: roundsPlusLabel }));
    expect(roundsField().value).toBe('7');
    fireEvent.click(screen.getByRole('button', { name: roundsMinusLabel }));
    expect(roundsField().value).toBe('6');
    fireEvent.change(roundsField(), { target: { value: '1' } });
    expect(screen.getByRole('button', { name: roundsMinusLabel })).toBeDisabled();
    fireEvent.change(roundsField(), { target: { value: '30' } });
    expect(screen.getByRole('button', { name: roundsPlusLabel })).toBeDisabled();
  });

  it('Given 回数を 8 にした / When 「ルームに読み込む」を押す / Then 送るのはそのときだけで、scenario に rounds が載る', () => {
    joinedRoom();
    pickRow(/朝会/);
    fireEvent.change(roundsField(), { target: { value: '8' } });
    expect(sentCommands('agenda.scenario.set')).toHaveLength(0);
    fireEvent.click(loadButton());
    const scenario = sentCommands('agenda.scenario.set')[0]?.['scenario'] as { rounds?: number };
    expect(scenario.rounds).toBe(8);
  });

  it('Given 保存済みの回数 6 の朝会 / When 一覧を見る / Then 全部の分と回数を出す', () => {
    joinedRoom(roundsAgenda('朝会', [['話す', 2]], 6));
    fireEvent.click(screen.getByRole('button', { name: 'この端末に保存' }));
    const list = screen.getByRole('list', { name: '保存済み' });
    expect(within(list).getByText('1 ステップ × 6 回・全部で 12 分')).toBeDefined();
  });

  it('Given 一覧を開いた / When 朝会の行を見る / Then 全部の分と回数を出す', () => {
    joinedRoom();
    openSamples();
    const row = screen.getByRole('button', { name: /朝会/ });
    expect(within(row).getByText('1 ステップ × 6 回・全部で 12 分')).toBeDefined();
  });

  it('Given ルームのシナリオが回数 6 / When 組む画面を開く / Then 回数の欄は 6 で、ルームと同じ状態（読み込めず開始できる）', () => {
    joinedRoom(roundsAgenda('朝会', [['話す', 2]], 6));
    expect(roundsField().value).toBe('6');
    expect(loadButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
  });

  it('Given 空の組む画面で回数を 5 にした / When ルームのシナリオが変わる / Then 下書きの回数 5 が残る', () => {
    joinedRoom();
    fireEvent.change(roundsField(), { target: { value: '5' } });
    deliverAgenda(idleAgenda('Other', [['Theirs', 10]]));
    expect(roundsField().value).toBe('5');
  });

  it('Given 回数 6 で 10 ステップ / When 見る / Then 追加ボタンは無効で、60 の上限の注記が出る（定義の数の注記ではない）', () => {
    joinedRoom(idleAgenda('Retro', Array.from({ length: 10 }, (_, i) => [`s${i}`, 60] as const)));
    fireEvent.change(roundsField(), { target: { value: '6' } });
    expect(screen.getByRole('button', { name: ADD_STEP_BUTTON })).toBeDisabled();
    expect(screen.getByText(MAX_PLANNED_NOTE)).toBeDefined();
    expect(screen.queryByText(MAX_STEPS_NOTE)).toBeNull();
  });

  it('Given 40 ステップのルームのシナリオ / When 見る / Then 追加ボタンは無効で、「ステップは 40 までです」が出る', () => {
    joinedRoom(idleAgenda('Long', Array.from({ length: 40 }, (_, i) => [`s${i}`, 1] as const)));
    expect(screen.getByRole('button', { name: ADD_STEP_BUTTON })).toBeDisabled();
    expect(screen.getByText('ステップは 40 までです')).toBeDefined();
    expect(screen.queryByText(MAX_PLANNED_NOTE)).toBeNull();
  });

  it('Given 39 ステップ / When 見る / Then 追加ボタンは押せて、上限の注記は出ない', () => {
    joinedRoom(idleAgenda('Long', Array.from({ length: 39 }, (_, i) => [`s${i}`, 1] as const)));
    expect(screen.getByRole('button', { name: ADD_STEP_BUTTON })).toBeEnabled();
    expect(screen.queryByText('ステップは 40 までです')).toBeNull();
    expect(screen.queryByText(MAX_PLANNED_NOTE)).toBeNull();
  });

  it('Given 回数が範囲外（99） / When 見る / Then 追加ボタンは押せて、60 の上限の注記は出ない', () => {
    joinedRoom();
    fireEvent.change(roundsField(), { target: { value: '99' } });
    expect(screen.getByRole('button', { name: ADD_STEP_BUTTON })).toBeEnabled();
    expect(screen.queryByText(MAX_PLANNED_NOTE)).toBeNull();
    expect(screen.queryByText(MAX_STEPS_NOTE)).toBeNull();
  });

  it('Given 回数が範囲外（31） / When 合計の行を見る / Then 1 回分の「予定 n 分」を出す', () => {
    joinedRoom();
    pickRow(/朝会/);
    fireEvent.change(roundsField(), { target: { value: '31' } });
    expect(document.body.textContent).not.toContain('1 回あたり');
    expect(document.querySelector('.builder-total')?.textContent).toBe(plannedSummary(2));
  });

  it('Given 回数の欄を空にした下書き / When ルームのシナリオが変わる / Then 下書きは残り「シナリオが変わりました」が出る', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    fireEvent.change(roundsField(), { target: { value: '' } });
    deliverAgenda(idleAgenda('Other', [['Theirs', 10]]));
    expect(nameField(1).value).toBe('Check');
    expect(roundsField().value).toBe('');
    expect(screen.getAllByRole('status').some((el) => el.textContent?.includes(SCENARIO_CHANGED_NOTE))).toBe(true);
  });
});

/**
 * @requirements #429 利用者フィードバック F1〜F3（サンプルは小さな一覧に畳み、いつでも選べる。中身のある下書きは確かめてから置き換える）
 */
describe('サンプルから選ぶ', () => {
  const rowNames = () => screen.queryAllByRole('button', { name: /^サンプル：/ });

  it('Given 空のルーム / When 一覧を開く / Then 15 件が会の種類でまとまっている', () => {
    joinedRoom();
    expect(screen.getAllByRole('button', { name: SAMPLE_MENU_BUTTON })).toHaveLength(1);
    expect(menuButton().getAttribute('aria-expanded')).toBe('false');
    expect(rowNames()).toHaveLength(0);
    fireEvent.click(menuButton());
    const groups = [
      ['ミーティング', ['1 時間の定例', '30 分の定例', '1on1']],
      ['スクラム', ['リファインメント（PBR）', 'スプリントプランニング', 'スプリントレビュー', '朝会', 'KPT のふりかえり', 'シンキングハットのふりかえり']],
      ['学ぶ・作る', ['モブの学習会', '読書会', '仕様レビュー会', 'LT 会', 'ポモドーロ', 'ワークショップ（アイデアを出してまとめる）']],
    ] as const;
    for (const [heading, titles] of groups) {
      const list = screen.getByRole('list', { name: heading });
      expect(within(list).getAllByRole('button').map((button) => button.textContent)).toEqual(
        titles.map((title) => expect.stringContaining(`サンプル：${title}`)),
      );
    }
    expect(rowNames()).toHaveLength(15);
  });

  const refine = [['説明', 3, 'wait'], ['質問', 5, 'wait'], ['見積もり', 2, 'wait']] as const;
  const review = [['デモ', 10, 'advance'], ['質問', 5, 'wait']] as const;
  const mob = [['モブ', 25, 'wait'], ['ひとやすみ', 5, 'advance']] as const;
  const reading = [['かんそう', 3, 'wait']] as const;
  const pomodoro = [['さぎょう', 25, 'advance'], ['ひとやすみ', 5, 'advance']] as const;
  const addedSamples: readonly (readonly [string, readonly (readonly [string, number, TimeoutBehavior])[]])[] = [
    ['1 時間の定例', [
      ['チェックイン', 5, 'wait'], ['前回のしゅくだい', 10, 'wait'], ['話題 A', 15, 'wait'], ['話題 B', 15, 'wait'],
      ['決めたことをたしかめる', 10, 'wait'], ['予備', 5, 'wait'],
    ]],
    ['30 分の定例', [['チェックイン', 3, 'wait'], ['話題', 20, 'wait'], ['決めたことをたしかめる', 5, 'wait'], ['予備', 2, 'wait']]],
    ['リファインメント（PBR）', [...refine, ...refine, ...refine, ['まとめ', 5, 'wait']]],
    ['スプリントプランニング', [
      ['ゴールをたしかめる', 10, 'wait'], ['こうほを見る', 20, 'wait'], ['計画', 40, 'wait'], ['合意', 10, 'wait'],
    ]],
    ['スプリントレビュー', [['開会', 5, 'wait'], ...review, ...review, ...review, ['次の方しん', 10, 'wait']]],
    ['モブの学習会', [['お題の説明', 5, 'wait'], ...mob, ...mob, ...mob, ['ふりかえり', 10, 'wait']]],
    ['読書会', [['ひとりで読む', 15, 'advance'], ...reading, ...reading, ...reading, ['話し合い', 20, 'wait'], ['まとめ', 5, 'wait']]],
    ['1on1', [['このごろの話', 5, 'wait'], ['相手の話', 15, 'wait'], ['こちらの話', 5, 'wait'], ['次までにやること', 5, 'wait']]],
    ['ポモドーロ', [...pomodoro, ...pomodoro, ...pomodoro, ...pomodoro, ['まとめのひとやすみ', 15, 'advance']]],
    ['ワークショップ（アイデアを出してまとめる）', [
      ['説明', 5, 'wait'], ['ひとりで書く', 10, 'advance'], ['共有', 15, 'wait'], ['まとめる', 15, 'wait'], ['決める', 10, 'wait'],
    ]],
  ];

  it.each(addedSamples)('「%s」を選ぶと予定どおりの区切りが下書きに入る', (title, steps) => {
    joinedRoom();
    openSamples();
    fireEvent.click(screen.getByText(`サンプル：${title}`, { exact: true }));
    expect(screen.getByRole('textbox', { name: '会の名前' })).toHaveValue(title);
    expect(screen.getAllByRole('textbox', { name: /^ステップ \d+ の名前$/ })).toHaveLength(steps.length);
    steps.forEach(([name, minutes], index) => {
      expect(nameField(index + 1)).toHaveValue(name);
      expect(screen.getByRole('spinbutton', { name: stepMinutesLabel(index + 1) })).toHaveValue(minutes);
    });
    expect(sentCommands('agenda.scenario.set')).toHaveLength(0);
    fireEvent.click(loadButton());
    expect(sentCommands('agenda.scenario.set')).toEqual([{
      command: 'agenda.scenario.set',
      scenario: { title, steps: steps.map(([name, minutes, onTimeout]) => ({ name, durationSec: minutes * 60, onTimeout })) },
    }]);
  });

  it('リファインメントの件数を変えると、編集した行を保ちながら対象の組だけが増減する', () => {
    joinedRoom();
    pickRow(/リファインメント/);
    const count = screen.getByRole('combobox', { name: 'サンプルのくりかえし' });
    expect(count).toHaveValue('3');
    typeName(1, '実際のお題');
    fireEvent.change(count, { target: { value: '4' } });
    expect(nameField(1)).toHaveValue('実際のお題');
    expect(nameField(10)).toHaveValue('説明');
    expect(nameField(13)).toHaveValue('まとめ');
    fireEvent.change(count, { target: { value: '2' } });
    expect(nameField(1)).toHaveValue('実際のお題');
    expect(nameField(7)).toHaveValue('まとめ');
    expect(screen.getAllByRole('textbox', { name: /^ステップ \d+ の名前$/ })).toHaveLength(7);
    expect(roundsField()).toHaveValue(1);
  });

  it('くりかえしの前の行を消してから回数を変えても、その後ろのまとめは残る', () => {
    joinedRoom();
    pickRow(/読書会/);
    fireEvent.click(screen.getByRole('button', { name: stepRemoveLabel(1) }));
    const count = screen.getByRole('combobox', { name: 'サンプルのくりかえし' });
    fireEvent.change(count, { target: { value: '1' } });
    expect(nameField(1)).toHaveValue('かんそう');
    expect(nameField(2)).toHaveValue('話し合い');
    expect(nameField(3)).toHaveValue('まとめ');
    fireEvent.click(screen.getByRole('button', { name: stepMoveDownLabel(1) }));
    expect(screen.queryByRole('combobox', { name: 'サンプルのくりかえし' })).toBeNull();
    expect(nameField(1)).toHaveValue('話し合い');
  });

  it('くりかえしの組の途中の行を消すと、残りの行を保ってサンプルの回数欄を閉じる', () => {
    joinedRoom();
    pickRow(/リファインメント/);
    const name = 'サンプルのくりかえし';
    expect(screen.getByRole('combobox', { name })).toHaveValue('3');
    fireEvent.click(screen.getByRole('button', { name: stepRemoveLabel(2) }));
    expect(screen.queryByRole('combobox', { name })).toBeNull();
    expect(nameField(2)).toHaveValue('見積もり');
    expect(nameField(9)).toHaveValue('まとめ');
  });

  it.each([
    [1, 13],
    [3, 6],
  ])('リファインメントを会全体で %i 回行うとき、組の選択肢は %i 件まで', (rounds, max) => {
    joinedRoom();
    pickRow(/リファインメント/);
    fireEvent.change(roundsField(), { target: { value: String(rounds) } });
    const count = screen.getByRole('combobox', { name: 'サンプルのくりかえし' });
    const options = within(count).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(
      Array.from({ length: max }, (_, index) => String(index + 1)),
    );
    fireEvent.change(count, { target: { value: String(max) } });
    expect(loadButton()).toBeEnabled();
  });

  it('ポモドーロの回数は編集済みの分と会全体の回数を含めて720分に収まる範囲まで増やせる', () => {
    joinedRoom();
    pickRow(/ポモドーロ/);
    fireEvent.change(roundsField(), { target: { value: '2' } });
    const count = screen.getByRole('combobox', { name: 'サンプルのくりかえし' });
    expect(within(count).getAllByRole('option')).toHaveLength(11);
    fireEvent.change(screen.getByRole('spinbutton', { name: stepMinutesLabel(1) }), { target: { value: '100' } });
    expect(within(count).getAllByRole('option')).toHaveLength(9);
    fireEvent.change(count, { target: { value: '9' } });
    expect(loadButton()).toBeEnabled();
    fireEvent.change(roundsField(), { target: { value: '6' } });
    expect(count).toHaveValue('9');
    expect(loadButton()).toBeDisabled();
    fireEvent.change(count, { target: { value: '1' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: stepMinutesLabel(1) }), { target: { value: '25' } });
    expect(loadButton()).toBeEnabled();
  });

  it('Given 一覧は閉じている / When 押す・もう一度押す / Then aria-expanded が true、false になり、aria-controls が一覧を指す', () => {
    joinedRoom();
    fireEvent.click(menuButton());
    expect(menuButton().getAttribute('aria-expanded')).toBe('true');
    const target = document.getElementById(menuButton().getAttribute('aria-controls') ?? '');
    expect(target).not.toBeNull();
    expect(rowNames()).toHaveLength(15);
    fireEvent.click(menuButton());
    expect(menuButton().getAttribute('aria-expanded')).toBe('false');
    expect(rowNames()).toHaveLength(0);
  });

  it('Given ルームにシナリオがある / When 組む画面を開く / Then 「サンプルから選ぶ」がある（これまでは空のときだけだった）', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    expect(screen.getAllByRole('button', { name: SAMPLE_MENU_BUTTON })).toHaveLength(1);
    fireEvent.click(menuButton());
    expect(rowNames()).toHaveLength(15);
  });

  it('Given 下書きに中身がある / When 描く / Then 「サンプルから選ぶ」がある', () => {
    joinedRoom();
    pickSample();
    typeName(1, 'Mine');
    expect(screen.getAllByRole('button', { name: SAMPLE_MENU_BUTTON })).toHaveLength(1);
  });

  it('Given 下書きが空 / When 行を選ぶ / Then 確かめずにそのまま読み込み、一覧は閉じる', () => {
    joinedRoom();
    pickRow(/朝会/);
    expect(screen.queryByText(SAMPLE_REPLACE_CONFIRM)).toBeNull();
    expect((screen.getByRole('textbox', { name: '会の名前' }) as HTMLInputElement).value).toBe('朝会');
    expect(roundsField().value).toBe('6');
    expect(menuButton().getAttribute('aria-expanded')).toBe('false');
    expect(rowNames()).toHaveLength(0);
  });

  it('Given 下書きに中身がある / When 行を選ぶ / Then 「いまの下書きを消して読み込みますか」が出て、まだ読み込まれない', () => {
    joinedRoom();
    pickSample();
    typeName(1, 'Mine');
    pickRow(/朝会/);
    const group = screen.getByRole('group', { name: SAMPLE_REPLACE_CONFIRM });
    expect(within(group).getByRole('button', { name: SAMPLE_REPLACE_YES })).toBeDefined();
    expect(nameField(1).value).toBe('Mine');
    // 安全な側（やめる）にフォーカスがある
    expect(document.activeElement).toBe(within(group).getByRole('button', { name: SAMPLE_REPLACE_NO }));
  });

  it('Given 下書きに中身がある / When 確かめで消して読み込むを押す / Then 選んだサンプルが下書きになり、一覧は閉じる', () => {
    joinedRoom();
    pickSample();
    typeName(1, 'Mine');
    pickRow(/朝会/);
    fireEvent.click(screen.getByRole('button', { name: SAMPLE_REPLACE_YES }));
    expect((screen.getByRole('textbox', { name: '会の名前' }) as HTMLInputElement).value).toBe('朝会');
    expect(nameField(1).value).toBe('話す');
    expect(roundsField().value).toBe('6');
    expect(screen.queryByText(SAMPLE_REPLACE_CONFIRM)).toBeNull();
    expect(menuButton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(menuButton());
  });

  it('Given 下書きに中身がある / When 確かめでやめるを押す / Then 下書きはそのままで、フォーカスは開閉のボタンへ戻る', () => {
    joinedRoom();
    pickSample();
    typeName(1, 'Mine');
    fireEvent.change(roundsField(), { target: { value: '3' } });
    pickRow(/朝会/);
    fireEvent.click(screen.getByRole('button', { name: SAMPLE_REPLACE_NO }));
    expect(nameField(1).value).toBe('Mine');
    expect(roundsField().value).toBe('3');
    expect(screen.queryByText(SAMPLE_REPLACE_CONFIRM)).toBeNull();
    expect(document.activeElement).toBe(menuButton());
  });

  it('Given ルームに KPT があり下書きがその写しのまま / When 朝会を選ぶ / Then 確かめずに読み込む', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    expect(nameField(1).value).toBe('Check');
    pickRow(/朝会/);
    expect(screen.queryByText(SAMPLE_REPLACE_CONFIRM)).toBeNull();
    expect((screen.getByRole('textbox', { name: '会の名前' }) as HTMLInputElement).value).toBe('朝会');
  });

  it('Given ルームの写しの下書きを 1 文字変えた / When 朝会を選ぶ / Then 確かめる', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    typeName(1, 'Checkx');
    pickRow(/朝会/);
    expect(screen.getByRole('group', { name: SAMPLE_REPLACE_CONFIRM })).toBeDefined();
    expect(nameField(1).value).toBe('Checkx');
  });

  it('Given 確かめを出している / When Esc を押す / Then 確かめは閉じて下書きはそのままで、「サンプルから選ぶ」にフォーカスが戻る', () => {
    joinedRoom();
    pickSample();
    typeName(1, 'Mine');
    pickRow(/朝会/);
    const group = screen.getByRole('group', { name: SAMPLE_REPLACE_CONFIRM });
    fireEvent.keyDown(within(group).getByRole('button', { name: SAMPLE_REPLACE_NO }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: SAMPLE_REPLACE_CONFIRM })).toBeNull();
    expect(nameField(1).value).toBe('Mine');
    expect(document.activeElement).toBe(menuButton());
  });

  it('Given 確かめを出している / When 下書きがルームと同じになって確かめが要らなくなる / Then 確かめは閉じる', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    typeName(1, 'Checkx');
    pickRow(/朝会/);
    expect(screen.getByRole('group', { name: SAMPLE_REPLACE_CONFIRM })).toBeDefined();
    // 他の人が置き換えたルームのシナリオが、手元の下書きと同じになる
    deliverAgenda(idleAgenda('Retro', [['Checkx', 5]]));
    expect(nameField(1).value).toBe('Checkx');
    expect(screen.queryByRole('group', { name: SAMPLE_REPLACE_CONFIRM })).toBeNull();
  });

  it('Given 回数 1 のルームの写しの下書きで、くりかえしの欄を空にした / When 朝会を選ぶ / Then 写しではないので確かめる', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    fireEvent.change(roundsField(), { target: { value: '' } });
    pickRow(/朝会/);
    expect(screen.getByRole('group', { name: SAMPLE_REPLACE_CONFIRM })).toBeDefined();
    expect(nameField(1).value).toBe('Check');
  });

  it('Given 確かめを出していてフォーカスは「やめる」 / When 下書きがルームと同じになって確かめが自動で閉じる / Then フォーカスは「サンプルから選ぶ」にある', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    typeName(1, 'Checkx');
    pickRow(/朝会/);
    const group = screen.getByRole('group', { name: SAMPLE_REPLACE_CONFIRM });
    expect(document.activeElement).toBe(within(group).getByRole('button', { name: SAMPLE_REPLACE_NO }));
    deliverAgenda(idleAgenda('Retro', [['Checkx', 5]]));
    expect(screen.queryByRole('group', { name: SAMPLE_REPLACE_CONFIRM })).toBeNull();
    expect(document.activeElement).toBe(menuButton());
  });

  it('Given 確かめを出している / When 下書きがルームと同じになった直後の描画 / Then もう要らない確かめは DOM に無い（自動で閉じる effect より前に押せない）', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    typeName(1, 'Checkx');
    pickRow(/朝会/);
    expect(screen.getByRole('group', { name: SAMPLE_REPLACE_CONFIRM })).toBeDefined();
    let during: HTMLElement | null = null;
    act(() => {
      // 画面に反映するところまでを同期で進め、effect はまだ流さない
      flushSync(() => latestSocket().deliver({ type: 'agenda', state: idleAgenda('Retro', [['Checkx', 5]]) }));
      during = screen.queryByText(SAMPLE_REPLACE_CONFIRM);
    });
    expect(during).toBeNull();
  });

  it('Given 確かめの外にフォーカスがある / When 確かめが自動で閉じる / Then フォーカスを奪わない', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    typeName(1, 'Checkx');
    pickRow(/朝会/);
    nameField(1).focus();
    deliverAgenda(idleAgenda('Retro', [['Checkx', 5]]));
    expect(screen.queryByRole('group', { name: SAMPLE_REPLACE_CONFIRM })).toBeNull();
    expect(document.activeElement).toBe(nameField(1));
  });

  it('Given 会の名前とステップの欄 / When DOM の順を見る / Then 「サンプルから選ぶ」はそれらより後にある', () => {
    joinedRoom();
    pickSample();
    const after = (el: HTMLElement) => Boolean(el.compareDocumentPosition(menuButton()) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(after(screen.getByRole('textbox', { name: '会の名前' }))).toBe(true);
    expect(after(nameField(1))).toBe(true);
    expect(after(roundsField())).toBe(true);
  });

  it('Given 一覧を開いたまま / When 他の人がルームのシナリオを置き換える / Then 一覧は開いたまま、「シナリオが変わりました」も出る', () => {
    joinedRoom();
    pickSample();
    typeName(1, 'Mine');
    openSamples();
    deliverAgenda(idleAgenda('Other', [['Theirs', 10]]));
    expect(menuButton().getAttribute('aria-expanded')).toBe('true');
    expect(rowNames()).toHaveLength(15);
    expect(screen.getAllByRole('status').some((el) => el.textContent?.includes(SCENARIO_CHANGED_NOTE))).toBe(true);
  });
});

/**
 * @requirements #667（組む画面で、下書きをまとめて空に戻せる。手元の下書きだけで、ルームのシナリオは変えない）
 */
describe('下書きを空にする', () => {
  const clearButton = () => screen.getByRole('button', { name: CLEAR_DRAFT_BUTTON });
  const titleField = () => screen.getByRole('textbox', { name: '会の名前' }) as HTMLInputElement;
  const expectEmptyDraft = (): void => {
    expect(titleField().value).toBe('');
    expect(screen.queryByRole('textbox', { name: stepNameLabel(1) })).toBeNull();
    expect(roundsField().value).toBe('1');
    expect(screen.queryByRole('combobox', { name: 'サンプルのくりかえし' })).toBeNull();
  };

  it('Given リファインメントのサンプル（くりかえしあり） / When 空にして確かめで空にするを押す / Then 名前・行・回数・サンプルのくりかえしが空になり、ルームへ何も送らない', () => {
    joinedRoom();
    pickRow(/リファインメント/);
    expect(screen.getByRole('combobox', { name: 'サンプルのくりかえし' })).toBeDefined();
    fireEvent.click(clearButton());
    const group = screen.getByRole('group', { name: CLEAR_DRAFT_CONFIRM });
    fireEvent.click(within(group).getByRole('button', { name: CLEAR_DRAFT_YES }));
    expectEmptyDraft();
    expect(screen.queryByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeNull();
    expect(sentCommands('agenda.scenario.set')).toHaveLength(0);
    expect(clearButton()).toBeDisabled();
  });

  it('Given 自分で組んだ下書き / When 空にする / Then 確かめて、空になる。安全な側（やめる）にフォーカスが置かれる', () => {
    joinedRoom();
    fireEvent.click(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    typeName(1, 'Mine');
    fireEvent.change(titleField(), { target: { value: '会' } });
    fireEvent.change(roundsField(), { target: { value: '3' } });
    fireEvent.click(clearButton());
    const group = screen.getByRole('group', { name: CLEAR_DRAFT_CONFIRM });
    expect(document.activeElement).toBe(within(group).getByRole('button', { name: CLEAR_DRAFT_NO }));
    fireEvent.click(within(group).getByRole('button', { name: CLEAR_DRAFT_YES }));
    expectEmptyDraft();
    expect(sentCommands('agenda.scenario.set')).toHaveLength(0);
  });

  it('Given 確かめを出している / When やめるを押す / Then 下書きは変わらず、フォーカスは「下書きを空にする」へ戻る', () => {
    joinedRoom();
    pickRow(/朝会/);
    fireEvent.click(clearButton());
    fireEvent.click(screen.getByRole('button', { name: CLEAR_DRAFT_NO }));
    expect(titleField().value).toBe('朝会');
    expect(roundsField().value).toBe('6');
    expect(screen.queryByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeNull();
    expect(document.activeElement).toBe(clearButton());
  });

  it('Given 確かめを出している / When Esc を押す / Then 閉じて下書きはそのまま', () => {
    joinedRoom();
    pickRow(/朝会/);
    fireEvent.click(clearButton());
    fireEvent.keyDown(screen.getByRole('group', { name: CLEAR_DRAFT_CONFIRM }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeNull();
    expect(titleField().value).toBe('朝会');
    expect(document.activeElement).toBe(clearButton());
  });

  it('Given 空の下書き / When 描く / Then 「下書きを空にする」は押せず、確かめは出ない', () => {
    joinedRoom();
    expect(clearButton()).toBeDisabled();
    fireEvent.click(clearButton());
    expect(screen.queryByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeNull();
  });

  it('Given 空にした後 / When ステップを追加し、またサンプルを読み込む / Then どちらもできる（確かめは空なので出ない）', () => {
    joinedRoom();
    pickRow(/朝会/);
    fireEvent.click(clearButton());
    fireEvent.click(screen.getByRole('button', { name: CLEAR_DRAFT_YES }));
    // 空にしたらフォーカスは「ステップを追加」へ（押せなくなった「下書きを空にする」に残さない）
    expect(document.activeElement).toBe(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    pickRow(/朝会/);
    expect(screen.queryByText(SAMPLE_REPLACE_CONFIRM)).toBeNull();
    expect(titleField().value).toBe('朝会');
    fireEvent.click(clearButton());
    fireEvent.click(screen.getByRole('button', { name: CLEAR_DRAFT_YES }));
    fireEvent.click(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    expect(nameField(1).value).toBe('');
  });

  it('Given ルームの写しのままの下書き / When 空にする / Then 確かめずに空になり、「ルームのシナリオに戻す」で取り戻せて、ルームは変わらない', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    expect(screen.queryByRole('button', { name: BACK_TO_ROOM_SCENARIO_BUTTON })).toBeNull();
    fireEvent.click(clearButton());
    expect(screen.queryByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeNull();
    expectEmptyDraft();
    fireEvent.click(screen.getByRole('button', { name: BACK_TO_ROOM_SCENARIO_BUTTON }));
    expect(titleField().value).toBe('Retro');
    expect(nameField(1).value).toBe('Check');
    expect(screen.queryByRole('button', { name: BACK_TO_ROOM_SCENARIO_BUTTON })).toBeNull();
    expect(sentCommands('agenda.scenario.set')).toHaveLength(0);
  });

  it('Given ルームの写しを触った下書き / When 空にする / Then 確かめる', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    typeName(1, 'Checkx');
    fireEvent.click(clearButton());
    expect(screen.getByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeDefined();
    expect(nameField(1).value).toBe('Checkx');
  });

  it('Given 確かめを出していてフォーカスは「やめる」 / When 下書きがルームと同じになって確かめが自動で閉じる / Then 確かめは閉じ、フォーカスは「下書きを空にする」にある', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    typeName(1, 'Checkx');
    fireEvent.click(clearButton());
    const group = screen.getByRole('group', { name: CLEAR_DRAFT_CONFIRM });
    expect(document.activeElement).toBe(within(group).getByRole('button', { name: CLEAR_DRAFT_NO }));
    deliverAgenda(idleAgenda('Retro', [['Checkx', 5]]));
    expect(screen.queryByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeNull();
    expect(document.activeElement).toBe(clearButton());
  });

  it('Given 確かめを出している / When 下書きがルームと同じになった直後の描画 / Then もう要らない確かめは DOM に無い', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    typeName(1, 'Checkx');
    fireEvent.click(clearButton());
    let during: HTMLElement | null = null;
    act(() => {
      flushSync(() => latestSocket().deliver({ type: 'agenda', state: idleAgenda('Retro', [['Checkx', 5]]) }));
      during = screen.queryByText(CLEAR_DRAFT_CONFIRM);
    });
    expect(during).toBeNull();
  });

  it('Given 確かめの外にフォーカスがある / When 確かめが自動で閉じる / Then フォーカスを奪わない', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    typeName(1, 'Checkx');
    fireEvent.click(clearButton());
    nameField(1).focus();
    deliverAgenda(idleAgenda('Retro', [['Checkx', 5]]));
    expect(screen.queryByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeNull();
    expect(document.activeElement).toBe(nameField(1));
  });

  it('Given リファインメントをルームへ読み込み、配られ返った / When 空にする / Then ルームの写しでも確かめる（くりかえしの欄は「ルームのシナリオに戻す」で戻らない）', () => {
    joinedRoom();
    pickRow(/リファインメント/);
    fireEvent.click(loadButton());
    const sent = sentCommands('agenda.scenario.set')[0]?.['scenario'] as { title: string; steps: { name: string; durationSec: number }[] };
    deliverAgenda(idleAgenda(sent.title, sent.steps.map((st) => [st.name, st.durationSec / 60] as const)));
    expect(screen.getByRole('combobox', { name: 'サンプルのくりかえし' })).toBeDefined();
    fireEvent.click(clearButton());
    expect(screen.getByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeDefined();
    expect(screen.getByRole('combobox', { name: 'サンプルのくりかえし' })).toBeDefined();
  });

  it('Given 空の下書き（押せない状態） / When 役割を見る / Then 開くボタンは控えめの役割で、危険の役割は確かめの中の実行のボタンだけ（危険の小さい字は押せない状態で AA を割る）', () => {
    joinedRoom();
    expect(clearButton()).toBeDisabled();
    expect(clearButton().classList.contains('ui-button--quiet')).toBe(true);
    expect(clearButton().classList.contains('ui-button--danger')).toBe(false);
    pickRow(/朝会/);
    fireEvent.click(clearButton());
    expect(screen.getByRole('button', { name: CLEAR_DRAFT_YES }).classList.contains('ui-button--danger')).toBe(true);
  });

  const clearConfirm = () => screen.queryAllByRole('group', { name: CLEAR_DRAFT_CONFIRM });
  const sampleConfirm = () => screen.queryAllByRole('group', { name: SAMPLE_REPLACE_CONFIRM });

  it('Given リファインメントをルームへ読み込んだまま / When 朝会を選ぶ / Then くりかえしの欄は戻らないので、ルームの写しでも確かめる（空にする操作と同じ基準）', () => {
    joinedRoom();
    pickRow(/リファインメント/);
    fireEvent.click(loadButton());
    const sent = sentCommands('agenda.scenario.set')[0]?.['scenario'] as { title: string; steps: { name: string; durationSec: number }[] };
    deliverAgenda(idleAgenda(sent.title, sent.steps.map((st) => [st.name, st.durationSec / 60] as const)));
    pickRow(/朝会/);
    expect(sampleConfirm()).toHaveLength(1);
    expect(screen.getByRole('combobox', { name: 'サンプルのくりかえし' })).toBeDefined();
  });

  it('Given 「下書きを空にする」の確かめを開いている / When 「サンプルから選ぶ」で別のサンプルの確かめへ進む / Then 確かめは 1 つだけで、押せるのはサンプルの側（空にする側は閉じる）', () => {
    joinedRoom();
    pickRow(/朝会/);
    fireEvent.click(clearButton());
    expect(clearConfirm()).toHaveLength(1);
    pickRow(/リファインメント/);
    expect(sampleConfirm()).toHaveLength(1);
    expect(clearConfirm()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: SAMPLE_REPLACE_YES }));
    expect(titleField().value).toContain('リファインメント');
    expect(clearConfirm()).toHaveLength(0);
  });

  it('Given サンプルの確かめを開いている / When 「下書きを空にする」を押す / Then 確かめは 1 つだけで、空にする側になる', () => {
    joinedRoom();
    pickRow(/朝会/);
    pickRow(/リファインメント/);
    expect(sampleConfirm()).toHaveLength(1);
    fireEvent.click(clearButton());
    expect(clearConfirm()).toHaveLength(1);
    expect(sampleConfirm()).toHaveLength(0);
  });

  it('Given 「下書きを空にする」の確かめを開いている / When 下書きが別の下書きに入れ替わる（ルームのシナリオに戻す） / Then 確かめは閉じ、入れ替えた後の下書きは消えない', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    typeName(1, 'Checkx');
    deliverAgenda(idleAgenda('Other', [['Theirs', 10]]));
    fireEvent.click(clearButton());
    expect(clearConfirm()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: BACK_TO_ROOM_SCENARIO_BUTTON }));
    expect(clearConfirm()).toHaveLength(0);
    expect(nameField(1).value).toBe('Theirs');
  });

  it('Given 「下書きを空にする」の確かめを開いている / When 下書きを編集する / Then 確かめは閉じる（開いたときの下書きと違う）', () => {
    joinedRoom();
    pickRow(/朝会/);
    fireEvent.click(clearButton());
    typeName(1, 'Edited');
    expect(clearConfirm()).toHaveLength(0);
    expect(nameField(1).value).toBe('Edited');
  });

  it('Given 確かめで「空にする」を押した / When 下書きが空になる / Then フォーカスは押せなくなったボタンではなく「ステップを追加」にある（確かめを飛ばす経路でも同じ）', () => {
    joinedRoom(idleAgenda('Retro', [['Check', 5]]));
    fireEvent.click(clearButton());
    expect(clearConfirm()).toHaveLength(0);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
  });
});

describe('時間切れの音の欄の置き場所（#669 D4）', () => {
  const view = { ...IDLE_AGENDA, phase: 'idle' } as unknown as Parameters<typeof ScenarioBuilder>[0]['view'];
  const SLOT = 'sound-settings-slot';

  function renderBuilder(withSlot: boolean): void {
    render(
      <ScenarioBuilder
        view={view}
        canOperate
        onLoad={vi.fn()}
        onStart={vi.fn()}
        soundSettings={withSlot ? <section data-testid={SLOT}>音の欄</section> : undefined}
      />,
    );
  }

  it('Given soundSettings を渡す / When 右の欄を見る / Then プレビューの盤の後・保存の一覧の前に出る', () => {
    renderBuilder(true);
    const slot = screen.getByTestId(SLOT);
    const preview = document.querySelector('.builder-preview');
    const saved = screen.getByRole('heading', { name: SAVED_HEADING }).closest('section');
    expect(preview).not.toBeNull();
    expect(saved).not.toBeNull();
    expect(preview!.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(slot.compareDocumentPosition(saved!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Given soundSettings を渡さない / When 右の欄を見る / Then 音の欄は出ない', () => {
    renderBuilder(false);
    expect(screen.queryByTestId(SLOT)).toBeNull();
    expect(screen.getByRole('heading', { name: SAVED_HEADING })).toBeInTheDocument();
  });
});
