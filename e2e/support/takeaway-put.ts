/**
 * 「持ち帰りに入れる」のボタンが出る画面まで、10 の道具を 1 人で進める手順と、ボタンの実寸を測る補助（#763）。
 *
 * 利用者の言葉:「持ち帰りに入れるのボタンがすべての機能でサイズあっていない」。
 * 共通の部品（`TakeawayPutButton`）は同じだが、置き場の CSS（横いっぱいに伸びる・小さい変種の隣で背が違う）で道具ごとに大きさが変わっていた。
 * ここは道具ごとの画面を作る手順だけを持つ。測って固定するのは `takeaway-put-size.spec.ts`。
 */
import type { Locator, Page } from '@playwright/test';
import { expect } from '../fixtures/test';
import { loadSampleAndStart, openAgendaTool } from './agenda';
import { fillButton, fillDestinations, lineButton, openAmidaTool, resultTable, showList, startButton } from './amida';
import { chooseMethod, handCard, openCheckinTool } from './checkin';
import { createRoomAndOpenDice, openLog, roll } from './dice';
import { chooseCard, createRoom as createPokerRoom } from './poker';
import { addRouletteGuest, openRouletteTool, spinButton, spinWaitMs } from './roulette';
import { createRoom as createTimerRoom } from './timer';
import { openTopicTool, setTopic } from './topic';
import { openTrackTool, startWork } from './track';
import { castVote, openPoll, openVoteTool } from './vote';

/** 持ち帰りに入れるボタン。 */
export function putButton(page: Page): Locator {
  return page.getByRole('button', { name: '持ち帰りに入れる', exact: true });
}

/** 道具の名前と、そのボタンが出る画面まで 1 人で進める手順。 */
export interface PutTool {
  readonly id: string;
  /** 画面に出る手順。終わったとき、`putButton(page)` が 1 つ見えている。 */
  readonly open: (page: Page) => Promise<void>;
  /**
   * 幅を替えた後に、ボタンが出る画面へ戻す手順（無ければ何もしない）。ダイスのログは既定で閉じていて、幅をまたぐと閉じるため（#769）。
   * 開いていれば何もしない。
   */
  readonly reveal?: (page: Page) => Promise<void>;
}

const NAME = 'e2e-put';

export const PUT_TOOLS: readonly PutTool[] = [
  {
    id: 'dice',
    open: async (page) => {
      await createRoomAndOpenDice(page, NAME);
      await roll(page, '2d6');
      await openLog(page);
    },
    reveal: openLog,
  },
  {
    id: 'poker',
    open: async (page) => {
      await createPokerRoom(page, NAME);
      await page.getByRole('button', { name: '記録する' }).click();
      await page.locator('.estimate-item:not(.estimate-item--inline) .estimate-item-title').first().click();
      await page.locator('.estimate-item:not(.estimate-item--inline) .estimate-item-input').fill('PROJ-763');
      await page.keyboard.press('Enter');
      await chooseCard(page, '5');
      await page.getByRole('button', { name: '次のアイテムへ' }).click();
    },
  },
  {
    id: 'topic',
    open: async (page) => {
      await openTopicTool(page, NAME);
      await setTopic(page, '持ち帰りの大きさ', '本文');
    },
  },
  {
    id: 'track',
    open: async (page) => {
      await openTrackTool(page, NAME);
      await startWork(page, '設計');
    },
  },
  {
    id: 'agenda',
    open: async (page) => {
      await openAgendaTool(page, NAME);
      await loadSampleAndStart(page);
      for (let i = 0; i < 5; i += 1) await page.getByRole('button', { name: '次へ', exact: true }).click();
      await expect(page.getByRole('button', { name: '次へ', exact: true })).toHaveCount(0);
    },
  },
  {
    id: 'timer',
    open: async (page) => {
      await createTimerRoom(page, NAME);
      await page.getByRole('button', { name: 'セッションを開始' }).click();
      await page.getByRole('button', { name: '完成!', exact: true }).click();
      await page.getByRole('button', { name: '完成として記録する' }).click();
    },
  },
  {
    id: 'checkin',
    open: async (page) => {
      await openCheckinTool(page, NAME);
      await chooseMethod(page, 'チェックイン', '今日の天気');
      await handCard(page, '晴れ').click();
    },
  },
  {
    id: 'roulette',
    open: async (page) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openRouletteTool(page, NAME);
      await addRouletteGuest(page, 'Mika');
      await spinButton(page).click();
      await expect(page.getByRole('button', { name: '結果をコピー' })).toBeVisible({ timeout: spinWaitMs(1) });
    },
  },
  {
    id: 'vote',
    open: async (page) => {
      await openVoteTool(page, NAME);
      const question = '昼は？';
      await openPoll(page, { question, options: ['そば', 'カレー'] });
      await castVote(page, question, 'そば');
      // 「開票する」は新しい得票板では脇にあり、問いの区画の外（#765）
      await page.getByRole('button', { name: '開票する', exact: true }).click();
    },
  },
  {
    id: 'amida',
    open: async (page) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openAmidaTool(page, NAME);
      await fillDestinations(page, [{ name: '進行役', count: 3 }]);
      await startButton(page).click();
      await lineButton(page, 1).click();
      await lineButton(page, 2).click();
      await fillButton(page).click();
      // 結果の既定は「あみだ」の絵。表は「誰がどれか」にある（#764）
      await showList(page, 40_000);
      await expect(resultTable(page)).toBeVisible({ timeout: 40_000 });
    },
  },
];

/** ボタンの箱（ページの座標ではなく、ボタンそのものの大きさ）。 */
export async function putBox(page: Page): Promise<{ width: number; height: number }> {
  const box = await putButton(page).boundingBox();
  if (box === null) throw new Error('持ち帰りに入れるボタンの箱が測れない');
  return { width: box.width, height: box.height };
}
