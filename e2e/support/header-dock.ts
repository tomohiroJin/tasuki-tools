/**
 * ルーム画面の共通の見出しと、下端の帯を測る補助（#554・親 #479）。
 * `header-and-dock.spec.ts`・`agenda-projection-dock.spec.ts`・`header-invite-rows.spec.ts` が使う（#723 で spec から移した）。
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { MIN_URL_CHARS_PER_LINE, measureHeader } from './header-rows';

/** 見出しの全体の高さの上限（px）。poker の 320px で、題・戻る＋記録する・仲間を招くの 3 段（実測 124px）に収める。以前は 4 段で約 230px。 */
export const HEADER_MAX_HEIGHT = 140;

/** 40rem 未満の帯の操作の段数の上限。 */
export const DOCK_MAX_ROWS = 2;

/** 帯の上端の内側の余白の下限（`--space-2`）。 */
export const DOCK_MIN_PADDING_TOP = 8;

export async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label}: 横に溢れる`).toBe(true);
}

/**
 * 招待の URL の箱が、隣のボタンと同じ行なら縦の中心が揃い、画面の外へ出ない（幅によらない）。`oneLine` を true にすると、1 行ぶんの高さであることも見る
 * （この E2E の短い URL が 1 行に収まるのは 864px 以上。URL が長ければもっと広い幅が要る。それより狭い幅は見出しを高くしないため行の中で折り返してよい）。
 */
export async function expectInviteUrlOneLine(page: Page, label: string, oneLine = true): Promise<void> {
  const m = await page.locator('.ui-room-header-invite .ui-invite-url').first().evaluate((el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const fontSize = parseFloat(cs.fontSize);
    const lineHeight = Number.isNaN(parseFloat(cs.lineHeight)) ? fontSize * 1.6 : parseFloat(cs.lineHeight);
    const frame = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    const button = el.parentElement?.querySelector('button');
    const b = button?.getBoundingClientRect();
    return {
      height: r.height,
      oneLine: lineHeight + frame,
      right: r.right,
      viewport: innerWidth,
      sameRow: b !== undefined && Math.abs(b.top - r.top) < r.height,
      centerGap: b === undefined ? 0 : Math.abs(b.top + b.height / 2 - (r.top + r.height / 2)),
    };
  });
  if (oneLine) expect(m.height, `${label}: URL の箱が 1 行に収まらない（${m.height}px）`).toBeLessThanOrEqual(m.oneLine + 1);
  expect(m.right, `${label}: URL の箱が画面の外へ出る`).toBeLessThanOrEqual(m.viewport + 0.5);
  if (m.sameRow) expect(m.centerGap, `${label}: URL の箱が隣のボタンと縦の中心で揃わない`).toBeLessThanOrEqual(2);
}

/**
 * 戻る導線の字の左端が、題の字の左端と揃う（40rem 未満・戻るが行の先頭に落ちたとき）。
 * 戻るが道具のボタンと同じ行に並ぶときは、先頭ではないので揃えを求めず、ボタンの右端との字の間が 12px 以上あることを見る。
 */
export async function expectBackAlignedWithTitle(page: Page, label: string): Promise<void> {
  const m = await page.evaluate(() => {
    const h1 = document.querySelector('.ui-room-header h1');
    const back = document.querySelector('.ui-room-header .ui-page-header-back');
    if (!h1 || !back) return null;
    const ink = (el: Element): DOMRect => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect();
    };
    const b = back.getBoundingClientRect();
    const peers = Array.from(document.querySelectorAll('.ui-room-header button, .ui-room-header a, .ui-room-header h1'))
      .filter((e) => e !== back && getComputedStyle(e).display !== 'none')
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && Math.abs(r.top + r.height / 2 - (b.top + b.height / 2)) < 10 && r.left < b.left);
    return { title: ink(h1).left, back: ink(back).left, previousRight: peers.length === 0 ? null : Math.max(...peers.map((r) => r.right)) };
  });
  expect(m, `${label}: 題か戻るが描かれていない`).not.toBeNull();
  if (m!.previousRight === null) {
    expect(Math.abs(m!.back - m!.title), `${label}: 戻るの字の左端（${m!.back}）が題（${m!.title}）と揃わない`).toBeLessThanOrEqual(1);
  } else {
    expect(m!.back - m!.previousRight, `${label}: 戻るの字が左のボタンに近すぎる`).toBeGreaterThanOrEqual(12);
  }
}

/**
 * 見出しの中を Tab で順に辿り、フォーカスした要素の矩形が目の順（上端の行ごとに上から、行の中は左から右）に並ぶ。
 * `order` で目の順だけを変えると、Tab・読み上げの順が見た目と食い違う（WCAG 2.4.3・1.3.2）。
 */
export async function expectHeaderTabOrderFollowsSight(page: Page, label: string, minStops = 2): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
  // Chromium の「次に Tab が進む起点」は body.focus() では戻らない。見出しの直前に tabindex=-1 の一時の要素を置いてフォーカスし、そこから辿る
  await page.evaluate(() => {
    const header = document.querySelector('.ui-room-header')!;
    const start = document.createElement('span');
    start.id = '__tab-start';
    start.tabIndex = -1;
    header.before(start);
    start.focus();
  });
  const stops: Array<{ name: string; top: number; left: number; height: number }> = [];
  for (let i = 0; i < 30; i += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || !el.closest('.ui-room-header')) return null;
      const r = el.getBoundingClientRect();
      return { name: (el.textContent ?? '').trim().slice(0, 20), top: r.top, left: r.left, height: r.height };
    });
    if (stop === null) {
      if (stops.length > 0) break;
      continue;
    }
    stops.push(stop);
  }
  await page.evaluate(() => document.getElementById('__tab-start')?.remove());
  expect(stops.length, `${label}: 見出しの中で Tab が止まる所が ${stops.length} 個`).toBeGreaterThanOrEqual(minStops);
  for (let i = 1; i < stops.length; i += 1) {
    const a = stops[i - 1]!;
    const b = stops[i]!;
    const sameRow = Math.abs(a.top + a.height / 2 - (b.top + b.height / 2)) < Math.min(a.height, b.height) / 2;
    const ok = sameRow ? b.left > a.left : b.top > a.top;
    expect(ok, `${label}: Tab が「${a.name}」(${Math.round(a.left)},${Math.round(a.top)}) → 「${b.name}」(${Math.round(b.left)},${Math.round(b.top)}) と見た目の順に進まない`).toBe(true);
  }
}

/** 40rem 未満で「仲間を招く」を開いた後（招待の欄が増えた後）でも、見出しの全部の Tab の順が見た目の順であることを見る。閉じて戻す。 */
export async function expectTabOrderWithShareOpen(page: Page, label: string): Promise<void> {
  const toggle = page.getByRole('button', { name: '仲間を招く' });
  // 40rem 未満で見えなければ失敗（黙って戻らない）。呼び出し側は 40rem 未満の幅でだけ呼ぶ
  await expect(toggle, `${label}: 「仲間を招く」が見えない`).toBeVisible();
  await toggle.click();
  await expect(page.getByRole('button', { name: '招待リンクをコピー' })).toBeVisible();
  await expectHeaderTabOrderFollowsSight(page, `${label}・招待を開いた`, 4);
  await toggle.click();
  await expect(page.getByRole('button', { name: '招待リンクをコピー' })).toBeHidden();
}

/**
 * 数える集合（hidden・.ui-visually-hidden・select・.ui-actions-start を除く）と最後を決める集合が同じであること。
 * 帯の実物に無い並び（[副, 副, 主, 控えの包み] と [主, 選択欄]・[副, 主, 選択欄]・[副, 主, hidden, 主]）を一時の帯に作り、数えた奇数の最後が全幅になるか・偶数なら半分かを測る。
 */
export async function expectLastCountedButtonFullWidth(page: Page, label: string): Promise<void> {
  const cases = await page.evaluate(() => {
    const build = (kinds: string[]): { counted: number; ratios: number[]; inner: number } => {
      const dock = document.createElement('div');
      dock.className = 'ui-actions ui-actions--dock';
      for (const k of kinds) {
        let el: HTMLElement;
        if (k === 'select') el = document.createElement('select');
        else if (k === 'start') {
          el = document.createElement('div');
          el.className = 'ui-actions-start';
          el.innerHTML = '<button type="button" class="ui-button ui-button--quiet">控え</button>';
        } else {
          const button = document.createElement('button');
          button.type = 'button';
          el = button;
          el.className = 'ui-button ui-button--secondary';
          el.textContent = k === 'hidden' ? '隠す' : '操作';
          if (k === 'hidden') el.hidden = true;
        }
        dock.append(el);
      }
      (document.querySelector('main') ?? document.body).append(dock);
      const cs = getComputedStyle(dock);
      const inner = dock.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const counted = Array.from(dock.children).filter((c) => c.tagName === 'BUTTON' && !(c as HTMLElement).hidden);
      const ratios = counted.map((c) => c.getBoundingClientRect().width / inner);
      dock.remove();
      return { counted: counted.length, ratios, inner };
    };
    return {
      startLast: build(['btn', 'btn', 'btn', 'start']),
      selectLast: build(['btn', 'select']),
      hiddenMid: build(['btn', 'btn', 'hidden', 'btn']),
      evenWithStart: build(['btn', 'btn', 'start']),
    };
  });
  const lastFull = (c: { ratios: number[] }): number => c.ratios.at(-1)!;
  expect(lastFull(cases.startLast), `${label}: [操作, 操作, 操作, 控えの包み] の奇数の最後の操作が全幅でない`).toBeGreaterThanOrEqual(0.95);
  expect(lastFull(cases.selectLast), `${label}: [操作, 選択欄] の最後の操作が全幅でない`).toBeGreaterThanOrEqual(0.95);
  // 選択欄・控えの包みを先頭以外に置く並び（[操作, 選択欄, 操作, 操作] など）は約束の外（README）: 前の行に空きのマスが残って段が増えるので、通ることを固めない
  expect(lastFull(cases.hiddenMid), `${label}: [操作, 操作, hidden, 操作] の奇数の最後の操作が全幅でない`).toBeGreaterThanOrEqual(0.95);
  expect(lastFull(cases.evenWithStart), `${label}: 偶数（2 つ）の最後が全幅になっている（半分のはず）`).toBeLessThan(0.7);
}

/**
 * 帯のすぐ上の操作へ Tab で移ったとき、その操作が帯に隠れない（WCAG 2.4.11）。帯より前の DOM の最後のフォーカスできる要素を、画面の下端のすぐ内側（帯の後ろ）に
 * 見えている状態から Tab の送りで着ける（見えている要素はブラウザが送らないので、scroll-padding が帯の高さを持っていなければ帯の後ろに残る）。
 */
export async function expectNothingJustAboveDockHidden(page: Page, dockSelector: string, label: string): Promise<void> {
  // 低い画面にして、帯のすぐ上の操作が画面の下端の帯の範囲に入るまでスクロールできるようにする（終わったら戻す）
  const original = page.viewportSize()!;
  await page.setViewportSize({ width: original.width, height: 420 });
  await page.evaluate((sel) => {
    const el = document.querySelector(sel)!;
    const all = Array.from(document.querySelectorAll<HTMLElement>('button, a[href], select, input, textarea, [tabindex]:not([tabindex="-1"])'))
      .filter((e) => !el.contains(e) && (e.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 && e.getBoundingClientRect().height > 0 && !e.closest('[inert]'));
    const target = all.at(-1)!;
    target.id = '__above-dock';
    (document.activeElement as HTMLElement | null)?.blur();
    // 帯の高さの範囲のうち、6rem（旧い余白）では「見えている」とされ、帯の高さの余白なら「見えていない」とされる位置（下端から 120px）に置く
    target.scrollIntoView({ block: 'nearest' });
    window.scrollBy(0, target.getBoundingClientRect().bottom - (innerHeight - 120));
  }, dockSelector);
  await page.locator('#__above-dock').focus();
  await expect.poll(async () => page.evaluate((sel) => {
    const f = document.getElementById('__above-dock')!.getBoundingClientRect();
    return f.bottom - document.querySelector(sel)!.getBoundingClientRect().top;
  }, dockSelector), { message: `${label}: 帯のすぐ上の操作が帯の後ろに隠れる（scroll-padding が帯の高さに足りない）` }).toBeLessThanOrEqual(0.5);
  await page.evaluate(() => document.getElementById('__above-dock')?.removeAttribute('id'));
  await page.setViewportSize(original);
}

export interface DockFacts {
  rows: number;
  height: number;
  paddingTop: number;
  /** 帯の中のボタンの字の行数の最大（字が折れていれば 2 以上）。 */
  maxTextLines: number;
  /** 操作（ボタン）が奇数で選択欄が無いとき、最後の主の幅 ÷ 帯の内側の幅。それ以外は null。 */
  lastPrimaryRatio: number | null;
  /** 選択欄があるとき、先頭にあるか・続く操作の数（約束は「先頭に置く・続く操作は 2 つまで」）。 */
  selectFirst: boolean;
  hasSelect: boolean;
  selectThenOthers: number;
  alpha: number;
  backgroundImage: string;
  position: string;
}

/** 帯の操作の段数（直接の子のうちボタンと選択欄の、縦の位置の種類）・高さ・上の余白・地の不透明さ。 */
export async function dockFacts(dock: Locator): Promise<DockFacts> {
  return dock.evaluate((el) => {
    const cs = getComputedStyle(el);
    const tops: number[] = [];
    let maxTextLines = 0;
    // 部品の帯（.ui-actions--dock）は、CSS の数え方と同じ直下の子だけ（hidden・.ui-visually-hidden・.ui-actions-start の包みを除く）。倣う画面の帯は群の中のボタンを数える
    const direct = el.classList.contains('ui-actions--dock');
    const candidates = direct
      ? Array.from(el.querySelectorAll(':scope > :not([hidden]):not(.ui-visually-hidden):not(.ui-actions-start)'))
      : Array.from(el.querySelectorAll('button, select, a'));
    const counted = direct ? candidates.filter((c) => c.tagName !== 'SELECT') : [];
    const kids = candidates.filter((c) => ['BUTTON', 'SELECT', 'A'].includes(c.tagName));
    const selectFirst = kids.every((c, i) => c.tagName !== 'SELECT' || i === 0);
    const selectThenOthers = kids.some((c) => c.tagName === 'SELECT') ? kids.length - 1 : 0;
    for (const child of kids) {
      const r = child.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (child.tagName === 'BUTTON') {
        // 字の行数: 字のノードの矩形の縦の位置の種類（アイコンの svg は数えない）
        const lineTops: number[] = [];
        const walker = document.createTreeWalker(child, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if ((n.textContent ?? '').trim() === '') continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const lr of Array.from(range.getClientRects())) {
            if (!lineTops.some((t) => Math.abs(t - lr.top) < lr.height / 2)) lineTops.push(lr.top);
          }
        }
        maxTextLines = Math.max(maxTextLines, lineTops.length);
      }
      if (!tops.some((t) => Math.abs(t - r.top) < r.height / 2)) tops.push(r.top);
    }
    const match = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor);
    const parts = match ? match[1]!.split(/[,/ ]+/).filter(Boolean) : [];
    const inner = el.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return {
      selectFirst,
      selectThenOthers,
      // 部品の帯は CSS と同じ集合（hidden・.ui-visually-hidden・select・.ui-actions-start を除く直下の子）の奇数の最後を測る。倣う画面の帯は測らない
      lastPrimaryRatio: direct && counted.length % 2 === 1 ? (counted.at(-1)!.getBoundingClientRect().width / inner) : null,
      hasSelect: kids.some((c) => c.tagName === 'SELECT'),
      rows: tops.length,
      height: el.getBoundingClientRect().height,
      paddingTop: parseFloat(cs.paddingTop),
      maxTextLines,
      alpha: parts.length >= 4 ? parseFloat(parts[3]!) : match ? 1 : 0,
      backgroundImage: cs.backgroundImage,
      position: cs.position,
    };
  });
}

/** 40rem・64rem 未満の帯が約束（不透明・上の余白・段数）を守る。 */
export async function expectDockContract(dock: Locator, label: string, wholeWidthPrimary = true, maxRows = DOCK_MAX_ROWS): Promise<void> {
  const f = await dockFacts(dock);
  expect(f.alpha, `${label}: 帯の地が不透明でない（α=${f.alpha}）。字の後ろに中身が透ける`).toBe(1);
  expect(f.backgroundImage, `${label}: 帯の地に透明へ溶けるグラデーションがある`).toBe('none');
  expect(f.paddingTop, `${label}: 帯の上端の内側の余白が ${DOCK_MIN_PADDING_TOP}px 未満`).toBeGreaterThanOrEqual(DOCK_MIN_PADDING_TOP);
  expect(f.selectFirst, `${label}: 選択欄が帯の先頭にない（約束は先頭に置く）`).toBe(true);
  expect(f.selectThenOthers, `${label}: 選択欄の後ろの操作が ${f.selectThenOthers} 個（選択欄があれば 2 つまで）`).toBeLessThanOrEqual(2);
  expect(f.maxTextLines, `${label}: 帯のボタンの字が ${f.maxTextLines} 行に折れている`).toBeLessThanOrEqual(1);
  if (f.lastPrimaryRatio !== null && wholeWidthPrimary) {
    expect(f.lastPrimaryRatio, `${label}: 奇数の最後の主が全幅の段でない（帯の内側の幅の ${f.lastPrimaryRatio}）`).toBeGreaterThanOrEqual(0.95);
  }
  expect(f.rows, `${label}: 帯の操作が ${f.rows} 段（${maxRows} 段まで）`).toBeLessThanOrEqual(maxRows);
}

/**
 * 最下部までスクロールしたとき、帯の前の中身の最下端が帯の上端より上にある（覆われた中身が最後まで見える）。
 * **何を測っているか**: 矩形だけで測る（計算値に頼らない）。fixed の帯（agenda）は流れの外なので、帯より後ろの DOM も含めた全部の中身の下端を見る。
 * sticky の帯（poker・timer）は流れの中にあり、最下部では帯が流れの終わりに来るので、帯の直前までの中身（帯より前の DOM）の下端が帯の上端以下であることを見る。
 * 帯に負の margin-block-start や transform を足すと、帯が前の中身に重なって赤になる（変異 1291）。
 * **何を測っていないか**: sticky の帯が流れの外へ出る欠陥（position の変更）は、`buttons.spec.ts`・`buttons-timer.spec.ts` の「帯が下端に留まる」が見る。
 */
export async function expectContentClearOfDock(page: Page, dock: Locator, label: string): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const m = await dock.evaluate((el) => {
    const parent = el.parentElement!;
    const fixed = getComputedStyle(el).position === 'fixed';
    let contentBottom = -Infinity;
    let who = '';
    for (const other of Array.from(parent.querySelectorAll('*'))) {
      if (el.contains(other) || other === el) continue;
      if (['absolute', 'fixed'].includes(getComputedStyle(other).position)) continue;
      // sticky の帯は、帯より後ろの DOM（timer の休憩の注記など）を覆わない。帯より前の DOM は、帯の祖先でも子孫でもないものだけ見る
      if (!fixed && !(other.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if (other.contains(el)) continue;
      const o = other.getBoundingClientRect();
      if (o.width > 0 && o.height > 0 && o.bottom > contentBottom) {
        contentBottom = o.bottom;
        who = `${other.tagName.toLowerCase()}.${(other as HTMLElement).className}`;
      }
    }
    return { top: el.getBoundingClientRect().top, contentBottom, who };
  });
  expect(m.contentBottom, `${label}: 最下部で中身（${m.who}）が帯に隠れる（帯の上端 ${m.top}）`).toBeLessThanOrEqual(m.top + 0.5);
}

/**
 * 帯の高さ（`selector` の border-box）と、その高さを書く CSS 変数（`variable`）の長さを測る。変数が空・0 のとき `limit` は 0 で、`fits` は false（空振りで通さない）。
 */
export async function measureVarHeight(page: Page, selector: string, variable: string): Promise<{ bar: number; limit: number; fits: boolean }> {
  return page.evaluate(([sel, name]) => {
    const bar = document.querySelector(sel as string)!.getBoundingClientRect().height;
    const probe = document.createElement('div');
    probe.style.height = getComputedStyle(document.documentElement).getPropertyValue(name as string).trim();
    document.body.append(probe);
    const limit = probe.getBoundingClientRect().height;
    probe.remove();
    return { bar, limit, fits: limit > 0 && bar <= limit + 0.01 };
  }, [selector, variable]);
}

/** 映す表示の帯を、実際の操作（マウスを端へ・フォーカスを外す）で隠し、消えるまで待つ。前の画面の大きさの状態を持ち越さない。 */
export async function hideStrip(page: Page, strip: Locator): Promise<void> {
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(strip).not.toHaveClass(/is-shown/, { timeout: 8000 });
  await page.waitForTimeout(100);
}

/** 招待の行を開く（40rem 未満は「仲間を招く」でたたまれている）。 */
export async function openInviteRow(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: '仲間を招く' });
  if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}

/**
 * 見出しが main より悪くならない。物差しは px でなく段数（`support/header-rows.ts`）: 段数が main 以下、かつ URL の 1 行が 16 字以上（`chars` を false にすると段数だけ）。
 * `basis` を渡すと、URL の基準の幅（flex-basis）をその px にして測る（基準が崖から離れていることを見る）。
 */
export async function expectHeaderNotWorse(page: Page, label: string, url: string | null, mainRows: number, chars = true, basis: number | null = null): Promise<void> {
  if (basis !== null) await page.evaluate((px) => { (document.querySelector('.ui-room-header-invite .ui-invite-url') as HTMLElement).style.flexBasis = `${px}px`; }, basis);
  const m = await measureHeader(page, url);
  if (basis !== null) await page.evaluate(() => { (document.querySelector('.ui-room-header-invite .ui-invite-url') as HTMLElement).style.flexBasis = ''; });
  expect(m.rows, `${label}: 見出しの段数が main（${mainRows} 段）より多い（${m.rows} 段・高さ ${Math.round(m.height)}px）`).toBeLessThanOrEqual(mainRows);
  if (chars) expect(m.urlChars, `${label}: URL の 1 行が ${MIN_URL_CHARS_PER_LINE} 字に満たない（${m.urlChars.toFixed(1)} 字・${m.urlLines} 行）`).toBeGreaterThanOrEqual(MIN_URL_CHARS_PER_LINE);
}
