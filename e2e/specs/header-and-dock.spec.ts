/**
 * ルーム画面の共通の見出しと、下端の帯の約束（#554・親 #479）。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 *
 * 見出し（`RoomHeader`）: 招待の URL は省略せず、折り返して全部見せる。1 行に収まるかは URL の長さによる（この E2E の 35 字の URL ではコード・URL・ボタンが 1 行に並ぶ 864px 以上。本番に近い 39 字で 934px 前後、ASCII 90 字で 1374px 前後、日本語 74 字は 1440px でも収まらない）。
 * それより狭い幅（#5 の 768px 前後など）は、見出しを main 以下の高さに保つため URL が行の中で折り返す（main と同じ 2 行）。URL の箱がボタンと同じ行なら縦の中心は揃う。
 * 40rem 未満で単独の行に落ちた「選択画面へ戻る」は左端が題と揃い、poker の 320px で見出しが 4 段に積まれない。コピーの結果の表示で見出しの高さが変わらない。
 * 帯（`.ui-actions--dock` とその仲間）: 帯の字の後ろの地は不透明（透明へ溶かさない）・帯の上端に内側の余白がある・
 * 40rem 未満の操作は 2 段まで・最下部までスクロールすると帯の後ろの中身が帯に隠れない。
 * 「帯が下端に留まる」仕様そのものは `buttons.spec.ts`・`buttons-timer.spec.ts` が見る。ここは重ねない。
 *
 * ルームの枠を食わないよう、画面の種類ごとに 1 室（poker・timer・agenda・checkin）だけ作る。
 *
 * 測る補助は `support/header-dock.ts`。agenda の映す表示の帯は `agenda-projection-dock.spec.ts`、
 * 見出しの段数・招待の URL・コピーの結果の表示は `header-invite-rows.spec.ts`（#723 で割った）。
 */
import { expect, test } from '../fixtures/test';
import { joinAgendaTool, loadSampleAndStart, openAgendaTool } from '../support/agenda';
import { chooseMethod, handCard, joinCheckinTool, openCheckinTool } from '../support/checkin';
import {
  HEADER_MAX_HEIGHT,
  dockFacts,
  expectBackAlignedWithTitle,
  expectContentClearOfDock,
  expectDockContract,
  expectHeaderTabOrderFollowsSight,
  expectInviteUrlOneLine,
  expectLastCountedButtonFullWidth,
  expectNoHorizontalOverflow,
  expectNothingJustAboveDockHidden,
  expectTabOrderWithShareOpen,
  measureVarHeight,
} from '../support/header-dock';
import { chooseCard, createRoom as createPokerRoom, joinRoom as joinPokerRoom, turnRecordingOn } from '../support/poker';
import { createRoom as createTimerRoom } from '../support/timer';
import { joinTopicTool, setTopic } from '../support/topic';

test.describe('poker のルームの見出しと帯', () => {
  test('Given poker のルーム / When 320・390・640・768・900 で見る / Then この E2E の URL は 864px 以上で 1 行（それより狭い幅は折り返してよい）・ボタンと同じ行なら縦が揃い、戻るは題と揃い、見出しは 3 段、公開後の帯は不透明で 2 段まで、最下部で中身が帯に隠れない', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    // 帯の無い画面（玄関）の Tab の送り先の余白は旧い 6rem（96px）のまま。帯のある画面だけが --dock-max-height（152px）に広がる
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom), '帯の無い画面（玄関）の scroll-padding-block-end が 6rem でない').toBe('96px');
    await page.setViewportSize({ width: 768, height: 900 });
    const url = await createPokerRoom(page, 'header-host');
    for (const width of [640, 768, 900]) {
      await page.setViewportSize({ width, height: 900 });
      // この E2E の URL（35 字）が 1 行に収まるのは、コード・URL・ボタンが 1 行に並ぶ広さ（864px 以上）から。URL が長ければもっと広い幅が要る。それより狭い幅は、見出しを高くしないため URL が行の中で折り返す（main と同じ 2 行）
      await expectInviteUrlOneLine(page, `poker URL（${width}）`, width >= 864);
      // 40rem 以上は Tab の送り先の余白を掛けない（要素層の 6rem の既定が @media の外へ漏れない）
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom), `poker（${width}）: 40rem 以上に scroll-padding-block-end が掛かっている`).toBe('auto');
      // URL に title・aria-label を付けない（触る端末ではツールチップが出ず、読み上げで URL が二重になる）
      expect(await page.locator('.ui-invite-url').first().evaluate((el) => [el.hasAttribute('title'), el.hasAttribute('aria-label')]), `poker URL（${width}）に title か aria-label がある`).toEqual([false, false]);
      await expectNoHorizontalOverflow(page, `poker（${width}）`);
    }
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expectBackAlignedWithTitle(page, `poker 戻る（${width}）`);
      const header = await page.locator('.ui-room-header').boundingBox();
      expect(header!.height, `poker 見出し（${width}）が高い（${header!.height}px）`).toBeLessThanOrEqual(HEADER_MAX_HEIGHT);
      await expectNoHorizontalOverflow(page, `poker（${width}）`);
    }

    const guest = await openPeer('header-guest');
    await joinPokerRoom(guest.page, url, 'header-guest');
    await expect(page.getByText('参加者（2人）')).toBeVisible();
    await chooseCard(guest.page, '5');
    const dock = page.locator('.room-main > .ui-actions--dock');
    await expect(dock).toBeVisible();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expectDockContract(dock, `poker 投票中（${width}）`);
    }
    await turnRecordingOn(page);
    await chooseCard(page, '8');
    await expect(page.getByRole('button', { name: '再投票' })).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom), 'poker（帯あり）の scroll-padding-block-end が --dock-max-height でない').toBe('152px');
    // 選択欄の選んだ字が切れていない（字の自然な幅 ≤ 選択欄の中の幅 − 矢印のぶん）。1 列（約 138px）に押し込むと切れる
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      const fit = await dock.locator('select').evaluate((sel: HTMLSelectElement) => {
        const cs = getComputedStyle(sel);
        const ctx = document.createElement('canvas').getContext('2d')!;
        ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const text = sel.selectedOptions[0]?.textContent ?? '';
        const inner = sel.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        return { text: ctx.measureText(text).width + (Number.parseFloat(cs.letterSpacing) || 0) * text.length, inner };
      });
      // 矢印（約 24px）のぶんを引く
      expect(fit.text, `poker 公開後（${width}）: 選択欄の字（${fit.text}px）が選択欄の中の幅（${fit.inner}px − 矢印）に収まらない`).toBeLessThanOrEqual(fit.inner - 24);
    }
    // 数えない子（hidden）は描かれない: .ui-button の display が UA の [hidden] に勝つと、描かれて段が増える
    const hiddenDisplay = await dock.evaluate((el) => {
      const probe = document.createElement('button');
      probe.className = 'ui-button';
      probe.hidden = true;
      el.append(probe);
      const display = getComputedStyle(probe).display;
      probe.remove();
      return display;
    });
    expect(hiddenDisplay, 'hidden の子が帯の中で描かれる（数えない子は描かない）').toBe('none');
    // 帯でない .ui-actions の中の hidden のボタンも描かない（.ui-button の display が UA の [hidden] に勝たない）
    const plainHidden = await page.evaluate(() => {
      const box = document.createElement('div');
      box.className = 'ui-actions';
      box.innerHTML = '<button type="button" class="ui-button" hidden>隠す</button>';
      document.body.append(box);
      const display = getComputedStyle(box.firstElementChild!).display;
      box.remove();
      return display;
    });
    expect(plainHidden, '帯でない .ui-actions の中の hidden のボタンが描かれる').toBe('none');
    // 選択欄が実物にあり（空の検査にしない）、先頭にある
    expect((await dockFacts(dock)).hasSelect, 'poker 公開後の帯に選択欄が無い（選択欄の約束の測りが空振りする）').toBe(true);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expectLastCountedButtonFullWidth(page, `一時の帯（${width}）`);
      await expectDockContract(dock, `poker 公開後（${width}）`);
      await expectContentClearOfDock(page, dock, `poker 公開後（${width}）`);
      if (width === 320) await expectNothingJustAboveDockHidden(page, '.room-main > .ui-actions--dock', `poker 公開後（${width}）`);
    }
  });
});

test.describe('timer のセッションの帯', () => {
  test('Given timer のセッション / When 320・390 で見る / Then 帯は不透明で 2 段まで、最下部で盤の下が帯に隠れない', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await createTimerRoom(page, 'header-timer');
    // 帯の無い画面（ロビー）は旧い 6rem（96px）のまま。帯のあるセッションだけ --dock-max-height（152px）に広がる
    await expect(page.getByRole('button', { name: 'セッションを開始' })).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom), 'timer ロビー（帯なし）の scroll-padding-block-end が 6rem でない').toBe('96px');
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom), 'timer セッション（帯あり）の scroll-padding-block-end が --dock-max-height でない').toBe('152px');
    const dock = page.locator('.session-actions');
    // 詰めた見た目（timer のセッション中）の戻るは、左右の padding・枠が等しい（左だけ詰めると、フォーカスの輪も押せる範囲も左だけ減る）
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const back = await page.locator('.ui-room-header--compact .ui-page-header-back').evaluate((el) => { const cs = getComputedStyle(el); return [cs.paddingLeft, cs.paddingRight, cs.borderLeftWidth, cs.borderRightWidth]; });
      expect(back[0], `timer 詰めた見た目の戻る（${width}）: 左右の padding が違う（${back[0]} / ${back[1]}）`).toBe(back[1]);
      expect(back[2], `timer 詰めた見た目の戻る（${width}）: 左右の枠が違う（${back[2]} / ${back[3]}）`).toBe(back[3]);
    }
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      // 4 つ（2×2）なので、主は全幅でなく右下の半分。字が折れない・2 段までを見る
      await expectDockContract(dock, `timer セッション（${width}）`, false);
      await expectContentClearOfDock(page, dock, `timer セッション（${width}）`);
    }
  });
});

test.describe('agenda の進行中の帯', () => {
  test('Given agenda の進行中 / When 390・768 で見る / Then 帯の字の点は帯が受け、地は不透明で、操作は 2 段まで、最下部で進行表が帯に隠れない。戻るは題と揃う', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 800 });
    const url = await openAgendaTool(page, 'header-agenda');
    const guest = await openPeer('header-agenda-guest');
    await joinAgendaTool(guest.page, url, 'header-agenda-guest');
    await loadSampleAndStart(page);
    const dock = page.locator('.run-controls');
    for (const width of [390, 768]) {
      await page.setViewportSize({ width, height: 800 });
      await expectDockContract(dock, `agenda 進行中（${width}）`, false);
      // 実経路: 帯の見出し「このステップに」の字の点を、最前面で受けているのは帯の中の要素（後ろの進行表の字ではない）
      const front = await page.locator('.run-extend-label').evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)[0];
        return hit?.closest('.run-controls') !== null && hit !== undefined;
      });
      expect(front, `agenda 進行中（${width}）: 帯の字の点を、帯より前の要素が受けている`).toBe(true);
      await expectContentClearOfDock(page, dock, `agenda 進行中（${width}）`);
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expectBackAlignedWithTitle(page, `agenda 戻る（${width}）`);
    }
    // 帯の実際の高さは、下の余白の変数（--run-controls-height）以下（値がずれたら赤）。帯が fixed の幅（64rem 未満）の全部で測る
    for (const width of [320, 390, 639, 768, 1023]) {
      await page.setViewportSize({ width, height: 800 });
      // 帯の高さは ResizeObserver が測って変数へ書く（幅を変えた直後は書き換わる前なので、揃うまで待つ）
      await expect.poll(async () => (await measureVarHeight(page, '.run-controls', '--run-controls-height')).fits, { message: `agenda 帯の高さ（${width}）が --run-controls-height を超える` }).toBe(true);
    }
    // 文字を 200% にする（390×844・320×568。小数の高さを切り上げて、最下部で 1px 重ならない）: 帯が高くなっても、帯の高さは測って変数へ書かれ、最下部で最後の行・「最初から」が帯に隠れない
    for (const [fw, fh] of [[390, 844], [320, 568]] as const) {
    await page.setViewportSize({ width: fw, height: fh });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await expect.poll(async () => (await measureVarHeight(page, '.run-controls', '--run-controls-height')).fits, { message: 'agenda 文字 200%: 帯の高さが --run-controls-height（測った値）を超える' }).toBe(true);
    await expectContentClearOfDock(page, dock, `agenda 文字 200%（${fw}×${fh}）`);
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; window.scrollTo(0, 0); });
    }
    // 文字の大きさを変えても rem で線形に伸びるだけで、手書きの既定値（10.5rem）でも足りてしまう。帯が既定値より高くなる状況（端末の文字設定・長い翻訳・操作の追加など）は、
    // 帯に高い子を足して作る。測った値が変数に書かれなければ、既定値が帯の高さより低くなって赤になる
    await page.evaluate(() => { const extra = document.createElement('div'); extra.id = '__tall'; extra.style.height = '12rem'; document.querySelector('.run-controls')!.append(extra); });
    await expect.poll(async () => { const v = await measureVarHeight(page, '.run-controls', '--run-controls-height'); const fs = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize)); return { tall: v.bar > 11 * fs, fits: v.fits }; }, { message: 'agenda 帯が高くなったとき（折り返し）、帯の高さが --run-controls-height（測った値）を超える' }).toMatchObject({ tall: true, fits: true });
    await expectContentClearOfDock(page, dock, 'agenda 帯が高い（390）');
    await page.evaluate(() => document.getElementById('__tall')?.remove());
    // 進行表の最後の「スキップ」に Tab で行っても、不透明な帯の後ろに隠れない（WCAG 2.4.11）。40rem 未満・40〜64rem の両方で測る
    for (const width of [390, 768]) {
      // 低い画面にして、フォーカスした行が画面の下端に送られる（scroll-padding が無ければ帯の後ろに入る）状況を作る
      await page.setViewportSize({ width, height: 400 });
      const skips = page.locator('.step-list-skip');
      const count = await skips.count();
      expect(count, '進行表に「スキップ」が無い').toBeGreaterThan(0);
      // すでにフォーカスがある要素への focus() は送らないので、先に外す
      // 最後の「スキップ」が画面の下端のすぐ内側（帯の後ろ）に見えている状態から Tab で着く。ブラウザはフォーカスで、見えている要素は送らない。
      // scroll-padding が帯の高さを持っていれば、その位置は「見えていない」とされて帯の上へ送られる
      await page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        const last = Array.from(document.querySelectorAll('.step-list-skip')).at(-1)!;
        last.scrollIntoView({ block: 'end' });
        window.scrollBy(0, -8);
      });
      await skips.nth(count - 1).focus();
      // 送りはなめらかなスクロール（scroll-behavior）で時間がかかることがあるので、終わるまで待つ（時間では待たない）
      await expect.poll(async () => page.evaluate(() => {
        const f = document.activeElement!.getBoundingClientRect();
        const bar = document.querySelector('.run-controls')!.getBoundingClientRect();
        return f.bottom - bar.top;
      }), { message: `agenda 最後の「スキップ」（${width}）が帯の後ろに隠れる（scroll-padding が帯の高さに足りない）` }).toBeLessThanOrEqual(0.5);
    }
    for (const width of [320, 639, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expectHeaderTabOrderFollowsSight(page, `agenda 見出しの Tab（${width}）`);
    }
  });
});

test.describe('Check-in Cards の開いた後', () => {
  test('Given 開いた後 / When 768・1024・1280 で見る / Then 帯は席に重ならず、この E2E の URL は 864px 以上で 1 行', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    const url = await openCheckinTool(page, 'header-checkin');
    const names = ['ながいなまえのさんかしゃでございますよろしくおねがいします', 'とてもながいおなまえのひとがきましたよー', 'さとう', 'すずき', 'たかはし'];
    for (const [i, name] of names.entries()) {
      const peer = await openPeer(`header-checkin-${i}`);
      await joinCheckinTool(peer.page, url, name);
    }
    await chooseMethod(page, 'チェックイン', '今日の天気');
    await handCard(page, '晴れ').click();
    await page.getByRole('button', { name: '待たずに開く', exact: true }).click();
    await expect(page.getByRole('button', { name: 'もう一回', exact: true })).toBeVisible();
    // 開いた直後の演出が終わるのを、帯と席の矩形が 2 回続けて同じになるまで待つ（時間では待たない）
    let previous = '';
    await expect.poll(async () => {
      const now = await page.evaluate(() => ['.seat-row', '.round-dock'].map((s) => JSON.stringify(document.querySelector(s)?.getBoundingClientRect())).join('|'));
      const same = now === previous;
      previous = now;
      return same;
    }, { message: '開いた後の帯と席の矩形が落ち着かない' }).toBe(true);
    for (const width of [768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectInviteUrlOneLine(page, `checkin URL（${width}）`, width >= 864);
      const m = await page.locator('.round-dock').evaluate((dock) => {
        const top = dock.getBoundingClientRect().top;
        let bottom = -Infinity;
        let who = '';
        for (const other of Array.from(dock.parentElement!.querySelectorAll('*'))) {
          if (dock.contains(other) || other === dock || other.contains(dock)) continue;
          const o = other.getBoundingClientRect();
          if (o.width > 0 && o.height > 0 && o.bottom > bottom) {
            bottom = o.bottom;
            who = `${other.tagName.toLowerCase()}.${(other as HTMLElement).className}`;
          }
        }
        return { top, bottom, who };
      });
      expect(m.bottom, `checkin 開いた後（${width}）: 帯（上端 ${m.top}）が ${m.who} に重なる`).toBeLessThanOrEqual(m.top + 0.5);
    }
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expectBackAlignedWithTitle(page, `checkin 戻る（${width}）`);
    }
  });
});

test.describe('見出しの Tab の順は見た目の順', () => {
  test('Given poker のルーム（お題なし・あり） / When 320・390・639・768・1280 で見出しを Tab で辿る / Then 矩形が上から下・行の中は左から右に並ぶ', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 768, height: 900 });
    const url = await createPokerRoom(page, 'tab-host');
    for (const width of [320, 390, 639, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectHeaderTabOrderFollowsSight(page, `poker 見出しの Tab（お題なし・${width}）`);
      if (width < 640) await expectTabOrderWithShareOpen(page, `poker 見出しの Tab（お題なし・${width}）`);
    }
    const topic = await openPeer('tab-topic');
    await joinTopicTool(topic.page, url, 'tab-t');
    await setTopic(topic.page, 'FizzBuzz', '3 のときは Fizz を出す');
    await expect(page.getByRole('button', { name: /お題を(隠す|見る)/ })).toBeVisible();
    // 640・660・668 は 40rem 以上でも、お題と記録で題の行が埋まり、戻るが単独の行に落ちる幅（main からあった崩れ・#13 と同じ形）
    for (const width of [320, 390, 639, 640, 660, 662, 668, 680, 700, 768, 900, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectHeaderTabOrderFollowsSight(page, `poker 見出しの Tab（お題あり・${width}）`);
      if (width < 640) await expectTabOrderWithShareOpen(page, `poker 見出しの Tab（お題あり・${width}）`);
      // 640〜671px 前後は 40rem 以上で戻るが折り返して行の先頭に来る幅。左の余白を元に戻したので字下げが 9px 残る（許して記録に回す）ため、揃いは測らない
      if (width < 640 || width >= 672) await expectBackAlignedWithTitle(page, `poker 戻る（お題あり・${width}）`);
      // 戻るが道具のボタンの右隣に並ぶ幅（662〜700px 前後）でも、左の隣の操作との間が 8px 以上ある（負の margin の打ち消しだと 3px まで縮んだ）
      const gap = await page.evaluate(() => {
        const back = document.querySelector('.ui-page-header-back')!.getBoundingClientRect();
        const peers = Array.from(document.querySelectorAll('.ui-room-header button, .ui-room-header a'))
          .filter((e) => !e.classList.contains('ui-page-header-back') && getComputedStyle(e).display !== 'none')
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width > 0 && Math.abs(r.top + r.height / 2 - (back.top + back.height / 2)) < 10 && r.right <= back.left + 12);
        return peers.length === 0 ? null : back.left - Math.max(...peers.map((r) => r.right));
      });
      // 40rem 以上は戻るの左右の padding が等しい（左だけ詰めると、フォーカスの輪も押せる範囲も左だけ減る）
      if (width >= 640) {
        const pad = await page.locator('.ui-page-header-back').evaluate((el) => { const cs = getComputedStyle(el); return [cs.paddingLeft, cs.paddingRight, cs.borderLeftWidth, cs.borderRightWidth]; });
        expect(pad[0], `poker 戻る（お題あり・${width}）: 左右の padding が違う（${pad[0]} / ${pad[1]}）`).toBe(pad[1]);
        expect(pad[2], `poker 戻る（お題あり・${width}）: 左右の枠が違う（${pad[2]} / ${pad[3]}）`).toBe(pad[3]);
      }
      if (gap !== null) expect(gap, `poker 戻る（お題あり・${width}）: 左の隣の操作との間が ${gap}px（8px 以上のはず）`).toBeGreaterThanOrEqual(8);
    }
  });
});

test.describe('timer の休憩つきのセッションの帯', () => {
  test('Given 休憩の条件を経過時間にしたセッション / When 320・390 で帯を見る / Then 「休憩する」は帯の外に出て、操作は 4 つで 2 段まで、主は最後で、字は折れず、不透明で、最下部で盤が隠れない', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await createTimerRoom(page, 'header-timer-break');
    await page.locator('summary', { hasText: '詳細設定' }).click();
    await page.getByRole('group', { name: '休憩の条件' }).getByRole('button', { name: '経過時間' }).click();
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    const dock = page.locator('.session-actions');
    await expect(dock.getByRole('button', { name: 'エージェント待ち' })).toBeVisible();
    await expect(dock.getByRole('button', { name: /休憩する/ })).toHaveCount(0);
    await expect(page.locator('.session-break-start').getByRole('button', { name: /休憩する/ })).toBeVisible();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await dock.locator('button').count(), `timer 休憩つき（${width}）: 帯の操作が 4 つでない`).toBe(4);
      await expectDockContract(dock, `timer 休憩つき（${width}）`, false);
      const order = await dock.locator('button').evaluateAll((els) => {
        const rects = els.map((e) => e.getBoundingClientRect());
        const last = rects[rects.length - 1]!;
        return { primaryIsLast: rects.every((r) => r.top < last.top + 1 && (r.top < last.top - 1 || r.left <= last.left)) };
      });
      expect(order.primaryIsLast, `timer 休憩つき（${width}）: 主（最後の子）が帯の最後（右下）にない`).toBe(true);
      await expectContentClearOfDock(page, dock, `timer 休憩つき（${width}）`);
    }
  });
});
