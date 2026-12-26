/**
 * 進行タイマー（#429 Task 4.3）。
 *
 * - `@core` — 全員の画面で同じステップを進めること。**本番に進行タイマーが入った後の `pnpm e2e:prod` が見る前提**で、
 *   配布の前の本番に当てると落ちる（`/agenda/` がまだ無い。`deploy/agenda/NOTES.md`）。
 *   タグは describe のタイトルの先頭に置く（`e2e/tests/spec-tags.test.ts`）。
 *
 * **本番に当てる `@core` がルームを作るのは 1 本だけ**（本番のルーム枠は 100 のまま。ルームの増分は +1）。
 * 末尾の Markdown コピー（#676）は `@core` ではなく、本番には当てない。
 * 時間切れ（サンプルの最短は 1 分）は待たない。実時間の待ちは `apps/tasuki-sync` の偽の時計の検査が持つ。
 */
import { watchConsole } from '../fixtures/console';
import { expect, test } from '../fixtures/test';
import { parseFrames, watchSentFrames, type FrameLog } from '../support/ws-frames';
import {
  dialDrift,
  dialName,
  joinAgendaTool,
  loadSampleAndStart,
  loadSampleThenClearDraft,
  openAgendaTool,
  parseDriftMinutes,
  setRoundsAndStart,
} from '../support/agenda';

const NAME_A = 'e2e-agenda-a';
const NAME_B = 'e2e-agenda-b';

/** 描画の枠を数フレーム回し、遅れて届く更新（不正な飛び越し）を拾う余地を作る。固定時間の待ちではない。 */
async function settleFrames(...pages: import('@playwright/test').Page[]): Promise<void> {
  for (const p of pages) {
    await p.evaluate(
      () =>
        new Promise<void>((resolve) => {
          let n = 0;
          const tick = (): void => {
            n += 1;
            if (n >= 30) resolve();
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
    );
  }
}

/** 送信フレームのうち、`from` 番目以降の `agenda.next` が載せたステップ ID（送った順）。 */
function nextIdsSince(log: FrameLog, from: number): string[] {
  return parseFrames(log.payloads.slice(from)).flatMap((f) => {
    const o = f as { command?: unknown; stepId?: unknown };
    return o.command === 'agenda.next' && typeof o.stepId === 'string' ? [o.stepId] : [];
  });
}

/** 盤の名前を、サンプルの進む順（予備はスキップ後に使わない）の添字で引く */
const ORDER = ['K を出す', 'P を出す', '投票', 'Try の議論'] as const;

/**
 * @requirements #429
 */
test.describe('@core 進行タイマーは全員の画面で同じステップを進める', () => {
  test('Given 2 人が同じルームで進行タイマーを開く / When 次へ・同時の次へ・延長・スキップ・くりかえし 2 回で始め直す / Then 両方の画面が同じステップと進行表になる', async ({
    page,
    openPeer,
    consoleWatcher,
  }) => {
    // Given: A がルームを作って進行タイマーを開き、サンプルを読み込んで開始する。B は別の文脈で招待 URL から入る
    const sentA = watchSentFrames(page);
    const inviteUrl = await openAgendaTool(page, NAME_A);
    // #667: サンプルを下書きに入れて「下書きを空にする」で空に戻し、組み直す。空にしてもルームへは何も送らない
    await loadSampleThenClearDraft(page);
    expect(
      parseFrames(sentA.payloads).filter((f) => (f as { command?: unknown }).command === 'agenda.scenario.set'),
      '空にしただけではルームのシナリオを送らない',
    ).toHaveLength(0);
    await loadSampleAndStart(page);
    const peer = await openPeer('agenda-b');
    const sentB = watchSentFrames(peer.page);
    await joinAgendaTool(peer.page, inviteUrl, NAME_B);
    const b = peer.page;

    // Then その1: 両方の盤の中央の名前が「K を出す」で一致する
    await expect(dialName(page)).toHaveText('K を出す');
    await expect(dialName(b)).toHaveText('K を出す');

    // When / Then その2: B が「次へ」→ A も「P を出す」
    await b.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(dialName(b)).toHaveText('P を出す');
    await expect(dialName(page)).toHaveText('P を出す');

    // When / Then その3: 同じ画面の 2 連打（同じ回の中で 2 回押す）。2 回とも**同じステップ ID** を載せるので、
    //   サーバーは 2 回目を捨て、両方の画面は「投票」で止まる（「Try の議論」へ飛ばない）。
    //   2 つの page の click は同時に届かず、片方の更新が先に届けば相手の押下は新しいステップに効く（正しい動き）。
    //   重複を確実に起こすため、**1 つの page** の中で同じタスクのうちに 2 回押す
    const markA = sentA.payloads.length;
    await page.getByRole('button', { name: '次へ', exact: true }).evaluate((el) => {
      (el as HTMLButtonElement).click();
      (el as HTMLButtonElement).click();
    });
    await expect(dialName(page)).toHaveText('投票');
    await expect(dialName(b)).toHaveText('投票');
    const doubled = nextIdsSince(sentA, markA);
    expect(doubled.length, '2 連打で 2 回送っている').toBe(2);
    expect(new Set(doubled).size, '2 回とも同じステップ ID').toBe(1);
    await settleFrames(page, b);
    await expect(dialName(page)).toHaveText('投票');
    await expect(dialName(b)).toHaveText('投票');

    // When / Then その4: A が「このステップに +3 分」→ B の押し巻きがちょうど 3 分ぶん押す側へ動く。
    //   ここまでの「次へ」は予定より早く進めたので押し巻きは負（巻き）。符号ではなく差で見る
    const before = parseDriftMinutes((await dialDrift(b).textContent()) ?? '');
    expect(before, `延長前の B の押し巻きの文が読めない`).not.toBeNull();
    expect(before!, '早く進めたので巻き（負）になっている').toBeLessThan(0);
    await page.getByRole('group', { name: 'このステップに' }).getByRole('button', { name: '+3 分', exact: true }).click();
    await expect
      .poll(async () => parseDriftMinutes((await dialDrift(b).textContent()) ?? ''), { message: '延長の 3 分が B の押し巻きに載る' })
      .toBe(before! + 3);
    //   A の画面も同じ（同じ文面）
    await expect(dialDrift(page)).toHaveText((await dialDrift(b).textContent()) ?? '');
    //   進行表に延長の足し（「1 分 + 3」）が出る
    await expect(b.getByRole('listitem').filter({ hasText: '投票' }).filter({ hasText: '+ 3' })).toBeVisible();

    // When / Then その5: A が予備（5 つ目・まだ始まっていない）を「スキップ」→ B の進行表で予備がスキップの印になる
    await page.getByRole('button', { name: 'ステップ 5 をスキップ', exact: true }).click();
    const spareOnB = b.getByRole('listitem').filter({ hasText: '予備' });
    await expect(spareOnB.locator('.step-list-mark--skipped')).toHaveText('スキップ');
    await expect(spareOnB.getByRole('button', { name: 'ステップ 5 を戻す', exact: true })).toBeVisible();
    await expect(spareOnB).toHaveClass(/is-skipped/);

    // When / Then その6: 2 人がほぼ同時に「次へ」（2 つの page。ここは偶然の重なりを許す）。
    //   **進み方は、送ったステップ ID の種類の数と一致する**（別の ID は 1 つずつ効き、同じ ID の重複は何も進めない）。
    //   ID が 1 種類なら「Try の議論」、2 種類（片方の更新が先に届いた）なら次の予備はスキップ済みなので終了になる
    const startIdx = ORDER.indexOf('投票');
    const markCrossA = sentA.payloads.length;
    const markCrossB = sentB.payloads.length;
    await Promise.all([
      page.getByRole('button', { name: '次へ', exact: true }).click(),
      b.getByRole('button', { name: '次へ', exact: true }).click(),
    ]);
    await expect(dialName(page)).not.toHaveText('投票');
    await expect(dialName(b)).not.toHaveText('投票');
    await settleFrames(page, b);
    const distinct = new Set([...nextIdsSince(sentA, markCrossA), ...nextIdsSince(sentB, markCrossB)]).size;
    expect(distinct, '送ったステップ ID は 1 種類か 2 種類').toBeGreaterThanOrEqual(1);
    const expected = ORDER[startIdx + distinct];
    if (expected !== undefined) {
      await expect(dialName(page)).toHaveText(expected);
      await expect(dialName(b)).toHaveText(expected);
    } else {
      //   終了: 盤の中央は会の名前になり、進行表は終了の一覧に替わる（「次へ」の帯は消える）
      await expect(page.getByRole('button', { name: '次へ', exact: true })).toHaveCount(0);
      await expect(b.getByRole('button', { name: '次へ', exact: true })).toHaveCount(0);
    }

    // When / Then その7: 「最初から」（確認を挟む）で開始前の組む画面に戻す。ルームには KPT が残っているので、
    //   残っている下書きのくりかえしを 2 にして、**同じルーム**で読み込み直して開始する（5 区切り × 2 回 ＝ 10 区切り）
    await page.getByRole('button', { name: '最初から', exact: true }).click();
    await page.getByRole('button', { name: 'やり直す', exact: true }).click();
    await expect(page.getByRole('button', { name: '開始', exact: true })).toBeVisible();
    await setRoundsAndStart(page, 2);
    await expect(page.getByText('1 / 2 回', { exact: true })).toBeVisible();
    await expect(b.getByText('1 / 2 回', { exact: true })).toBeVisible();
    await expect(dialName(page)).toHaveText('K を出す');
    await expect(dialName(b)).toHaveText('K を出す');

    // 「次へ」を 5 回。1 回ずつ、両方の画面が次の区切りへ移ったのを待ってから押す。5 回目で 2 回目の先頭になる
    const sequence = ['P を出す', '投票', 'Try の議論', '予備', 'K を出す'] as const;
    for (const name of sequence) {
      await page.getByRole('button', { name: '次へ', exact: true }).click();
      await expect(dialName(page)).toHaveText(name);
      await expect(dialName(b)).toHaveText(name);
    }
    await expect(page.getByText('2 / 2 回', { exact: true })).toBeVisible();
    await expect(b.getByText('2 / 2 回', { exact: true })).toBeVisible();
    await expect(page.getByText('1 / 2 回', { exact: true })).toHaveCount(0);

    // Then 最後: どちらのコンソールにもエラーが出ていない
    expect(consoleWatcher.errors).toEqual([]);
    expect(peer.console.errors).toEqual([]);
  });
});

/**
 * 時間切れの音を選べる（#669）。`@core` ではない（本番の確かめには入れない・ルームを 1 つ足す。
 * 音そのものは自動で聞けないので、欄・端末への記憶・音源の配信だけを見る）。
 */
test.describe('進行タイマーは時間切れの音を選べる', () => {
  test('Given 組む画面 / When 音を女声に変えて再読み込み / Then 11 個の選択肢（先頭は時打ち）・選びは残り・音源が配られる（#669）', async ({
    page,
    consoleWatcher,
  }) => {
    await openAgendaTool(page, NAME_A);

    const select = page.getByRole('combobox', { name: '音の種類' });
    await expect(page.getByRole('heading', { name: '時間切れの音', exact: true })).toBeVisible();
    await expect(select.getByRole('option')).toHaveCount(11);
    await expect(select.getByRole('option').first()).toHaveText('時打ち');
    await expect(select).toHaveValue('strike');

    await select.selectOption({ label: '音声（女声）' });
    await expect(select).toHaveValue('voice-female');
    await page.reload();
    await expect(page.getByRole('combobox', { name: '音の種類' })).toHaveValue('voice-female');

    // 音源が Caddy 越しに配られる（同梱のファイルとして）
    for (const file of ['timeout-female.mp3', 'department.mp3']) {
      const response = await page.request.get(`/agenda/sounds/${file}`);
      expect(response.status(), file).toBe(200);
      expect(response.headers()['content-type'], file).toContain('audio');
    }

    expect(consoleWatcher.errors).toEqual([]);
  });
});

/**
 * 終了の一覧を Markdown でコピーする（#676）。`@core` ではない（本番の確かめには入れない・ルームを 1 つ足す）。
 */
test.describe('進行タイマーは終了の一覧を Markdown でコピーできる', () => {
  test('Given 会が終わった / When Markdown でコピーを押す / Then 一覧と同じ表がコピーされ、コピーできないときは手で選べる欄に同じ文が出る（#676）', async ({
    page,
    context,
    consoleWatcher,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openAgendaTool(page, NAME_A);
    await loadSampleAndStart(page);

    // 終わる前は操作が出ない
    await expect(page.getByRole('button', { name: 'Markdown でコピー', exact: true })).toHaveCount(0);
    // 「次へ」を 5 回（K・P・投票・Try の議論・予備。新しいルームなので予備はスキップしていない）で終了する
    for (const name of ['P を出す', '投票', 'Try の議論', '予備'] as const) {
      await page.getByRole('button', { name: '次へ', exact: true }).click();
      await expect(dialName(page)).toHaveText(name);
    }
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(page.getByRole('button', { name: '次へ', exact: true })).toHaveCount(0);

    // 成功: 前のコピーを別の値にしておき、押したあとで読む
    const copy = page.getByRole('button', { name: 'Markdown でコピー', exact: true });
    await expect(copy).toBeVisible();
    await page.evaluate(() => navigator.clipboard.writeText('コピー前'));
    await copy.click();
    await expect(page.getByRole('status').filter({ hasText: 'コピーしました' })).toBeVisible();
    const markdown = await page.evaluate(() => navigator.clipboard.readText());
    const lines = markdown.split('\n');
    expect(lines[0]).toMatch(/^## 進行タイマー（\d{4}-\d{2}-\d{2} \d{2}:\d{2}）$/);
    expect(lines).toContain('| ステップ | 予定 | 追加 | かかった時間 | 予定より |');
    for (const name of ['K を出す', 'P を出す', '投票', 'Try の議論', '予備']) {
      expect(lines.some((line) => line.startsWith(`| ${name} |`)), `${name} の行`).toBe(true);
    }
    expect(lines.at(-1)).toMatch(/^\| 合計 \|/);
    // 画面の一覧と同じ行数（ステップの行 + 合計の行）
    expect(lines.filter((line) => line.startsWith('| ') && !line.startsWith('| ステップ ')).length).toBe(
      await page.locator('.summary-table tbody tr, .summary-table tfoot tr').count(),
    );

    // 失敗: クリップボードも従来のコピーも使えない。同じ文を手で選べる欄に出す
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
      document.execCommand = () => false;
    });
    await copy.click();
    await expect(page.getByRole('status').filter({ hasText: 'コピーできませんでした' })).toBeVisible();
    const manual = page.getByRole('textbox', { name: '手動コピー用の Markdown' });
    await expect(manual).toHaveValue(markdown);
    await manual.focus();
    expect(
      await manual.evaluate((field: HTMLTextAreaElement) => field.value.slice(field.selectionStart, field.selectionEnd)),
    ).toBe(markdown);

    expect(consoleWatcher.errors).toEqual([]);
  });
});

/**
 * 終了の一覧を端末に残し、「この端末の記録」の画面で見る（#671）。`@core` ではない（本番の確かめには入れない・ルームを 1 つ足す）。
 */
test.describe('進行タイマーは終了の一覧を端末に残して、記録の画面で見られる', () => {
  test('Given 会が終わった / When 「この端末の記録を見る」を開く / Then 1 件出て、開くと Markdown でコピーできる・すべて消すは確かめてから・消すと空になる（#671）', async ({
    page,
    context,
    consoleWatcher,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openAgendaTool(page, NAME_A);
    await loadSampleAndStart(page);
    for (const name of ['P を出す', '投票', 'Try の議論', '予備'] as const) {
      await page.getByRole('button', { name: '次へ', exact: true }).click();
      await expect(dialName(page)).toHaveText(name);
    }
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(page.getByRole('button', { name: '次へ', exact: true })).toHaveCount(0);

    // 終了の一覧の近くから、記録の画面へ（戻る道のためにルームのコードを運ぶ）
    // 新しいタブで開く（同じタブで移るとルームの接続が切れて席を外れる）。ルームの画面は元のタブに残る
    // 新しいタブにも、開く前（最初の描画より前）からコンソールの監視を付ける
    const histWatchers: ReturnType<typeof watchConsole>[] = [];
    context.on('page', (opened) => histWatchers.push(watchConsole(opened)));
    const [hist] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'この端末の記録を見る', exact: true }).click()]);
    await expect(hist).toHaveURL(/\/agenda\/\?view=history&room=/);
    await expect(hist.getByRole('heading', { level: 1, name: 'この端末の記録', exact: true })).toBeVisible();
    await expect(hist.getByRole('link', { name: 'ルームへ戻る', exact: true })).toBeVisible();

    // 1 件（同じ回は増えない）。開くと、読むだけの欄に Markdown の中身が出る
    const items = hist.getByRole('listitem');
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText('KPT のふりかえり');
    await items.first().getByRole('button', { name: /を開く$/ }).click();
    const source = hist.getByRole('textbox', { name: 'Markdown の中身' });
    const text = await source.inputValue();
    expect(text.split('\n')[0]).toMatch(/^## 進行タイマー（\d{4}-\d{2}-\d{2} \d{2}:\d{2}）$/);
    expect(text).toContain('| 合計 |');

    // コピー（終了の一覧の「Markdown でコピー」と同じ文）
    await hist.evaluate(() => navigator.clipboard.writeText('コピー前'));
    await hist.getByRole('button', { name: 'Markdown でコピー', exact: true }).click();
    await expect(hist.getByRole('status').filter({ hasText: 'コピーしました' })).toBeVisible();
    expect(await hist.evaluate(() => navigator.clipboard.readText())).toBe(text);

    // 開き直しても増えない（同じ回）
    await hist.reload();
    await expect(hist.getByRole('listitem')).toHaveCount(1);

    // すべて消す: 確かめが出て、やめれば残る。消すと空の文言になる
    await hist.getByRole('button', { name: 'すべて消す', exact: true }).click();
    const confirm = hist.getByRole('group', { name: 'この端末の記録をすべて消しますか' });
    await confirm.getByRole('button', { name: 'やめる', exact: true }).click();
    await expect(hist.getByRole('listitem')).toHaveCount(1);
    await hist.getByRole('button', { name: 'すべて消す', exact: true }).click();
    await hist.getByRole('group', { name: 'この端末の記録をすべて消しますか' }).getByRole('button', { name: 'すべて消す', exact: true }).click();
    await expect(hist.getByText('まだ記録はありません', { exact: false })).toBeVisible();
    await expect(hist.getByRole('listitem')).toHaveCount(0);

    expect(consoleWatcher.errors).toEqual([]);
    expect(histWatchers).toHaveLength(1);
    expect(histWatchers.flatMap((w) => w.errors), '記録のタブのコンソールエラー').toEqual([]);
  });
});

/**
 * 進行を始めた中身を覚え、組む画面の「前に使ったシナリオ」から下書きへ戻す（#672）。`@core` ではない。
 */
test.describe('進行タイマーは前に使ったシナリオを下書きへ戻せる', () => {
  test('Given 進行を始めた / When 最初からで組む画面へ戻り、下書きを空にして「戻す」を押す / Then 前に使ったシナリオが下書きへ入る・消すと欄ごと消える（#672）', async ({
    page,
    consoleWatcher,
  }) => {
    await openAgendaTool(page, NAME_A);
    // 始める前は、覚えたものが無いので欄は出ない
    await expect(page.getByRole('heading', { name: '前に使ったシナリオ', exact: true })).toHaveCount(0);
    await loadSampleAndStart(page);

    await page.getByRole('button', { name: '最初から', exact: true }).click();
    await page.getByRole('button', { name: 'やり直す', exact: true }).click();
    await expect(page.getByRole('button', { name: '開始', exact: true })).toBeVisible();

    const section = page.getByRole('region', { name: '前に使ったシナリオ' });
    await expect(section).toBeVisible();
    await expect(section.getByRole('listitem')).toHaveCount(1);
    await expect(section.getByRole('listitem').first()).toContainText('KPT のふりかえり');

    // 下書きを空にして、戻す（ルームのシナリオは変えない・入力だけ）
    await page.getByRole('button', { name: '下書きを空にする', exact: true }).click();
    const title = page.getByRole('textbox', { name: '会の名前', exact: true });
    await expect(title).toHaveValue('');
    await section.getByRole('button', { name: 'KPT のふりかえり を下書きに戻す', exact: true }).click();
    await expect(title).toHaveValue('KPT のふりかえり');
    await expect(page.getByRole('textbox', { name: 'ステップ 1 の名前' })).toHaveValue('K を出す');

    // 消すと欄ごと消える
    await section.getByRole('button', { name: 'KPT のふりかえり を前に使った一覧から消す', exact: true }).click();
    await expect(page.getByRole('heading', { name: '前に使ったシナリオ', exact: true })).toHaveCount(0);

    expect(consoleWatcher.errors).toEqual([]);
  });
});

/**
 * 「次へ」の直後の取り消し（#771）。`@core` ではない（本番の確かめには入れない・ルームを 1 つ足す）。
 * 取り消せる間（10 秒）の判断はサーバーが持つ。この仕様は、押した直後（数秒のうち）の 2 人の画面を見る。
 * 期限切れ（10 秒後）は待たず、`packages/agenda-core` と `apps/tasuki-sync` の偽の時計の検査が持つ。
 *
 * @requirements #771
 */
test.describe('進行タイマーは「次へ」の直後に取り消せる', () => {
  test('Given 2 人が同じルーム / When A が次へを押す / Then 2 人の画面に「取り消す」が出て、B が取り消すと 2 人とも前のステップに戻り、取り消しが知らされる', async ({
    page,
    openPeer,
    consoleWatcher,
  }) => {
    const inviteUrl = await openAgendaTool(page, NAME_A);
    await loadSampleAndStart(page);
    const peer = await openPeer('agenda-b');
    await joinAgendaTool(peer.page, inviteUrl, NAME_B);
    const b = peer.page;
    await expect(dialName(b)).toHaveText('K を出す');

    // 次へを押す前は取り消せない
    await expect(page.getByRole('button', { name: '取り消す', exact: true })).toHaveCount(0);

    // A が次へ → 2 人の画面に何が起きたかと「取り消す」が出る
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(dialName(page)).toHaveText('P を出す');
    await expect(dialName(b)).toHaveText('P を出す');
    for (const p of [page, b]) {
      await expect(p.getByText('次のステップへ進みました', { exact: true })).toBeVisible();
      await expect(p.getByRole('button', { name: '取り消す', exact: true })).toBeVisible();
    }

    // B が取り消す → 2 人とも前のステップへ戻り、取り消したと知らされ、「取り消す」は消える
    await b.getByRole('button', { name: '取り消す', exact: true }).click();
    await expect(dialName(page)).toHaveText('K を出す');
    await expect(dialName(b)).toHaveText('K を出す');
    for (const p of [page, b]) {
      await expect(p.getByText('取り消しました', { exact: true })).toBeVisible();
      await expect(p.getByRole('button', { name: '取り消す', exact: true })).toHaveCount(0);
    }

    // 戻ったあとも 2 人の画面は揃ったまま（前のステップが続きから進む時間の数え方は、agenda-core の単体が持つ）
    await settleFrames(page, b);
    await expect(dialName(page)).toHaveText('K を出す');
    await expect(dialName(b)).toHaveText('K を出す');

    expect(consoleWatcher.errors).toEqual([]);
    expect(peer.console.errors).toEqual([]);
  });

  test('Given B の画面が更新を受け取れない / When A が次へ → 取り消す の後に B が古い画面から次へを押す / Then もう一度進まず、B の画面が追いついたあとの次へは進む（#833）', async ({
    page,
    openPeer,
    consoleWatcher,
  }) => {
    const inviteUrl = await openAgendaTool(page, NAME_A);
    await loadSampleAndStart(page);
    const peer = await openPeer('agenda-b');
    const b = peer.page;
    // B へ届くサーバーのフレームを止められるようにする（実サーバーへ中継し、止めている間は溜めて、離したら順に流す）。ツールを開く前に掛ける
    let holding = false;
    const held: string[] = [];
    let toBrowser: import('@playwright/test').WebSocketRoute | null = null;
    await b.routeWebSocket(/\/ws\?.*\btool=agenda\b/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((message) => server.send(message));
      server.onMessage((message) => {
        if (holding) held.push(typeof message === 'string' ? message : message.toString());
        else ws.send(message);
      });
      toBrowser = ws;
    });
    const sentB = watchSentFrames(b);
    await joinAgendaTool(b, inviteUrl, NAME_B);
    await expect(dialName(b)).toHaveText('K を出す');

    // B の画面が止まっている間に、A が次へ → 取り消す（1〜2）
    holding = true;
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(dialName(page)).toHaveText('P を出す');
    await page.getByRole('button', { name: '取り消す', exact: true }).click();
    await expect(dialName(page)).toHaveText('K を出す');
    await expect.poll(() => held.length, { message: 'B へ向けた 2 つの更新（次へ・取り消し）が止まっている' }).toBeGreaterThanOrEqual(2);
    await expect(dialName(b)).toHaveText('K を出す');

    // B が古い画面（K を出す・通番 0）から次へ（3）→ サーバーは何もしない。A の画面は K を出すのまま（4 の二重に進まない）
    const before = sentB.payloads.length;
    await b.getByRole('button', { name: '次へ', exact: true }).click();
    await expect
      .poll(() => parseFrames(sentB.payloads.slice(before)).filter((f) => (f as { command?: unknown }).command === 'agenda.next'))
      .toEqual([{ command: 'agenda.next', stepId: expect.any(String), seq: 0 }]);
    await settleFrames(page, b);
    await expect(dialName(page)).toHaveText('K を出す');

    // B の画面が追いつく（止めた更新と、B の次へへのサーバーの返事が順に届く）→ B も K を出す
    holding = false;
    for (const m of held.splice(0)) (toBrowser as unknown as import('@playwright/test').WebSocketRoute).send(m);
    await expect(dialName(b)).toHaveText('K を出す');
    await expect(dialName(page)).toHaveText('K を出す');

    // 追いついた画面（通番 1）からの次へは進む
    await b.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(dialName(page)).toHaveText('P を出す');
    await expect(dialName(b)).toHaveText('P を出す');

    expect(consoleWatcher.errors).toEqual([]);
    expect(peer.console.errors).toEqual([]);
  });

  test('Given 最後のステップ / When 次へで終了する / Then 「取り消す」が出て、取り消すと最後のステップに戻る', async ({ page, consoleWatcher }) => {
    await openAgendaTool(page, NAME_A);
    await loadSampleAndStart(page);
    for (const name of ['P を出す', '投票', 'Try の議論', '予備'] as const) {
      await page.getByRole('button', { name: '次へ', exact: true }).click();
      await expect(dialName(page)).toHaveText(name);
    }
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(page.getByRole('button', { name: '次へ', exact: true })).toHaveCount(0);
    // 「終了しました」は見える知らせと読み上げの領域（agenda-live）の両方に出るので、見える知らせに絞る
    await expect(page.locator('.run-undo-text')).toHaveText('終了しました');

    await page.getByRole('button', { name: '取り消す', exact: true }).click();
    await expect(dialName(page)).toHaveText('予備');
    await expect(page.getByRole('button', { name: '次へ', exact: true })).toBeVisible();
    await expect(page.locator('.run-undo-text')).toHaveText('取り消しました');

    expect(consoleWatcher.errors).toEqual([]);
  });
});

/**
 * 済んだステップの行から戻る（#771 の 2 切れ目）。`@core` ではない（本番の確かめには入れない・ルームを 1 つ足す）。
 * 戻した後の時間の数え方・通番の判断は agenda-core と同期サーバーの単体が持つ。この仕様は、2 人の画面と、終了の後の一覧を見る。
 *
 * @requirements #771
 */
test.describe('進行タイマーは済んだステップの行から戻れる', () => {
  test('Given 2 人が同じルームで 2 つ進めた / When B が 1 つ目の行から確認して戻る / Then 2 人とも 1 つ目で一時停止になり、戻ったと知らされ、後ろは未着手に戻る', async ({
    page,
    openPeer,
    consoleWatcher,
  }) => {
    const inviteUrl = await openAgendaTool(page, NAME_A);
    await loadSampleAndStart(page);
    const peer = await openPeer('agenda-b');
    await joinAgendaTool(peer.page, inviteUrl, NAME_B);
    const b = peer.page;
    for (const name of ['P を出す', '投票'] as const) {
      await page.getByRole('button', { name: '次へ', exact: true }).click();
      await expect(dialName(page)).toHaveText(name);
      await expect(dialName(b)).toHaveText(name);
    }

    // 済んだ 2 つの行にだけ「ここに戻る」がある
    await expect(b.getByRole('button', { name: 'ステップ 1 に戻る', exact: true })).toBeVisible();
    await expect(b.getByRole('button', { name: 'ステップ 2 に戻る', exact: true })).toBeVisible();
    await expect(b.getByRole('button', { name: 'ステップ 3 に戻る', exact: true })).toHaveCount(0);

    // 押しただけでは戻らず、確認が出る。やめると何も変わらない
    await b.getByRole('button', { name: 'ステップ 1 に戻る', exact: true }).click();
    await expect(b.getByText('K を出す に戻りますか。後ろのステップの所要は消えます', { exact: true })).toBeVisible();
    await b.getByRole('button', { name: 'やめる', exact: true }).click();
    await expect(dialName(page)).toHaveText('投票');

    // 確認して戻る → 2 人とも 1 つ目へ戻り、一時停止になる
    await b.getByRole('button', { name: 'ステップ 1 に戻る', exact: true }).click();
    await b.getByRole('button', { name: '戻る', exact: true }).click();
    await expect(dialName(page)).toHaveText('K を出す');
    await expect(dialName(b)).toHaveText('K を出す');
    for (const p of [page, b]) {
      await expect(p.locator('.run-undo-text')).toHaveText('K を出す に戻りました');
      await expect(p.getByRole('button', { name: '再開', exact: true })).toBeVisible();
      // 後ろは未着手に戻ったので、2 つ目の行に「ここに戻る」は無い
      await expect(p.getByRole('button', { name: 'ステップ 2 に戻る', exact: true })).toHaveCount(0);
    }

    await settleFrames(page, b);
    await expect(dialName(page)).toHaveText('K を出す');
    await expect(dialName(b)).toHaveText('K を出す');

    expect(consoleWatcher.errors).toEqual([]);
    expect(peer.console.errors).toEqual([]);
  });

  test('Given 幅 320px で終了した / When 一覧の行で戻る確認を開く / Then 「ここに戻る」は 1 行で、確認の「戻る」は一覧の枠の内側にある', async ({ page, consoleWatcher }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await openAgendaTool(page, NAME_A);
    await loadSampleAndStart(page);
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(page.getByRole('heading', { name: '終了', exact: true })).toBeVisible();

    const open = page.getByRole('button', { name: '投票 に戻る', exact: true });
    const openBox = await open.boundingBox();
    // 1 行（ボタンの高さが 2 行分に割れていない）
    expect(openBox!.height).toBeLessThan(60);
    await open.click();
    const yes = page.getByRole('button', { name: '戻る', exact: true });
    await expect(yes).toBeVisible();
    const yesBox = await yes.boundingBox();
    const scrollBox = await page.locator('.summary-scroll').boundingBox();
    expect(yesBox!.x + yesBox!.width).toBeLessThanOrEqual(scrollBox!.x + scrollBox!.width);

    expect(consoleWatcher.errors).toEqual([]);
  });

  test('Given 最後まで進めて終了した / When 一覧の行から戻る / Then そのステップで一時停止になり、終了の一覧は消える', async ({ page, consoleWatcher }) => {
    await openAgendaTool(page, NAME_A);
    await loadSampleAndStart(page);
    for (const name of ['P を出す', '投票', 'Try の議論', '予備'] as const) {
      await page.getByRole('button', { name: '次へ', exact: true }).click();
      await expect(dialName(page)).toHaveText(name);
    }
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(page.getByRole('heading', { name: '終了', exact: true })).toBeVisible();

    await page.getByRole('button', { name: '投票 に戻る', exact: true }).click();
    await page.getByRole('button', { name: '戻る', exact: true }).click();
    await expect(dialName(page)).toHaveText('投票');
    await expect(page.getByRole('heading', { name: '終了', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '再開', exact: true })).toBeVisible();
    await expect(page.locator('.run-undo-text')).toHaveText('投票 に戻りました');

    expect(consoleWatcher.errors).toEqual([]);
  });
});

/**
 * 映す表示の `←` キー（#771 の 3 切れ目）。`@core` ではない（本番の確かめには入れない・ルームを 1 つ足す）。
 * 取り消しの窓（10 秒）の中は取り消し、窓の外はひとつ前の済んだステップへ（確認なし）。窓の外は、知らせが下りるのを実時間で待つ
 * （窓の判断はサーバーが持つので、画面の時計だけを進めても確かめにならない）。細かい場合分け（飛ばしたステップを越える・修飾キー・押しっぱなし）は単体が持つ。
 *
 * @requirements #771
 */
test.describe('進行タイマーの映す表示は ← で戻れる', () => {
  test('Given 2 人が同じルームで A が映す表示 / When A が → のあと ← を押し、窓が閉じてからもう一度 → と ← を押す / Then 窓の中は取り消し、窓の外は前のステップへ戻り、2 人に知らせが出る', async ({
    page,
    openPeer,
    consoleWatcher,
  }) => {
    test.setTimeout(90_000);
    const inviteUrl = await openAgendaTool(page, NAME_A);
    await loadSampleAndStart(page);
    const peer = await openPeer('agenda-b');
    await joinAgendaTool(peer.page, inviteUrl, NAME_B);
    const b = peer.page;
    await page.getByRole('button', { name: '映す表示', exact: true }).click();
    const notice = page.locator('.projection-notice');
    await expect(notice).toHaveCount(0);

    // → で進む。映す表示にも知らせが出て、ボタンは無く、文で ← を案内する
    await page.keyboard.press('ArrowRight');
    await expect(dialName(b)).toHaveText('P を出す');
    await expect(notice.getByText('次のステップへ進みました', { exact: true })).toBeVisible();
    await expect(notice.getByText('← で取り消し', { exact: true })).toBeVisible();
    await expect(notice.getByRole('button')).toHaveCount(0);

    // 窓の中の ← は取り消し
    await page.keyboard.press('ArrowLeft');
    await expect(dialName(b)).toHaveText('K を出す');
    await expect(notice.getByText('取り消しました', { exact: true })).toBeVisible();
    await expect(b.locator('.run-undo-text')).toHaveText('取り消しました');

    // もう一度進み、窓（10 秒）が閉じるのを待つ。知らせが下りたら窓の外
    await page.keyboard.press('ArrowRight');
    await expect(dialName(b)).toHaveText('P を出す');
    await expect(notice).toHaveCount(0, { timeout: 20_000 });

    // 窓の外の ← は、確認なしでひとつ前の済んだステップへ戻る（戻り先は一時停止）
    await page.keyboard.press('ArrowLeft');
    await expect(dialName(b)).toHaveText('K を出す');
    await expect(notice.getByText('K を出す に戻りました', { exact: true })).toBeVisible();
    await expect(b.locator('.run-undo-text')).toHaveText('K を出す に戻りました');
    await expect(b.getByRole('button', { name: '再開', exact: true })).toBeVisible();

    // 最初のステップでは ← は何もしない
    await page.keyboard.press('ArrowLeft');
    await settleFrames(page, b);
    await expect(dialName(b)).toHaveText('K を出す');

    expect(consoleWatcher.errors).toEqual([]);
    expect(peer.console.errors).toEqual([]);
  });
});

/**
 * 映す表示の知らせ（`.projection-notice`）は、盤・ステップの名前・操作帯に重ならない（#771 の 3 切れ目・レビュー）。
 * 知らせを出した状態（進んだ直後・取り消した直後）で、矩形の交わりを測る。
 *
 * @requirements #771
 */
test.describe('進行タイマーの映す表示の知らせは盤に重ならない', () => {
  test('Given 映す表示で進んだ直後と取り消した直後 / When 4 つの画面の大きさで知らせを測る / Then 盤・名前・操作帯と交わらない', async ({ page: firstPage, consoleWatcher, openPeer }) => {
    test.setTimeout(240_000);
    // 送らない位置（scrollTop 0）のまま測る（送ると、知らせが盤の上に出て、重なりを見逃す）
    const measureOn = (page: import('@playwright/test').Page): Promise<{ overlaps: Record<string, number>; dialTop: number; topHeight: number; noticeHeight: number; lineHeight: number; scrollTop: number; keyClipped: boolean }> =>
      page.evaluate(() => {
        const rect = (sel: string): DOMRect | null => document.querySelector(sel)?.getBoundingClientRect() ?? null;
        const area = (a: DOMRect | null, c: DOMRect | null): number =>
          a === null || c === null ? 0 : Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) * Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
        const n = rect('.projection-notice');
        const strip = document.querySelector('.projection-strip.is-shown') === null ? null : rect('.projection-strip');
        const noticeEl = document.querySelector('.projection-notice .run-undo-text');
        return {
          overlaps: {
            dialSvg: area(n, rect('.projection-dial svg')),
            dialName: area(n, rect('.projection .dial-name')),
            side: area(n, rect('.projection-side')),
            corner: area(n, rect('.projection-corner > *')),
            strip: area(n, strip),
          },
          dialTop: rect('.projection-dial')?.top ?? -1,
          topHeight: rect('.projection-top')?.height ?? -1,
          noticeHeight: n?.height ?? 0,
          lineHeight: noticeEl === null ? 0 : parseFloat(getComputedStyle(noticeEl).fontSize) * 2,
          scrollTop: document.querySelector('.projection')?.scrollTop ?? -1,
          // 案内（← で取り消し）は省略されない（省略されると操作が読めない）
          keyClipped: (() => {
            const key = document.querySelector('.projection-notice .run-undo-key');
            return key !== null && key.scrollWidth > key.clientWidth;
          })(),
        };
      });
    const noOverlap = { dialSvg: 0, dialName: 0, side: 0, corner: 0, strip: 0 };
    const checkSize = async (page: import('@playwright/test').Page, width: number, height: number): Promise<void> => {
      await openAgendaTool(page, NAME_A);
      await loadSampleAndStart(page);
      await page.getByRole('button', { name: '映す表示', exact: true }).click();
      const measure = (): ReturnType<typeof measureOn> => measureOn(page);
      const size = `${width}×${height}`;
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      const before = await measure();
      const check = async (label: string): Promise<void> => {
        const m = await measure();
        expect(m.scrollTop, `${label}（${width}×${height}）: 送らない位置`).toBe(0);
        expect(m.overlaps, `${label}（${width}×${height}）: 知らせの重なり`).toEqual(noOverlap);
        expect(Math.abs(m.dialTop - before.dialTop), `${label}（${width}×${height}）: 盤が動く`).toBeLessThanOrEqual(1);
        expect(Math.abs(m.topHeight - before.topHeight), `${label}（${width}×${height}）: 上端の枠の高さが変わる`).toBeLessThanOrEqual(1);
        expect(m.noticeHeight, `${label}（${width}×${height}）: 知らせが 1 行を超える（${m.noticeHeight}）`).toBeLessThanOrEqual(m.lineHeight);
        expect(m.keyClipped, `${label}（${width}×${height}）: 案内「← で取り消し」が省略されている`).toBe(false);
        // 縦に送った位置でも、知らせは盤・名前・横の列に乗らない（上端の枠に貼りつかず、音の隅と同じくスクロールで流れる）
        const max = await page.locator('.projection').evaluate((el) => el.scrollHeight - el.clientHeight);
        for (const y of max > 0 ? [Math.min(80, max), max] : []) {
          await page.locator('.projection').evaluate((el, top) => el.scrollTo(0, top), y);
          const s = await measure();
          expect(s.overlaps, `${label}（${width}×${height}）: scrollTop ${y} の知らせの重なり`).toEqual({ ...noOverlap, strip: s.overlaps['strip'] });
        }
        await page.locator('.projection').evaluate((el) => el.scrollTo(0, 0));
        // 測っている間に知らせが消えていたら、重なりは 0 になって緑に見える
        expect(await page.locator('.projection-notice').isVisible(), `${label}（${size}）: 測り終える前に知らせが消えた`).toBe(true);
      };
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('.projection-notice'), `${size}: 知らせが出ない`).toBeVisible();
      await check('進んだ直後');
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('.projection-notice').getByText('取り消しました'), `${size}: 知らせが出ない`).toBeVisible();
      await check('取り消した直後');
      await expect(page.locator('.projection-notice'), `${size}: 知らせが消えない`).toHaveCount(0, { timeout: 8000 });
      // 窓が閉じるのを待ち、窓の外の ← で戻る
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('.projection-notice'), `${size}: 知らせが出ない`).toBeVisible();
      await expect(page.locator('.projection-notice'), `${size}: 知らせが消えない`).toHaveCount(0, { timeout: 20_000 });
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('.projection-notice').getByText('に戻りました'), `${size}: 知らせが出ない`).toBeVisible();
      await check('戻った直後');
      await expect(page.locator('.projection-notice'), `${size}: 知らせが消えない`).toHaveCount(0, { timeout: 8000 });
    };
    // 取り消しの窓と知らせが消えるのを実時間で待つ（1 つ約 20 秒）ので、大きさごとに別のルームの別の画面を開き、同時に流す（#856）
    const others = [await openPeer('notice-568x320'), await openPeer('notice-768x1024'), await openPeer('notice-1280x720')] as const;
    await Promise.all([
      checkSize(firstPage, 320, 568),
      checkSize(others[0].page, 568, 320),
      checkSize(others[1].page, 768, 1024),
      checkSize(others[2].page, 1280, 720),
    ]);
    for (const peer of others) expect(peer.console.errors).toEqual([]);
    expect(consoleWatcher.errors).toEqual([]);
  });

  for (const [width, height] of [[320, 568], [1280, 720]] as const) {
    test(`Given 映す表示で知らせが出ている / When 接続の帯（同期できていません）が出る（${width}×${height}） / Then 知らせは帯の下に寄り、帯・音の隅・盤・名前・横の列と交わらない`, async ({ page, consoleWatcher }) => {
      test.setTimeout(90_000);
      // 実サーバーへ中継し、ページへ契約に合わないフレームを差し込める口を作る（`notices-a11y.spec.ts` と同じ作法。ツールを開く前に掛ける）
      let client: import('@playwright/test').WebSocketRoute | null = null;
      await page.routeWebSocket(/\/ws\?.*\btool=agenda\b/, (ws) => {
        const server = ws.connectToServer();
        ws.onMessage((message) => server.send(message));
        server.onMessage((message) => ws.send(message));
        client = ws;
      });
      await openAgendaTool(page, NAME_A);
      await loadSampleAndStart(page);
      await page.setViewportSize({ width, height });
      await page.getByRole('button', { name: '映す表示', exact: true }).click();
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('.projection-notice')).toBeVisible();
      expect(client, '中継が接続を掴んでいない').not.toBeNull();
      (client as unknown as import('@playwright/test').WebSocketRoute).send(JSON.stringify({ type: 'agenda' }));
      await expect(page.locator('.projection .ui-banner').filter({ hasText: '同期できていません' })).toBeVisible();
      await expect(page.locator('.projection-notice')).toBeVisible();
      // 帯の高さは ResizeObserver が測って変数へ入れる（描画のあとに追いつく）
      await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--projection-top-height'))).toMatch(/^[1-9]\d*(\.\d+)?px$/);
      const m = await page.evaluate(() => {
        const rect = (sel: string): DOMRect | null => document.querySelector(sel)?.getBoundingClientRect() ?? null;
        const area = (a: DOMRect | null, c: DOMRect | null): number =>
          a === null || c === null ? 0 : Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) * Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
        const n = rect('.projection-notice');
        return {
          banner: area(n, rect('.projection .ui-banner')),
          corner: area(n, rect('.projection-corner > *')),
          dialSvg: area(n, rect('.projection-dial svg')),
          dialName: area(n, rect('.projection .dial-name')),
          side: area(n, rect('.projection-side')),
          noticeTop: n?.top ?? -1,
          bannerBottom: rect('.projection .ui-banner')?.bottom ?? -1,
        };
      });
      expect({ ...m, noticeTop: 0, bannerBottom: 0 }, `帯つき（${width}×${height}）の知らせの重なり`).toEqual({ banner: 0, corner: 0, dialSvg: 0, dialName: 0, side: 0, noticeTop: 0, bannerBottom: 0 });
      expect(m.noticeTop, `帯つき（${width}×${height}）: 知らせが帯の下にない`).toBeGreaterThanOrEqual(m.bannerBottom);
      expect(consoleWatcher.errors).toEqual([]);
    });
  }
});
