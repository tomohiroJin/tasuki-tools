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
import { nowPanel, openTrackTool, startWork } from './track';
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
      // 計測中の記録の Markdown は、時間が 1 分進むたびに変わる（h:mm は 1 分未満を切り捨てる）。入れた後に分をまたぐと「いまの中身が入れた中身と違う」になり、
      // 成功の一言が消える（#766 の規則。設計の補遺と takeaway-put-changed の注）。帯の見え方を測るこの手順は、計測中の記録を押すことを約束していないので、
      // 押す前に止めて、記録を動かない中身にする（止めた記録でも、押せるボタンとその帯は同じ）
      // 1 秒に満たない区切りは残らない（記録が空になり、ボタンが押せなくなる）ので、経過が進んでから止める
      await expect(nowPanel(page)).toContainText(/経過 0:00:(0[2-9]|[1-5]\d)/);
      await nowPanel(page).getByRole('button', { name: '止める', exact: true }).click();
      await expect(nowPanel(page).getByRole('button', { name: '止める', exact: true })).toHaveCount(0);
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

/**
 * 字の行の切れ目が、語の途中に入っていないかを数える（#766 の 3 回目のレビュー）。
 * 要素の中の `<wbr>` が「語の切れ目」。隣り合う 2 字が別の行にあるのに、その間が切れ目でなければ「語の途中の折れ」。
 * ただし、ひと続きの語そのものが、置き場の幅より長いときは、どう描いても途中で折れる（最後の手段）ので数えない。
 * 語の幅は、その場で `white-space: nowrap` にして測る（折れた後は測れない）。
 */
export interface PhraseBreaks {
  /** 字数。 */
  readonly chars: number;
  /** 語の途中で折れた箇所（置き場の幅に収まる語なのに折れたもの）。 */
  readonly broken: readonly string[];
  /**
   * 「語が置き場より長いから」と免除した折れの箇所。**0 を期待する**（4 回目のレビュー: 語を 3 字以下に刻んだので、免除が働かない。
   * 前は「持ち帰りに」「（新しいタブ）」が置き場より長く、免除で緑のまま「持ち帰／りに」「タブ／）」と折れていた）。
   */
  readonly exempted: readonly string[];
  /** 最も長い語の幅（px）。 */
  readonly widestPhrase: number;
}

/** `el` の中の字（テキスト）と `<wbr>` を読み、語の途中の折れを数える。`avail` は置き場（折り返しの幅）の px。 */
export async function phraseBreaks(el: Locator, avail: number): Promise<PhraseBreaks> {
  return el.evaluate((root, available) => {
    const chars: { node: Text; offset: number }[] = [];
    const boundaries = new Set<number>();
    const walk = (n: Node): void => {
      for (const child of Array.from(n.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) {
          const text = child as Text;
          for (let i = 0; i < (text.textContent ?? '').length; i += 1) chars.push({ node: text, offset: i });
        } else if (child.nodeName === 'WBR') {
          boundaries.add(chars.length);
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          walk(child);
        }
      }
    };
    walk(root);
    const rect = (c: { node: Text; offset: number }): DOMRect => {
      const range = document.createRange();
      range.setStart(c.node, c.offset);
      range.setEnd(c.node, c.offset + 1);
      return range.getBoundingClientRect();
    };
    // 語（切れ目で区切った並び）ごとの、折り返さないときの幅
    const el0 = root as HTMLElement;
    const saved = el0.style.whiteSpace;
    el0.style.whiteSpace = 'nowrap';
    const starts = [0, ...[...boundaries].filter((b) => b > 0 && b < chars.length)];
    const widths: number[] = [];
    starts.forEach((s, k) => {
      const e = (starts[k + 1] ?? chars.length) - 1;
      widths.push(rect(chars[e]!).right - rect(chars[s]!).left);
    });
    el0.style.whiteSpace = saved;
    const phraseOf = (i: number): number => starts.filter((s) => s <= i).length - 1;
    const broken: string[] = [];
    const exempted: string[] = [];
    let prev: DOMRect | undefined;
    for (let i = 0; i < chars.length; i += 1) {
      const c = chars[i]!;
      const r = rect(c);
      if (r.width === 0) continue;
      if (prev !== undefined && r.left < prev.right - 0.5 && !boundaries.has(i)) {
        // 別の行へ移ったのに、切れ目でない
        const w = widths[phraseOf(i)] ?? 0;
        const at = `${(c.node.textContent ?? '').slice(Math.max(0, c.offset - 2), c.offset + 2)}（語の幅 ${String(Math.round(w))}px・置き場 ${String(Math.round(available))}px）`;
        if (w <= available + 0.5) broken.push(at);
        else exempted.push(at);
      }
      prev = r;
    }
    return { chars: chars.length, broken, exempted, widestPhrase: Math.max(...widths) };
  }, avail);
}
