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
import { logRegion } from './dice';

/**
 * 振りが止まる・ログの行が出るまでの余裕を含めた待ち（`2D6` は 2200ms・`5D6` は 2650ms。ダイスの spec の全部がこの 1 つを使う）。
 *
 * 転がりの終わりは、受け取った時刻からの経過（`performance.now()`）を間隔のタイマーで見て決まる（`use-dice-clock.ts`）。
 * 3D の舞台は Worker の OffscreenCanvas で描く（ADR 0044）ので、描画の同期待ちで主スレッドが止まらず、タイマーも遅れない
 * （#849 では主スレッドで描いていて、GPU が別の画面で詰まると 1 回に最長 17 秒止まり、止まるまで 9〜22 秒かかっていた。
 * Worker へ移した後は、主スレッドの停止を測って基準を満たした: ADR 0044 の影響）。
 * 主スレッドで描く道（`transferControlToOffscreen` が無い端末）を試す spec だけは、止まりの影響を受けうる。
 */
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
  /** 最後に届いたフレームを、いまの `options` で書き換えて画面へ送り直す（振らずに件数だけを替える） */
  resend(): void;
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
  const resend = (): void => {
    if (latest.raw === null || latest.send === null) throw new Error('まだダイスのフレームが届いていない（送り直せない）');
    latest.send(rewrite(latest.raw, options, revealed, true));
  };
  return {
    resend,
    revealGhost(id) {
      revealed.add(id);
      resend();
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

/** 札の待ちの表示（`apps/dice-web/src/copy-result.ts` の `PENDING_VALUE`） */
const PENDING_CARD_VALUE = '…';

/**
 * 数字の盤の札が「転がっている」（待ちの表示 `…`）で描かれた振りの持ち主の名前を、ページの中で記録しておく
 * （**ダイスを開く前に掛けること**。`addInitScript`）。
 *
 * 製品は、その画面が転がりを描いていなかった振りにはカットインを出さない（`apps/dice-web/src/result/cut-in-view.ts` の `nextCutIn`。
 * 再接続・途中参加・描き直しで既に止まっていた振りに出さないための設計）。負荷でページの主スレッドが転がりの間ずっと止まると、
 * 止まった後の振りだけが描かれ、設計どおりカットインは出ない。カットインを確かめる前に、その画面が転がりを描いたかをこれで見分ける。
 *
 * 見分けの根拠: 札の待ちの表示（`NumbersStage`）と `nextCutIn` は、同じ描画の同じ経過（`DiceRoom` の `since`）で「止まっていない」を判定する。
 * 3D の舞台でも、読み上げ用に数字の盤を重ねて描く（`DiceStage3D`）ので、どの舞台でも札がある。
 * 待ちの表示が数字へ書き換わる記録（`characterDataOldValue`）と、外された文字の節も見て、観測の前に書き換わった描画も拾う。
 *
 * 制限: 記録の鍵は振りでなく持ち主の名前なので、1 人が 1 回だけ振る試験向け。また接続が切れている間（`joined` が偽）に描いた転がりも「描いた」に数えるので、振りの間の切断は `trackDiceSockets` で見分けて外すこと（外さないと、製品が出さない回を誤って落としうる）。
 */
export async function recordRollingDrawn(page: Page): Promise<void> {
  await page.addInitScript((pending: string) => {
    const owners: string[] = [];
    (window as unknown as { __rollingDrawn: string[] }).__rollingDrawn = owners;
    const note = (node: Node | null): void => {
      const tray = (node instanceof Element ? node : node?.parentElement)?.closest('.dice-stage .dice-tray');
      const owner = tray?.querySelector('.dice-tray-owner')?.textContent ?? null;
      if (owner !== null && !owners.includes(owner)) owners.push(owner);
    };
    const scan = (records: MutationRecord[]): void => {
      for (const value of Array.from(document.querySelectorAll('.dice-stage .dice-card-value'))) if (value.textContent === pending) note(value);
      for (const record of records) {
        if (record.type === 'characterData' && record.oldValue === pending) note(record.target);
        if (record.type === 'childList' && record.target instanceof Element && record.target.matches('.dice-card-value')) {
          if (Array.from(record.removedNodes).some((removed) => removed.textContent === pending)) note(record.target);
        }
      }
    };
    document.addEventListener('DOMContentLoaded', () => {
      new MutationObserver(scan).observe(document.body, { childList: true, subtree: true, characterData: true, characterDataOldValue: true });
    });
  }, PENDING_CARD_VALUE);
}

/** その画面のダイスの WebSocket の開いた・閉じた回数（`trackDiceSockets` の返り値） */
export interface DiceSocketLog {
  opened: number;
  closed: number;
}

/**
 * その画面のダイスの WebSocket の開閉を数える（`page.on('websocket')`。**ダイスを開く前に掛けること**）。
 *
 * 製品の `nextCutIn` は、参加が外れている間（`joined` が偽。切断で下り、再接続の後の `room.joined` で戻る）は見張りを空にし、
 * その間に描いた転がりの振りにはカットインを出さない。`joined` を示す DOM は無い（接続の知らせの帯は ws の状態で決まり、入り直しの応答の前に消える）ので、
 * 試験の側で ws の閉じ・開き直しを数え、振りの間に切れた画面を見分ける。
 */
export function trackDiceSockets(page: Page): DiceSocketLog {
  const log: DiceSocketLog = { opened: 0, closed: 0 };
  page.on('websocket', (socket) => {
    if (!/\/ws\?.*\btool=dice\b/.test(socket.url())) return;
    log.opened += 1;
    socket.on('close', () => {
      log.closed += 1;
    });
  });
  return log;
}

/** その人の振りが、この画面で転がっている札として描かれたか（`recordRollingDrawn` が前提） */
export async function wasRollingDrawn(page: Page, owner: string): Promise<boolean> {
  return page.evaluate((name) => ((window as unknown as { __rollingDrawn?: string[] }).__rollingDrawn ?? []).includes(name), owner);
}

/**
 * 記録したカットインが 1 つも無いこと（`recordCutIns` が前提）。層は合図の描画の後の effect の `setTimeout` で出るので、
 * 先に 2 フレームとその後のタスクを待ってから読む（待たずに読むと、出る前に見て恒真になる）。
 */
export async function expectNoCutInRecorded(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0)))));
  const seen = await page.evaluate(() => (window as unknown as { __cutIns?: { title: string; sub: string }[] }).__cutIns ?? null);
  expect(seen, 'カットインの記録の仕組みが掛かっている').not.toBeNull();
  expect(seen, '転がりを描かなかった振りにはカットインを出さない').toEqual([]);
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

/** ログの行の「みんなに見せる」（直前の札にも同じ操作がある）。 */
export function revealButton(page: Page): Locator {
  return logRegion(page).getByRole('button', { name: 'みんなに見せる', exact: true });
}

/** 直前の札。 */
export function lastCard(page: Page): Locator {
  return page.getByRole('group', { name: '直前の結果', exact: true });
}

/** 「Markdown でコピー」。 */
export function copyButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Markdown でコピー', exact: true });
}

/** 「CSV で保存」。 */
export function csvButton(page: Page): Locator {
  return page.getByRole('button', { name: 'CSV で保存', exact: true });
}

/** ログの領域へ書いた位置が `scroll` イベントとして届くのを待つ上限 */
const SCROLL_EVENT_TIMEOUT_MS = 2000;

/**
 * ログの領域を、送れる範囲の割合（`ratio`）の位置へ送り、製品がその位置を受け取るまで待つ。
 *
 * `scroll` イベントはフレームが出るまで届かない。その前に React が描き直すと、錨（古い位置）で 0 へ戻される。
 * 書いた位置が `scroll` イベントとして届いた（製品が位置を受け取った）のを待ってから進む。
 * 位置が変わらなかったとき（既にその位置）はイベントが来ないので待たない。待ちは 2 秒で諦め、分かる文言で落とす。
 * イベントが届いても、製品の錨（`use-log-scroll.ts` の layout effect）が古い位置へ戻していることがある（戻した後も、待ち行列のイベントは届く）。
 * 届いたら位置が目標の近く（±2px）かを見て、離れていれば書き直して待ち直す。上限は全体で 2 秒
 */
export async function scrollLogTo(page: Page, ratio: number): Promise<void> {
  const scrolled = await logScroller(page).evaluate(
    (el, { limitMs, goal }) =>
      new Promise<string>((resolve) => {
        const target = (el.scrollHeight - el.clientHeight) * goal;
        const near = (): boolean => Math.abs(el.scrollTop - target) <= 2;
        let writes = 0;
        const finish = (result: string): void => {
          clearTimeout(timer);
          el.removeEventListener('scroll', onScroll);
          resolve(result);
        };
        const write = (): void => {
          const before = el.scrollTop;
          writes += 1;
          el.scrollTop = target;
          // 既にその位置なら、位置が変わらずイベントは来ない
          if (el.scrollTop === before && near()) finish('unchanged');
        };
        const onScroll = (): void => {
          if (near()) finish('scrolled');
          else write();
        };
        const timer = setTimeout(
          () => finish(`timeout: ${String(limitMs)}ms 以内に目標の位置に落ち着かない（目標 ${String(target)}・最後の scrollTop ${String(el.scrollTop)}・書いた回数 ${String(writes)}）`),
          limitMs,
        );
        el.addEventListener('scroll', onScroll);
        write();
      }),
    { limitMs: SCROLL_EVENT_TIMEOUT_MS, goal: ratio },
  );
  expect(scrolled, 'ログの領域を書いた位置へスクロールした（目標の近くで scroll イベントが届いた）').not.toMatch(/^timeout/);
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
