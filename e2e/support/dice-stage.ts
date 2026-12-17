/**
 * ダイスの 3D の舞台の補助（#725 の 3D の PR）。凍結した `support/dice.ts` は変えず、舞台に固有の選択子と測り方をここに足す。
 * 文言は `apps/dice-web/src/copy-stage.ts` の現物（既存の補助と同じく、画面の字を直接書く）。
 *
 * - **3D の塊の印**: `React.lazy` の先の塊（three・cannon-es を含む）にだけ載る文字列。ビルドした塊の現物（`apps/dice-web/dist/assets/DiceStage3D-*.js`）から
 *   選んだ（three は `THREE.WebGLRenderer` のエラー文、cannon-es は `ConvexPolyhedronRepresentation`）。入口の束・玄関・ほかの道具には載らない。
 * - 舞台の根は `.dice-stage3d`。canvas・盤の名前（`aria-hidden`）と、読み上げ用に視覚的に隠した数字の盤（`NumbersStage`）が入る。
 *   3D を描いていないとき（動きを減らす設定・WebGL2 なし・文脈の喪失・塊の失敗）は根が無く、数字の盤が見える形で出る。
 */
import { expect, type Locator, type Page, type Response } from '@playwright/test';

/** three の塊にだけ載る文字列（`THREE.WebGLRenderer` のエラー文） */
export const THREE_MARKER = 'THREE.WebGLRenderer';
/** cannon-es の塊にだけ載る文字列 */
export const CANNON_MARKER = 'ConvexPolyhedronRepresentation';
/** 3D の塊のファイル名（`vite` のハッシュ付き） */
export const STAGE_CHUNK = /\/assets\/DiceStage3D-[\w-]+\.js$/;

/** 数字の盤へ戻した理由の一言（`copy-stage.ts` の `FALLBACK_NOTES`） */
export const FALLBACK_NOTE = {
  webgl2: '3D で出せないため、数字だけで表示しています',
  contextLost: '3D 表示が止まってしまったため、数字だけで表示しています',
  importFailed: '3D 表示を読み込めなかったため、数字だけで表示しています',
} as const;

/** ダイスの見た目の選択のラベル */
export const QUALITY_LABEL = 'ダイスの見た目';

/** 舞台の根（3D を描いているときだけ在る）。 */
export function stageRoot(page: Page): Locator {
  return page.locator('.dice-stage3d');
}

/** 3D の canvas。 */
export function stageCanvas(page: Page): Locator {
  return page.locator('.dice-stage3d-canvas');
}

/** 3D の盤（canvas と盤の名前を含む箱）。 */
export function stageBoard(page: Page): Locator {
  return page.locator('.dice-stage3d-board');
}

/** 3D の盤の名前（区画の左上）。 */
export function stageNames(page: Page): Locator {
  return page.locator('.dice-stage3d-name');
}

/**
 * いま画面に見えている盤: 3D の盤の箱、または数字の盤（動きを減らす設定・3D を出せないとき）。
 * 3D のときの数字の盤は読み上げ用に視覚的に隠れている（1px に切ってある）ので、見える盤としては数えない。
 * 画面に収まるか・入力の隣に並ぶかは、この盤の箱で見る。
 */
export function visibleBoard(page: Page): Locator {
  return page.locator('.dice-stage-area > .dice-stage3d > .dice-stage3d-board, .dice-stage-area > .dice-stage');
}

/** ページの上端からの箱（スクロールしても比べられる）。 */
export interface PageBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** 段組みの 4 つの箱: 見える盤・盤の区画（盤と軽量版の切り替え）・手元（`.dice-rail`。#769 で、入力とログを 1 つの脇にまとめた）・式と「振る」（`.dice-form`）。 */
export interface LayoutBoxes {
  readonly board: PageBox;
  readonly area: PageBox;
  readonly rail: PageBox;
  readonly form: PageBox;
}

/** 段組みの 4 つの箱を、ページの上端からの位置で読む（無い区画があれば投げる）。 */
export async function layoutBoxes(page: Page): Promise<LayoutBoxes> {
  return page.evaluate(() => {
    const read = (selector: string): PageBox => {
      const element = document.querySelector(selector);
      if (element === null) throw new Error(`${selector} が無い`);
      const rect = element.getBoundingClientRect();
      return { left: rect.left + window.scrollX, top: rect.top + window.scrollY, right: rect.right + window.scrollX, bottom: rect.bottom + window.scrollY };
    };
    const boards = document.querySelectorAll('.dice-stage-area > .dice-stage3d > .dice-stage3d-board, .dice-stage-area > .dice-stage');
    if (boards.length !== 1) throw new Error(`見える盤が 1 つでない（${boards.length}）`);
    const board = boards[0] as Element;
    const rect = board.getBoundingClientRect();
    return {
      board: { left: rect.left + window.scrollX, top: rect.top + window.scrollY, right: rect.right + window.scrollX, bottom: rect.bottom + window.scrollY },
      area: read('.dice-stage-area'),
      rail: read('.dice-rail'),
      form: read('.dice-form'),
    };
  });
}

/** 2 つの箱の位置と大きさが同じ（`tolerance` px 以内）。`edges` で見る辺を絞れる（中身で高さが変わる箱は下端を外す）。 */
export function expectSameBox(
  actual: PageBox,
  expected: PageBox,
  label: string,
  tolerance = 0.5,
  edges: readonly (keyof PageBox)[] = ['left', 'top', 'right', 'bottom'],
): void {
  for (const edge of edges) {
    expect(Math.abs(actual[edge] - expected[edge]), `${label}: ${edge}（${actual[edge]} と ${expected[edge]}）`).toBeLessThanOrEqual(tolerance);
  }
}

/**
 * 広い幅（64rem 以上）の段組み: 盤が左・手元（脇）が右で横に並び（盤の右端 ≤ 脇の左端・上端がほぼ揃う・盤の区画と脇の下端が揃う）、
 * 式と「振る」は脇の下端にある。
 */
export function expectBoardBesideForm(boxes: LayoutBoxes, label: string): void {
  expect(boxes.board.right, `${label}: 盤の右端が手元の左端以下（横に並ぶ）`).toBeLessThanOrEqual(boxes.rail.left + 0.5);
  expect(Math.abs(boxes.board.top - boxes.rail.top), `${label}: 盤と手元の上端が揃う`).toBeLessThanOrEqual(2);
  expect(Math.abs(boxes.area.bottom - boxes.rail.bottom), `${label}: 盤の区画と手元の下端が揃う`).toBeLessThanOrEqual(1);
  expect(boxes.rail.bottom - boxes.form.bottom, `${label}: 式と「振る」は手元の下端にある`).toBeLessThanOrEqual(1);
}

/** まだ振られていない盤の文（`copy-result.ts` の `STAGE_EMPTY`）。 */
export const STAGE_EMPTY_TEXT = 'まだ振られていません';

/**
 * 「振る」を、画面に出ている位置のまま押す（ボタンの中心を実際のマウスで押す）。
 * `locator.click()` は、下端に留まる帯（`scroll-padding-block-end` を持つ）の中のボタンを「見えていない」と見てページをスクロールしてしまうので、
 * 積む幅の「ページの先頭のまま振る」場面では使わない。押した位置にボタンが無ければ（他の要素が覆っていれば）押せずに失敗する。
 */
export async function rollInPlace(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: '振る', exact: true });
  // `click()` の押せる状態の確かめ（有効・押す位置が覆われていない）を自分で行う（押した位置に他の要素があれば、押す前に失敗する）
  await expect(button).toBeEnabled();
  const box = await button.boundingBox();
  if (box === null) throw new Error('「振る」の箱が測れない');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const covered = await button.evaluate((element, point) => {
    const hit = document.elementFromPoint(point.x, point.y);
    return hit === null || !(hit === element || element.contains(hit));
  }, { x, y });
  expect(covered, '「振る」の中心が他の要素に覆われていない').toBe(false);
  await page.mouse.click(x, y);
}

/**
 * 時計を止めた（`page.clock.pauseAt`）画面で、要素を押す。止めた時計の上では `locator.click()` が固まる
 * （押せる状態か確かめる待ちが `requestAnimationFrame` を使うため）ので、その確かめを自分でして、本物のマウスで押す:
 * 有効であること・押す位置（要素の中心）が他の要素に覆われていないこと（`elementFromPoint` がその要素自身か中身に当たる）を
 * 見てから、中心を押す。`dispatchEvent('click')` は覆われていても有効でなくても効いてしまうので、使わない。
 */
export async function pressUnderFrozenClock(locator: Locator): Promise<void> {
  await expect(locator).toBeEnabled();
  await locator.evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'center' }));
  const box = await locator.boundingBox();
  if (box === null) throw new Error('押す要素の箱が測れない');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const covered = await locator.evaluate((element, point) => {
    const hit = document.elementFromPoint(point.x, point.y);
    return hit === null || !(hit === element || element.contains(hit));
  }, { x, y });
  expect(covered, '押す位置が他の要素に覆われていない').toBe(false);
  await locator.page().mouse.click(x, y);
}

/** まだ振られていない 3D の盤: 床と縁の箱（`--empty`）が盤で、その中に飾りの文が見える（読み上げは隠した数字の盤が持つ）。 */
export async function expectEmptyBoard3d(page: Page): Promise<void> {
  const board = stageBoard(page);
  await expect(board).toHaveClass(/dice-stage3d-board--empty/);
  const note = page.locator('.dice-stage3d-empty');
  await expect(note).toBeVisible();
  await expect(note).toHaveText(STAGE_EMPTY_TEXT);
  await expect(note).toHaveAttribute('aria-hidden', 'true');
  // 床（地の色）と縁（枠）がある（箱が背景に溶けて、何も無い空白に見えない）
  const paint = await board.evaluate((element) => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, border: Number.parseFloat(style.borderTopWidth) };
  });
  expect(paint.background, '床の色がある').not.toBe('rgba(0, 0, 0, 0)');
  expect(paint.border, '縁がある').toBeGreaterThan(0);
  const [boardBox, noteBox] = await Promise.all([board.boundingBox(), note.boundingBox()]);
  if (boardBox === null || noteBox === null) throw new Error('空の盤か文の箱が測れない');
  expect(noteBox.x, '文は盤の中（左）').toBeGreaterThanOrEqual(boardBox.x);
  expect(noteBox.x + noteBox.width, '文は盤の中（右）').toBeLessThanOrEqual(boardBox.x + boardBox.width);
  expect(noteBox.y, '文は盤の中（上）').toBeGreaterThanOrEqual(boardBox.y);
  expect(noteBox.y + noteBox.height, '文は盤の中（下）').toBeLessThanOrEqual(boardBox.y + boardBox.height);
}

/** 数字の盤（名前「ダイスの数字」の region。3D のときは視覚的に隠れ、読み上げが読む）。 */
export function numbersRegion(page: Page): Locator {
  return page.getByRole('region', { name: 'ダイスの数字', exact: true });
}

/** 数字の盤の、ダイスごとの数字（止まるまでは待ちの表示）。 */
export function numbersValues(page: Page): Locator {
  return numbersRegion(page).locator('.dice-card-value');
}

/** ダイスの見た目の選択（`select`。ふつう・クリスタル・軽い。3D を描いているときだけ在る）。 */
export function qualityToggle(page: Page): Locator {
  return page.getByLabel(QUALITY_LABEL, { exact: true });
}

/** 数字へ戻した理由の一言。 */
export function fallbackNote(page: Page, text: string): Locator {
  return page.getByText(text, { exact: true });
}

/** 3D の塊を読み、描画器を作るまでの余裕（全件を並列で流すと、ソフトウェア描画の WebGL 文脈の用意が遅れる） */
const STAGE_READY_TIMEOUT_MS = 20_000;

/** 3D の舞台が出ている（canvas が見え、根がちょうど 1 つ）。 */
export async function expectStage3d(page: Page): Promise<void> {
  await expect(stageRoot(page)).toHaveCount(1, { timeout: STAGE_READY_TIMEOUT_MS });
  await expect(stageCanvas(page)).toBeVisible({ timeout: STAGE_READY_TIMEOUT_MS });
  await expect(stageCanvas(page)).toHaveCount(1);
}

/** 数字の盤だけが出ている（3D の根も canvas も無く、数字の盤が見える・視覚的に隠れていない）。 */
export async function expectNumbersOnly(page: Page): Promise<void> {
  await expect(numbersRegion(page)).toBeVisible();
  await expect(stageRoot(page)).toHaveCount(0);
  await expect(stageCanvas(page)).toHaveCount(0);
}

/** 振りが止まった後、数字の盤の数字が `values`（ログの行の出目）と同じ並びで出ている。 */
export async function expectNumbersValues(page: Page, values: readonly number[]): Promise<void> {
  await expect(numbersValues(page)).toHaveText(values.map(String));
}

/**
 * 盤の絵（canvas と名前）を撮る。
 *
 * `locator.screenshot()` は撮る前に「箱が安定するまで」ページの `requestAnimationFrame` を待つので、ページの時計を止めた場面
 * （`page.clock.pauseAt`）で固まる。盤を画面の中央へ送り、箱を測って、その範囲を `page.screenshot` で撮る（待つものが無い）。
 */
export async function shootBoard(page: Page): Promise<Buffer> {
  const board = stageBoard(page);
  await board.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const box = await board.boundingBox();
  if (box === null) throw new Error('盤の箱が測れない');
  return page.screenshot({ clip: box });
}

/**
 * 止まった後、`holdMs` のあいだ撮り続けて、全部が最初の 1 枚とバイトで同じこと（U6: 止まった後に見た目を変えない）。
 * 固定の待ちでなく、撮る処理そのものが時間を使う。**最低 3 枚**かつ `holdMs` 以上かけて撮る。
 */
export async function expectBoardStill(page: Page, holdMs: number): Promise<void> {
  const first = await shootBoard(page);
  const startedAt = performance.now();
  let samples = 1;
  while (performance.now() - startedAt < holdMs || samples < 3) {
    const next = await shootBoard(page);
    expect(next.equals(first), `止まった後の盤の絵が変わった（${samples} 枚目）`).toBe(true);
    samples += 1;
  }
}

/** 届いた js を集める。本文は届いたときに読み始める（あとから `markedUrls` で印を探す）。 */
export interface ScriptWatcher {
  /** 届いた js の URL（届いた順） */
  readonly urls: readonly string[];
  /** 本文に three か cannon-es の印を含む js の URL */
  markedUrls(): Promise<readonly string[]>;
}

/** `page` の js の応答を集める。**最初の `goto` より前に呼ぶ。** */
export function watchScripts(page: Page): ScriptWatcher {
  const entries: { readonly url: string; readonly text: Promise<string> }[] = [];
  page.on('response', (response: Response) => {
    const url = response.url();
    if (!new URL(url).pathname.endsWith('.js')) return;
    const text = response.text();
    // 読めなかったときの例外は、あとで `markedUrls` が待つときに出す（ここで未処理にしない）
    text.catch(() => undefined);
    entries.push({ url, text });
  });
  return {
    get urls() {
      return entries.map((entry) => entry.url);
    },
    async markedUrls() {
      const marked: string[] = [];
      for (const entry of entries) {
        const body = await entry.text;
        if (body.includes(THREE_MARKER) || body.includes(CANNON_MARKER)) marked.push(entry.url);
      }
      return marked;
    },
  };
}

/**
 * ページが作った WebGL2 の文脈を全部覚える（**最初の `goto` より前に呼ぶ**）。覚えた文脈は手放されないので、
 * 描画器の後片付けが文脈を失わせたかを、ブラウザの GC に頼らず `liveWebglContexts` で数えられる。
 */
export async function trackWebglContexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = new Set<WebGL2RenderingContext>();
    (window as unknown as { __trackedGl: Set<WebGL2RenderingContext> }).__trackedGl = seen;
    const original = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, ...args: unknown[]) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      const context = original.call(this, type, ...rest);
      if (type === 'webgl2' && context !== null) seen.add(context as WebGL2RenderingContext);
      return context;
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
}

/** 覚えた WebGL2 の文脈のうち、まだ失われていない数と、覚えた総数。 */
export async function liveWebglContexts(page: Page): Promise<{ readonly live: number; readonly total: number }> {
  return page.evaluate(() => {
    const seen = (window as unknown as { __trackedGl: Set<WebGL2RenderingContext> }).__trackedGl;
    const all = [...seen];
    return { live: all.filter((context) => !context.isContextLost()).length, total: all.length };
  });
}

/** 盤の名前が、盤の中のどの区画（`slot`）に置かれているか（左上を 0。single は 0・pair は左右・quad は 2×2）。 */
export async function slotOfName(page: Page, owner: string): Promise<number> {
  const name = stageNames(page).filter({ hasText: owner });
  await expect(name).toHaveCount(1);
  const [nameBox, boardBox] = await Promise.all([name.boundingBox(), stageBoard(page).boundingBox()]);
  if (nameBox === null || boardBox === null) throw new Error(`盤の名前か盤の箱が測れない: ${owner}`);
  const column = nameBox.x - boardBox.x < boardBox.width / 2 ? 0 : 1;
  const row = nameBox.y - boardBox.y < boardBox.height / 2 ? 0 : 1;
  const layout = await stageRoot(page).getAttribute('data-layout');
  if (layout === 'single') return 0;
  if (layout === 'pair') return column;
  return row * 2 + column;
}

/** 数字の盤の `data-slot`（名前が `owner` の盤）。 */
export async function numbersSlotOf(page: Page, owner: string): Promise<number> {
  const group = numbersRegion(page).getByRole('group', { name: owner, exact: true });
  await expect(group).toHaveCount(1);
  return Number(await group.getAttribute('data-slot'));
}

/** 3D の舞台の DOM から読んだ 1 要素。 */
interface DumpedElement {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly texts: readonly string[];
}

/** 舞台の根の下の全要素の、属性と直下の字。 */
async function dumpStage(page: Page): Promise<readonly DumpedElement[]> {
  return stageRoot(page).evaluate((root): DumpedElement[] =>
    [root, ...Array.from(root.querySelectorAll('*'))].map((el) => ({
      tag: el.tagName,
      attrs: Object.fromEntries(Array.from(el.attributes).map((a) => [a.name, a.value])),
      texts: Array.from(el.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => (node.textContent ?? '').trim())
        .filter((text) => text !== ''),
    })),
  );
}

/** 舞台の DOM に出てよい属性の名前。ここに無い属性（`data-value` など）が付いたら赤になる。 */
const ALLOWED_ATTRIBUTES = new Set(['class', 'style', 'aria-hidden', 'aria-label', 'role', 'width', 'height', 'data-layout', 'data-slot', 'data-color', 'data-engine', 'data-quality']);

/**
 * 他人が伏せた振りの 3D の舞台の DOM（属性と字）に、出目が出ていない。
 *
 * - 属性の名前は許可の一覧の中だけ。`style` は区画の位置（`left`・`top`）だけ。`aria-label` は盤の持ち主の名前か数字の盤の名前だけ
 * - 字は、盤の持ち主の名前・「？」・ダイスの種類（`D6 ルビー`）のどれか。**数字の盤の数字は「？」だけ**で、ほかの数字（出目）が字として無い
 * - 呼び出し側が先に、盤が在る（`expectStage3d`）・数字の盤が「？」を出していることを固定する（無いものを数えて恒真にしない）
 */
export async function expectStageDomHidesValues(page: Page, owners: readonly string[]): Promise<void> {
  const dumped = await dumpStage(page);
  expect(dumped.length, '舞台の DOM が空（恒真にしない）').toBeGreaterThan(8);
  const labels = new Set<string>([...owners, 'ダイスの数字']);
  for (const el of dumped) {
    for (const [name, value] of Object.entries(el.attrs)) {
      expect(ALLOWED_ATTRIBUTES.has(name), `舞台の DOM に許可の無い属性 ${el.tag}[${name}=${value}]`).toBe(true);
      if (name === 'style') expect(value, `style は区画の位置だけ（${el.tag}）`).toMatch(/^left: [\d.]+px; top: [\d.]+px;$/);
      if (name === 'data-quality') expect(value, `data-quality は見た目の名前だけ（${el.tag}）`).toMatch(/^(standard|crystal|lite)$/);
      if (name === 'aria-label') expect(labels.has(value), `aria-label が持ち主の名前でも数字の盤の名前でもない: ${value}`).toBe(true);
    }
    for (const text of el.texts) {
      const known = owners.includes(text) || text === '？' || /^D\d+ [^\d]+$/.test(text);
      expect(known, `舞台の DOM に出目かもしれない字: ${JSON.stringify(text)}（${el.tag}）`).toBe(true);
    }
  }
}
