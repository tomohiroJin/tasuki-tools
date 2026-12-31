/**
 * PR ごとの撮影（#806）で、アプリごとの「主な状態」へ着く手順。
 *
 * 表の正本は `targets.json`（どの置き場の変更でどのアプリを撮るか）。**ここは同じアプリ名で、着き方だけを持つ**
 * （アプリを足すときは targets.json に 1 行と、ここに 1 行。名前が合うことは `tests/screenshot-targets.test.ts` が見る）。
 * 入り方は `support/` の補助関数をそのまま使う（撮影のためにサーバーの起動や入口を別に書かない。入口は玄関の札だけ・ADR 0018）。
 *
 * **撮るのは見せるためで、合否に使わない**（ADR 0035 決定 4）。着けなければその状態の撮影が落ちるだけで、必須の検査には効かない。
 */
import { expect, type Page } from '@playwright/test';
import { openAgendaTool } from '../support/agenda';
import { openAmidaTool } from '../support/amida';
import { addMemo, openMemoTool } from '../support/memo';
import { openCheckinTool } from '../support/checkin';
import { createRoomAndOpenDice } from '../support/dice';
import { createRoom as createPokerRoom } from '../support/poker';
import { openRouletteTool } from '../support/roulette';
import { createRoom as createTimerRoom } from '../support/timer';
import { openTopicTool } from '../support/topic';
import { openTrackTool } from '../support/track';
import { openPoll, openVoteTool } from '../support/vote';
import { createHubRoom } from '../support/dice-hub';

/** 撮る状態 1 つ。`state` は画像のファイル名に使う（英小文字とハイフン）。 */
export interface ShotState {
  readonly state: string;
  readonly open: (page: Page) => Promise<void>;
}

/** 撮影に使う名前（実在しなくてよい。画面に出るので、見て分かる名前にする）。 */
const NAME = 'Hanako';

async function discard<T>(opening: Promise<T>): Promise<void> {
  await opening;
}

/** アプリごとの主な状態。キーは `targets.json` の `app`。 */
export const OPENERS: Readonly<Record<string, readonly ShotState[]>> = {
  landing: [
    {
      state: 'top',
      open: async (page) => {
        await page.goto('/');
        await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();
      },
    },
    { state: 'hub', open: (page) => discard(createHubRoom(page, NAME)) },
  ],
  timer: [{ state: 'room', open: (page) => discard(createTimerRoom(page, NAME)) }],
  poker: [{ state: 'room', open: (page) => discard(createPokerRoom(page, NAME)) }],
  topic: [
    { state: 'room', open: (page) => discard(openTopicTool(page, NAME)) },
    {
      state: 'list',
      open: async (page) => {
        await openTopicTool(page, NAME);
        await page.getByRole('tab', { name: /^お題の一覧/ }).click();
        const list = page.getByRole('region', { name: 'お題の一覧', exact: true });
        const field = list.getByLabel('足す話題');
        await field.fill('リリースの手順を見直す\nレビューを待つ時間が長い\n新しい人を受け入れる');
        await field.press('Enter');
        // 1 行を開いて、操作の並びを写す
        await list.getByRole('button', { name: 'レビューを待つ時間が長い', exact: true }).click();
      },
    },
  ],
  roulette: [{ state: 'room', open: (page) => discard(openRouletteTool(page, NAME)) }],
  agenda: [{ state: 'room', open: (page) => discard(openAgendaTool(page, NAME)) }],
  checkin: [{ state: 'room', open: (page) => discard(openCheckinTool(page, NAME)) }],
  track: [{ state: 'room', open: (page) => discard(openTrackTool(page, NAME)) }],
  dice: [{ state: 'room', open: (page) => discard(createRoomAndOpenDice(page, NAME)) }],
  amida: [{ state: 'room', open: (page) => discard(openAmidaTool(page, NAME)) }],
  memo: [
    { state: 'room', open: (page) => discard(openMemoTool(page, NAME)) },
    {
      state: 'items',
      open: async (page) => {
        await openMemoTool(page, NAME);
        await addMemo(page, '認可', '手順を確かめる');
        await addMemo(page, '配布', '同期サーバーが先');
      },
    },
  ],
  vote: [
    { state: 'room', open: (page) => discard(openVoteTool(page, NAME)) },
    {
      state: 'dots',
      open: async (page) => {
        await openVoteTool(page, NAME);
        await openPoll(page, { question: 'どれから話しますか', options: ['手順の見直し', 'レビュー待ち', '受け入れ'], kind: '持ち票' });
        await page.getByRole('button', { name: '手順の見直しに 1 票足す', exact: true }).click();
      },
    },
  ],
};
