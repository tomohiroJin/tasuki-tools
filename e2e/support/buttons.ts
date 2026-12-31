/**
 * ボタンと操作の並びを測る補助（#316 PR 2・設計正本 D4〜D6・E6〜E8）。
 * `buttons.spec.ts`・`buttons-timer.spec.ts`・`buttons-checkin-roulette.spec.ts` が使う（#723 で spec から移した）。
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { expectScreenAcrossWidths } from './a11y';

/**
 * 画面固有の理由で `.ui-button` を持たない `<button>` の許可一覧（クラスの選択子）。
 * - `.card`: poker の手札（札の形をした投票の選択肢。ボタンの形ではない）
 * - `.topic-tab`: お題ツールのタブ（読む面と、書く・一覧の切り替え。どちらも `role="tab"`）
 * - `.tab`: timer のセッション／ルームのタブ（`role="tab"`）
 * - `.roster-panel-mini-button`: timer の名簿の行の小さな操作（見た目を保ち、当たりだけ 44px に広げる）
 * - `.notify-hint-close`・`.notify-settings-trigger`: timer の通知のヒントの閉じる・ステータスの「通知」（ボタンの形をしない操作）
 * - `.session-config-interval`: timer の交代間隔の選択肢（排他の選択肢の札。ボタンの形をした操作ではない）
 * - `.notify-settings-switch-on`・`.notify-settings-switch-off`: timer の通知の ON/OFF（`role="switch"` のスイッチ）
 * - `.notify-settings-preview`: timer の通知音の「試聴」（設定の行の中の小さな文字の操作で、画面の操作の並びに入らない）
 * - `.hand-card`: Check-in Cards の手札（札の形をした選択肢。poker の `.card` と同じ）
 * - `.seg-button`: Check-in Cards の切り替え（側・公開の仕方。排他の選択肢）
 * - `.method-option`: Check-in Cards のやり方の選択肢（扇の上・題と説明の下の縦の札。各側 14 枚が小見出しをまたいで同じ幅・同じ高さで並ぶ操作。小見出しの行のランダムは `.ui-button`）
 * - `.roulette-regulars-pick`: ルーレットの「いつものメンツ」の札（名前と人数を 1 つの帯に載せる、一覧の行の形の操作。大きさと重なりは当たりの測りが見る）
 * - `.dice-log-scope-option`: ダイスのログの「全員 / 自分」（1 つの枠の中の切り替え。書き出しの `.ui-button` と見分けるため部品の形にしない・#910）
 * - `.dice-pattern-card`: ダイスの保存したパターンの札（名前と式を載せ、押すと振る札の形の操作。大きさと重なりは当たりの測りが見る。`expectScreenAcrossWidths` は素の `button` も測る）
 */
export const BARE_ALLOWED = [
  '.card', '.topic-tab', '.tab', '.roster-panel-mini-button', '.notify-hint-close', '.notify-settings-trigger',
  '.session-config-interval', '.notify-settings-switch-on', '.notify-settings-switch-off', '.notify-settings-preview',
  '.hand-card', '.seg-button', '.method-option',
  '.roulette-regulars-pick', '.dice-pattern-card', '.dice-log-scope-option',
];

/** 画面に描かれた（箱を持つ）ボタンを集め、素のもの・並びごとの主・当たりを返す。 */
export async function scanButtons(page: Page, hitScope = 'body') {
  return page.evaluate(([allowed, scope]) => {
    const visible = (el: Element) => el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0;
    const name = (el: Element) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 24);

    const bare = Array.from(document.querySelectorAll('button'))
      .filter((b) => !b.classList.contains('ui-button') && !allowed.some((sel) => b.matches(sel)))
      .map((b) => `${name(b)}（class="${b.className}"）`);

    const isPrimary = (el: Element) => !el.classList.contains('ui-button--secondary') && !el.classList.contains('ui-button--quiet') && !el.classList.contains('ui-button--danger');
    const groups = Array.from(document.querySelectorAll('.ui-actions')).map((group) => {
      // 入れ子の並び（timer は確認ダイアログを「終える区画」の DOM の中に描く）のボタンは、内側の並びだけに数える
      const buttons = Array.from(group.querySelectorAll('.ui-button')).filter((b) => b.closest('.ui-actions') === group);
      const primaries = buttons.filter(isPrimary);
      const last = buttons[buttons.length - 1];
      return {
        names: buttons.map(name),
        primaries: primaries.map(name),
        primaryIsLast: primaries.length === 0 || primaries[0] === last,
      };
    });

    // 当たり: 見た目の箱。::before が絶対配置なら、その広がりを含める（--sm の上下 +4px）
    const hits = Array.from(document.querySelectorAll(`${scope} .ui-button`))
      .filter(visible)
      .map((el) => {
        const r = el.getBoundingClientRect();
        const rect = { left: r.left, top: r.top, width: r.width, height: r.height };
        const pseudo = getComputedStyle(el, '::before');
        if (pseudo.content !== 'none' && pseudo.position === 'absolute') {
          const cs = getComputedStyle(el);
          rect.left = r.left + parseFloat(cs.borderLeftWidth) + parseFloat(pseudo.left);
          rect.top = r.top + parseFloat(cs.borderTopWidth) + parseFloat(pseudo.top);
          rect.width = parseFloat(pseudo.width);
          rect.height = parseFloat(pseudo.height);
        }
        return { name: name(el), rect };
      });

    return { bare, groups, hits, uiButtons: document.querySelectorAll('.ui-button').length };
  }, [BARE_ALLOWED, hitScope] as const);
}

/** E6・E7: 素のボタンが無く、並びごとの主が 1 つ以下で最後にある。`minButtons` は測ったボタンの数の下限。 */
export async function expectButtonContract(page: Page, label: string, minButtons: number): Promise<void> {
  const scan = await scanButtons(page);
  expect(scan.uiButtons, `${label}: 部品のボタンが少ない（測る対象が描かれる前に測っていないか）`).toBeGreaterThanOrEqual(minButtons);
  expect(scan.bare, `${label}: 部品も許可もない素のボタン`).toEqual([]);
  for (const g of scan.groups) {
    expect(g.primaries.length, `${label}: 並び（${g.names.join(' / ')}）の主が 2 つ以上: ${g.primaries.join(' / ')}`).toBeLessThanOrEqual(1);
    expect(g.primaryIsLast, `${label}: 並び（${g.names.join(' / ')}）の主が最後にない`).toBe(true);
  }
}

export interface ScreenOptions {
  /** 当たりを測る操作の数の下限（既定は `minButtons`）。操作は部品のボタンのほかにタブ・リンク・名簿の小さな操作などを含む */
  minTargets?: number;
  /** 当たりを測る範囲。モーダルの確認ダイアログやポップオーバーは背景の画面の上に重なるので、その中だけで測る */
  scope?: string;
}

/** E6・E7 を今の幅で、E4・E5（当たり・字の折れ・横の溢れ）を 4 つの幅で見る。 */
export async function expectScreen(page: Page, label: string, minButtons: number, options: ScreenOptions = {}): Promise<void> {
  await expectButtonContract(page, label, minButtons);
  await expectScreenAcrossWidths(page, label, options.minTargets ?? minButtons, options.scope);
}

/** 帯の箱と、帯の外にある中身の最下端、画面の高さ・スクロール位置を測る。 */
export async function measureDock(dock: Locator) {
  return dock.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const parent = el.parentElement!;
    let contentBottom = -Infinity;
    for (const other of Array.from(parent.querySelectorAll('*'))) {
      if (el.contains(other) || other === el) continue;
      const o = other.getBoundingClientRect();
      if (o.width > 0 && o.height > 0) contentBottom = Math.max(contentBottom, o.bottom);
    }
    return { top: r.top, bottom: r.bottom, contentBottom, position: getComputedStyle(el).position, viewport: innerHeight };
  });
}

export async function scrollToBottom(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
}

/** 40rem 未満: 先頭では画面の下端に接し、最下部では中身の下に出る。 */
export async function expectDockPinned(page: Page, dock: Locator, label: string, anchor?: Locator): Promise<void> {
  // 帯は自分の親の範囲の中でだけ留まる。親が画面の下にあるなら、まず親の頭を画面に入れる
  if (anchor === undefined) await page.evaluate(() => window.scrollTo(0, 0));
  else await anchor.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const top = await measureDock(dock);
  expect(top.position, `${label}: 帯が sticky でない`).toBe('sticky');
  expect(top.bottom, `${label}: 先頭で帯が画面の下端に接していない`).toBeCloseTo(top.viewport, 0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), `${label}: ページが画面より短く、留まる様子を測れない`).toBe(true);

  await scrollToBottom(page);
  const end = await measureDock(dock);
  expect(end.contentBottom, `${label}: 最下部で中身が帯に隠れる`).toBeLessThanOrEqual(end.top + 0.5);
  expect(end.bottom, `${label}: 最下部で帯が画面から出ている`).toBeLessThanOrEqual(end.viewport + 0.5);
}

/**
 * 帯が Tab で辿った先を隠さない（WCAG 2.4.11）。先頭から Tab で `name` のボタンまで進み、帯と重ならないことを見る。
 * 手札の最後の札は帯のすぐ上に来るので、`scroll-padding` が無いと帯の下に丸ごと隠れる（実測 69px 中 69px）。
 */
export async function expectFocusNotHiddenByDock(page: Page, dock: Locator, name: string, label: string): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('body').focus();
  let reached = false;
  for (let i = 0; i < 60 && !reached; i += 1) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate((n) => document.activeElement?.textContent?.trim() === n, name);
  }
  expect(reached, `${label}: Tab で「${name}」に届かない`).toBe(true);
  const focused = await page.evaluate(() => document.activeElement!.getBoundingClientRect().bottom);
  const { top } = await measureDock(dock);
  expect(focused, `${label}: Tab で辿った「${name}」が帯の下に隠れる`).toBeLessThanOrEqual(top + 0.5);
}

// 幅の広い字を 30 字、切れ目なしで並べる（名簿の名前が `overflow-wrap` で折れないと 22rem の脇から溢れる）
export const LONG_NAME = 'W'.repeat(30);
