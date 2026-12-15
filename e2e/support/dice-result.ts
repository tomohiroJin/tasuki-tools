/**
 * ダイスの「結果」の画面（盤の区画・カットイン・ログのスクロールと公開・出力）を確かめる補助（#725）。
 * `support/dice.ts` は凍結で変えない。足す補助はここ。
 *
 * **サーバーの乱数では出目を選べない**（当たりの振りは出たり出なかったりする）。そこで**各画面の WebSocket を
 * 実サーバーへ中継し、届いた `dice` フレームの値・件数だけを書き換える**（`page.routeWebSocket`。
 * `roulette-motions.spec.ts`・`notices-a11y.spec.ts` と同じ形で、製品コードにテスト用の経路は作らない・サーバーに口を足さない）。
 * 書き換えるのは次の 2 つだけ。
 *
 * - `maxDoubles`: 伏せていない 2D6 の出目を 6・6（合計 12）にする（「全部最大」のカットインと印を確実に出す）
 * - `padTo`: 本物の振りの前に、止まった作り物の振り（名前「ゲスト」）を足して、ログの件数をその数に保つ
 *   （本物の振りが増えたら、いちばん古い作り物から落とす。サーバーの上限と同じ頭打ちの形）。
 *   作り物は 5 件に 1 件が「ふせた未公開の振り」（出目・合計が無い）で、`revealGhost` で公開に書き換えられる
 *
 * **書き換えるフレームを使う検査は本番へ流さない**（タグを付けない。`e2e/tests/spec-tags.test.ts`）。
 * 中継は、ダイスを開く前（`createRoomAndOpenDice`・`joinRoomAndOpenDice` の前）に掛ける（掛ける前に張られた接続は掴めない）。
 */
import { expect, type Locator, type Page } from '@playwright/test';

/** 転がりが止まるまでの余裕を含めた待ち（`2D6` は 2200ms）。 */
export const SETTLE_TIMEOUT_MS = 10_000;

/** 作り物の振りで、ふせた未公開にするものの間隔（添字がこの数で割り切れるもの） */
const GHOST_HIDDEN_EVERY = 5;
const GHOST_DURATION_MS = 2200;

export interface DiceRelayOptions {
  /** 伏せていない 2D6 の出目を 6・6 に書き換える */
  readonly maxDoubles?: boolean;
  /** ログの件数をこの数に保つ（本物の振りの前に、止まった作り物の振りを足す） */
  readonly padTo?: number;
}

export interface DiceRelay {
  /** 作り物の振り（`ghost-<添字>`）を公開に書き換え、最後に届いたフレームを書き換えて画面へ送り直す */
  revealGhost(id: string): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 作り物の 1 回の振り。ふせた未公開は出目・合計がキーごと無い（サーバーの投影と同じ形） */
function ghostRoll(index: number, revealed: ReadonlySet<string>): Record<string, unknown> {
  const id = `ghost-${index}`;
  const secret = index % GHOST_HIDDEN_EVERY === 0;
  const open = !secret || revealed.has(id);
  const base = {
    id,
    by: { id: 'ghost', name: 'ゲスト' },
    expr: '2D6',
    modifier: 0,
    secret,
    revealed: secret && open,
    durationMs: GHOST_DURATION_MS,
    elapsedMs: GHOST_DURATION_MS,
  };
  return open
    ? {
        ...base,
        dice: [
          { sides: 6, color: 'ruby', value: 3 },
          { sides: 6, color: 'ruby', value: 4 },
        ],
        total: 7,
      }
    : { ...base, dice: [{ sides: 6, color: 'ruby' }, { sides: 6, color: 'ruby' }] };
}

/** `dice` フレームを書き換える。ほかのフレーム・JSON でないものはそのまま。`settleAll` は送り直しで、本物の振りも止まったものとして送る */
function rewrite(message: string, options: DiceRelayOptions, revealed: ReadonlySet<string>, settleAll: boolean): string {
  let frame: unknown;
  try {
    frame = JSON.parse(message);
  } catch {
    return message;
  }
  if (!isRecord(frame) || frame['type'] !== 'dice' || !isRecord(frame['state'])) return message;
  const state = frame['state'];
  const rolls = state['rolls'];
  if (!Array.isArray(rolls)) return message;
  const real = rolls.filter(isRecord).map((roll) => {
    const next = { ...roll };
    if (settleAll && typeof next['durationMs'] === 'number') next['elapsedMs'] = next['durationMs'];
    const dice = next['dice'];
    if (options.maxDoubles === true && next['expr'] === '2D6' && next['secret'] === false && Array.isArray(dice) && dice.length === 2) {
      next['dice'] = dice.map((die) => (isRecord(die) ? { ...die, value: 6 } : die));
      next['total'] = 12 + (typeof next['modifier'] === 'number' ? next['modifier'] : 0);
    }
    return next;
  });
  const padTo = options.padTo ?? 0;
  const ghostCount = Math.max(0, padTo - real.length);
  // 本物の振りが増えるたびに、いちばん古い作り物から落とす（残る作り物の id は変わらない）
  const ghosts = Array.from({ length: ghostCount }, (_, offset) => ghostRoll(padTo - ghostCount + offset, revealed));
  return JSON.stringify({ ...frame, state: { ...state, rolls: [...ghosts, ...real] } });
}

/** そのページのダイスの WebSocket を実サーバーへ中継し、サーバーからの `dice` フレームを書き換える。**ダイスを開く前に掛けること** */
export async function relayDice(page: Page, options: DiceRelayOptions = {}): Promise<DiceRelay> {
  const revealed = new Set<string>();
  const latest: { raw: string | null; send: ((message: string) => void) | null } = { raw: null, send: null };
  await page.routeWebSocket(/\/ws\?.*\btool=dice\b/, (ws) => {
    const server = ws.connectToServer();
    latest.send = (message) => ws.send(message);
    ws.onMessage((message) => server.send(message));
    server.onMessage((message) => {
      if (typeof message !== 'string') {
        ws.send(message);
        return;
      }
      if (message.includes('"type":"dice"')) latest.raw = message;
      ws.send(rewrite(message, options, revealed, false));
    });
  });
  return {
    revealGhost(id) {
      revealed.add(id);
      if (latest.raw === null || latest.send === null) throw new Error('まだダイスのフレームが届いていない（送り直せない）');
      latest.send(rewrite(latest.raw, options, revealed, true));
    },
  };
}

/** 画面全体のカットインの層（body 直下）。題の字で絞る（層は `aria-hidden` なので css で引く） */
export function cutIn(page: Page, title: string): Locator {
  return page.locator('body > .ui-cutin').filter({ has: page.locator('.ui-cutin-title', { hasText: title }) });
}

/**
 * カットインの層が出た瞬間の題と添え書きを、ページの中で記録しておく（**ダイスを開く前に掛けること**。`addInitScript`）。
 * 層は 1.8 秒しか出ず、負荷でページの主スレッドが数秒止まると、試験の問い合わせは層が消えた後に届く。
 * 「見えている間に読む」のでなく「出たときに書き留めた記録を読む」ことで、読む時刻に依らず確かめられる。
 */
export async function recordCutIns(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: { title: string; sub: string }[] = [];
    (window as unknown as { __cutIns: typeof seen }).__cutIns = seen;
    const scan = (): void => {
      for (const layer of Array.from(document.querySelectorAll('body > .ui-cutin'))) {
        const title = layer.querySelector('.ui-cutin-title')?.textContent ?? '';
        const sub = layer.querySelector('.ui-cutin-sub')?.textContent ?? '';
        const last = seen[seen.length - 1];
        // 同じ層の描き直しで同じ記録を重ねない（題と添え書きが変わったときだけ足す）
        if (last === undefined || last.title !== title || last.sub !== sub) seen.push({ title, sub });
      }
    };
    document.addEventListener('DOMContentLoaded', () => {
      new MutationObserver(scan).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
  });
}

/** 記録したカットインのうち、題と添え書きが**同じ層で**そろっているものが出たこと（`recordCutIns` が前提）。 */
export async function expectCutInRecorded(page: Page, title: string, sub: string): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          ([t, s]) => ((window as unknown as { __cutIns?: { title: string; sub: string }[] }).__cutIns ?? []).some((r) => r.title.includes(t ?? '') && r.sub === s),
          [title, sub],
        ),
      { message: `カットイン「${title}」（${sub}）が出た記録`, timeout: SETTLE_TIMEOUT_MS },
    )
    .toBe(true);
}

/** どのカットインの層でも */
export function anyCutIn(page: Page): Locator {
  return page.locator('body > .ui-cutin');
}

/** ログのスクロールする領域（名前「ログの一覧」）。 */
export function logScroller(page: Page): Locator {
  return page.getByRole('region', { name: 'ログの一覧', exact: true });
}

/** 盤（数字の盤）。 */
export function stage(page: Page): Locator {
  return page.getByRole('region', { name: 'ダイスの数字', exact: true });
}

/** 盤の 1 つ 1 つ（人ごとの区画）。 */
export function trays(page: Page): Locator {
  return stage(page).locator('.dice-tray');
}

/** 「みんなに見せる」。 */
export function revealButton(page: Page): Locator {
  return page.getByRole('button', { name: 'みんなに見せる', exact: true });
}

/** 「Markdown でコピー」。 */
export function copyButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Markdown でコピー', exact: true });
}

/** 「CSV で保存」。 */
export function csvButton(page: Page): Locator {
  return page.getByRole('button', { name: 'CSV で保存', exact: true });
}

/** ログの行の id（`data-roll`）の並び（新しい順）。 */
export async function entryIds(page: Page): Promise<string[]> {
  return page.locator('.dice-entry').evaluateAll((els) => els.map((el) => el.getAttribute('data-roll') ?? ''));
}

/** 領域の上端から見えている先頭の行の id と、その行の画面の上の位置（px）。読んでいる位置の目印にする */
export async function firstVisibleEntry(page: Page): Promise<{ id: string; top: number }> {
  return logScroller(page).evaluate((region) => {
    const top = region.getBoundingClientRect().top;
    for (const el of Array.from(region.querySelectorAll('.dice-entry'))) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom > top + 1) return { id: el.getAttribute('data-roll') ?? '', top: rect.top };
    }
    throw new Error('領域の中に見えている行が無い');
  });
}

/** 行の画面の上の位置（px）。無ければ投げる（目印の行が消えていないことの確認を兼ねる） */
export async function entryTop(page: Page, id: string): Promise<number> {
  const entry = page.locator(`.dice-entry[data-roll="${id}"]`);
  await expect(entry, `目印の行 ${id} が残っている`).toHaveCount(1);
  return entry.evaluate((el) => el.getBoundingClientRect().top);
}
