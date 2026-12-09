/**
 * timer の映す画面（`?view=display`・#736・#768）の大きさの格子。タグ無し（`local` 専用）。
 *
 * #768 のレビュー 1〜3 で、同じ型の穴（札・行が画面の外へ切れる／数字が境目で跳ぶ）が、別の大きさで 3 回続けて出た。
 * 境目（メディアクエリ）を足して塞ぐ直しをやめ、大きさを札の器の幅・高さから連続に決める作りに替えた（`display.css`）。
 * ここは、**作りが替わっても同じ型の穴が戻らない**ことを、大きさの格子で確かめる:
 *
 * - 幅 12 通り × 高さ 11 通り（縦長・横長・正方形が入る）の全部で、ページの高さ＝画面の高さ・横のはみ出し 0・
 *   人の札と接続の行が画面の中・札どうしが重ならない・数字が札の中・名前が切れない（名前は短い 2 字と、上限の 40 字の 2 通り）
 * - 文字 200%: 320×568・640×360・768×432・1280×720・1920×1080 で、横にはみ出さず字が切れない
 * - 数字の連続: 縦横比の境目の前後（800×1000 と 801×1000 ほか）で数字の高さが 10% 以内、
 *   幅・高さを 25px ずつ増やしても数字が縮まない（段差が無い）
 *
 * 画面の大きさを変えたあと、配置が落ち着く（続けて同じ測定になる）のを待ってから測る。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { openDisplayPage, startGlanceSession } from '../support/timer-glance';

const WIDTHS = [320, 360, 390, 480, 640, 768, 800, 1024, 1280, 1600, 1920, 2560] as const;
const HEIGHTS = [360, 500, 568, 640, 700, 800, 900, 1000, 1080, 1366, 1440] as const;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Measure {
  readonly iw: number;
  readonly ih: number;
  readonly scrollHeight: number;
  readonly scrollWidth: number;
  readonly body: Box;
  readonly digits: Box;
  readonly people: readonly Box[];
  readonly conn: Box;
  readonly fontSize: number;
  readonly minNameFont: number;
  readonly minLabelFont: number;
  /** 人の札ごとの、見出しの下端から名前の字の上端までの距離と、名前の字の大きさ */
  readonly groupGaps: readonly { readonly gap: number; readonly nameFont: number }[];
  /** 見出しの中で、行頭に来てしまった長音（ー）の数（「ドライバ／ー」の折れ） */
  readonly chouonAtLineStart: number;
  readonly clipped: readonly string[];
  /** 字が下限 12px で止まり、箱の中で切った名前（物理的な限界。全文は title） */
  readonly floorCut: readonly string[];
}

/** 1 回の評価で、画面の大きさ・札・数字・接続の行・切れた字をまとめて測る。 */
function measure(page: Page): Promise<Measure> {
  return page.evaluate(() => {
    const box = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const one = (sel: string): Element => {
      const el = document.querySelector(sel);
      if (el === null) throw new Error(`${sel} が見つからない`);
      return el;
    };
    const remaining = one('.timer-display-remaining');
    const floorCut: string[] = [];
    const clipped = [...document.querySelectorAll('.timer-display-person')].flatMap((card) => {
      const dd = card.querySelector('.timer-display-person-name')!;
      const span = card.querySelector('.timer-display-person-name-text')!;
      const label = card.querySelector('.timer-display-person-label')!;
      const out: string[] = [];
      // 箱（`dd`）が行を切る・6 行の上限で行が落ちる（字の箱の外へ出る分は 0.25em まで許す）・横にはみ出す
      const nameFont = Number.parseFloat(getComputedStyle(dd).fontSize);
      if (dd.scrollHeight > dd.clientHeight + 1 || span.scrollHeight > span.clientHeight + 0.25 * nameFont || span.scrollWidth > span.clientWidth + 1) {
        // 字が下限（12px）に達していれば、これ以上縮めず箱の中で切る（物理的な限界。全文は `title`・読み上げが持つ）。下限より上で切れるのは崩れ
        if (nameFont <= 0.75 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize) + 0.1 && span.getAttribute('title') === span.textContent) floorCut.push(`名前（${span.textContent ?? ''}）`);
        else out.push(`名前（${span.textContent ?? ''}）`);
      }
      if (label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > card.clientHeight) out.push(`見出し（${label.textContent ?? ''}）`);
      return out;
    });
    const groupGaps = [...document.querySelectorAll('.timer-display-person')].map((card) => {
      const label = card.querySelector('.timer-display-person-label')!.getBoundingClientRect();
      const span = card.querySelector('.timer-display-person-name-text')!.getBoundingClientRect();
      const nameFont = Number.parseFloat(getComputedStyle(card.querySelector('.timer-display-person-name')!).fontSize);
      return { gap: span.top - label.bottom, nameFont };
    });
    // 見出しの字を 1 字ずつ測り、長音が前の字より下の行に来ていれば行頭
    let chouonAtLineStart = 0;
    for (const label of document.querySelectorAll('.timer-display-person-label')) {
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const text = node.textContent ?? '';
        let prevTop: number | null = null;
        for (let i = 0; i < text.length; i += 1) {
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const top = range.getBoundingClientRect().top;
          if (text[i] === 'ー' && prevTop !== null && top > prevTop + 2) chouonAtLineStart += 1;
          prevTop = top;
        }
      }
    }
    return {
      groupGaps,
      chouonAtLineStart,
      minLabelFont: Math.min(...[...document.querySelectorAll('.timer-display-person-label')].map((el) => Number.parseFloat(getComputedStyle(el).fontSize))),
      iw: innerWidth,
      ih: innerHeight,
      scrollHeight: document.documentElement.scrollHeight,
      scrollWidth: document.documentElement.scrollWidth,
      body: box(one('.timer-display-body')),
      digits: box(one('.timer-display-digits')),
      people: [...document.querySelectorAll('.timer-display-person')].map(box),
      conn: box(one('.timer-display-connection')),
      fontSize: Number.parseFloat(getComputedStyle(remaining).fontSize),
      minNameFont: Math.min(...[...document.querySelectorAll('.timer-display-person-name')].map((el) => Number.parseFloat(getComputedStyle(el).fontSize))),
      clipped,
      floorCut,
    };
  });
}

/** 画面の大きさを変え、配置が落ち着く（続けて 3 回同じ測定になる）まで待って測る。 */
async function settle(page: Page, width: number, height: number): Promise<Measure> {
  await page.bringToFront(); // 裏のタブは描画の更新が止まる
  await page.setViewportSize({ width, height });
  await expect.poll(() => page.evaluate(() => `${String(innerWidth)}x${String(innerHeight)}`), { message: '画面の大きさが変わらない' }).toBe(`${String(width)}x${String(height)}`);
  const frames = (): Promise<void> => page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await frames();
  let last = JSON.stringify(await measure(page));
  let same = 0;
  for (let i = 0; i < 60 && same < 3; i += 1) {
    await page.waitForTimeout(30);
    const json = JSON.stringify(await measure(page));
    same = json === last ? same + 1 : 0;
    last = json;
  }
  return JSON.parse(last) as Measure;
}

/**
 * 画面の大きさを変えて測り、崩れがあれば**待ってもう一度測る**（負荷が高いと、変えた直後の測定が前の大きさの配置のままのことがある。
 * 本当に崩れていれば待っても同じなので、2 回目も崩れていれば落とす）。
 */
async function settledProblems(page: Page, width: number, height: number, options: { readonly checkFontSize: boolean; readonly checkHeight: boolean }): Promise<{ readonly m: Measure; readonly problems: string[] }> {
  let m = await settle(page, width, height);
  let problems = problemsOf(m, { checkHeight: options.checkHeight, checkFontSize: options.checkFontSize });
  if (problems.length > 0) {
    await page.waitForTimeout(500);
    m = await settle(page, width, height);
    problems = problemsOf(m, { checkHeight: options.checkHeight, checkFontSize: options.checkFontSize });
  }
  return { m, problems };
}

function overlap(a: Box, b: Box): number {
  const dx = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const dy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return dx > 0.5 && dy > 0.5 ? dx * dy : 0;
}

/** 数字の最低の大きさ。画面の高さの 18%。ただし縦長で幅が決める大きさ（5 字ぶんが札の幅に収まる大きさ。画面の幅の 26% 弱）を超えて求めない。 */
function minFontSize(m: Measure): number {
  return Math.min(0.18 * m.ih, 0.255 * m.iw);
}

/** 画面に収まっているかの問題を、文で集める（空なら問題なし）。 */
function problemsOf(m: Measure, options: { readonly checkHeight: boolean; readonly checkFontSize: boolean }): string[] {
  const out: string[] = [];
  if (options.checkHeight && m.scrollHeight > m.ih + 1) out.push(`ページが画面より ${String(m.scrollHeight - m.ih)}px 高い`);
  if (m.scrollWidth > m.iw + 1) out.push(`横に ${String(m.scrollWidth - m.iw)}px はみ出す`);
  m.people.forEach((p, i) => {
    if (options.checkHeight && p.y + p.height > m.ih + 0.5) out.push(`${String(i)} 枚目の人の札の下端が画面の下で切れる（${String(Math.round(p.y + p.height))} > ${String(m.ih)}）`);
    if (p.y < -0.5 || p.x < -0.5 || p.x + p.width > m.iw + 0.5) out.push(`${String(i)} 枚目の人の札が画面の外へ出る`);
    if (overlap(p, m.body) > 0) out.push(`${String(i)} 枚目の人の札が大きな札に重なる`);
  });
  if (overlap(m.people[0]!, m.people[1]!) > 0) out.push('人の札どうしが重なる');
  if (options.checkHeight && m.conn.y + m.conn.height > m.ih + 0.5) out.push('接続の行が画面の下で切れる');
  if (overlap(m.conn, m.body) > 0 || m.people.some((p) => overlap(m.conn, p) > 0)) out.push('接続の行が札に重なる');
  // 大きさ 0 で「収まっている」ことにならない（器の `cqh` が 0 になって数字が 0px だったのを、はみ出さないと誤って緑にした）
  if (m.fontSize <= 0 || m.digits.width <= 0 || m.digits.height <= 0) out.push(`数字が描かれていない（字 ${String(m.fontSize)}px・箱 ${String(m.digits.width)}×${String(m.digits.height)}）`);
  // 名前・見出しの字は 12px（0.75rem）を割らない（レビュー 4。字の数だけで縮めて 5.9px まで小さくなっていた）
  if (m.minNameFont < 11.9) out.push(`名前の字が小さすぎる（${m.minNameFont.toFixed(1)}px < 12px）`);
  if (m.minLabelFont < 11.9) out.push(`見出しの字が小さすぎる（${m.minLabelFont.toFixed(1)}px < 12px）`);
  const d = m.digits;
  const b = m.body;
  // 数字は大きな札の縦の真ん中（札の高さの 3% 以内。レビュー 4: 1920×1080 で 8.9% 下にずれた）
  const centerDiff = d.y + d.height / 2 - (b.y + b.height / 2);
  if (Math.abs(centerDiff) > 0.03 * b.height) out.push(`数字の中心が札の中心からずれる（${centerDiff.toFixed(0)}px。札の高さの ${((centerDiff / b.height) * 100).toFixed(1)}%）`);
  // 1920×1080 では、作り替えの前と同等以上の大きさ
  if (m.iw === 1920 && m.ih === 1080 && m.fontSize < 260) out.push(`1920×1080 の数字が 260px に届かない（${m.fontSize.toFixed(0)}px）`);
  // 見出しと名前は 1 つのまとまり（間が名前の字の 0.5 倍以内）。縦に並べた人の札は、幅の 0.8 倍より高くならない
  m.groupGaps.forEach((g, i) => {
    if (g.gap > 0.5 * g.nameFont + 1) out.push(`${String(i)} 枚目の見出しと名前が離れる（${g.gap.toFixed(0)}px > 名前の字 ${g.nameFont.toFixed(0)}px の 0.5 倍）`);
  });
  const stacked = Math.abs(m.people[0]!.y - m.people[1]!.y) < 1;
  if (stacked) {
    m.people.forEach((p, i) => {
      if (p.height > 0.8 * p.width + 1) out.push(`${String(i)} 枚目の人の札が縦に長すぎる（${p.height.toFixed(0)}px > 幅 ${p.width.toFixed(0)}px の 0.8 倍）`);
    });
  }
  if (m.chouonAtLineStart > 0) out.push(`見出しの長音（ー）が行頭に折れる（${String(m.chouonAtLineStart)} か所）`);
  if (d.x < b.x - 1 || d.x + d.width > b.x + b.width + 1 || d.y < b.y - 1 || d.y + d.height > b.y + b.height + 1) out.push('数字が大きな札からはみ出す');
  if (options.checkFontSize && m.fontSize < minFontSize(m) - 0.5) {
    out.push(`数字が小さい（${m.fontSize.toFixed(0)}px < ${minFontSize(m).toFixed(0)}px。画面の高さの ${((m.fontSize / m.ih) * 100).toFixed(1)}%）`);
  }
  for (const c of m.clipped) out.push(`${c}が札の中で切れる`);
  return out;
}

const NAME_CASES = [
  { label: '短い名前（2 字）', host: '山田', guest: '佐藤' },
  { label: '上限の長さの名前（全角 40 字・英字 40 字）', host: 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろ'.slice(0, 40), guest: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ABCD' },
] as const;

test.describe('映す画面は、どの大きさでも画面に収まり、数字が小さくならない', () => {
  for (const nameCase of NAME_CASES) {
    test(`Given ${nameCase.label} / When 幅 12 通り × 高さ 11 通りの全部で開く / Then ページの高さ＝画面の高さ・横はみ出し 0・札と接続の行が画面の中で重ならず、数字が札の中で小さくならない`, async ({ page, openPeer }) => {
      test.setTimeout(420_000);
      await startGlanceSession(page, openPeer, undefined, { host: nameCase.host, guest: nameCase.guest });
      const display = await openDisplayPage(page, page.context());
      await display.emulateMedia({ reducedMotion: 'reduce' });
      const failures: string[] = [];
      let maxOverflow = 0;
      let minRatio = Number.POSITIVE_INFINITY;
      let minShare = Number.POSITIVE_INFINITY;
      let minShareAt = '';
      const floorCuts: string[] = [];
      for (const height of HEIGHTS) {
        for (const width of WIDTHS) {
          const { m, problems } = await settledProblems(display, width, height, { checkFontSize: true, checkHeight: true });
          maxOverflow = Math.max(maxOverflow, m.scrollHeight - m.ih, m.scrollWidth - m.iw);
          minRatio = Math.min(minRatio, m.fontSize / minFontSize(m));
          if (m.fontSize / m.ih < minShare) {
            minShare = m.fontSize / m.ih;
            minShareAt = `${String(width)}×${String(height)}`;
          }
          for (const p of problems) failures.push(`${String(width)}×${String(height)}: ${p}`);
          if (m.floorCut.length > 0) floorCuts.push(`${String(width)}×${String(height)}`);
        }
      }
      console.log(`格子（${nameCase.label}）: はみ出しの最大 ${String(maxOverflow)}px・数字の大きさ／求める大きさの最小 ${minRatio.toFixed(3)}・数字の大きさ／画面の高さの最小 ${(minShare * 100).toFixed(1)}%（${minShareAt}）`);
      console.log(`字が下限 12px で止まり名前を切った大きさ（${nameCase.label}）: ${String(floorCuts.length)} 通り（${floorCuts.join('・')}）`);
      expect(failures, `格子の中の崩れ（${String(failures.length)} 件）`).toEqual([]);
    });
  }

  test('Given 長い名前の映す画面 / When 文字を 200% にして 5 つの大きさで開く / Then 横にはみ出さず、札の字が切れず、札が画面の中', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await startGlanceSession(page, openPeer, undefined, { host: NAME_CASES[1].host, guest: NAME_CASES[1].guest });
    const display = await openDisplayPage(page, page.context());
    await display.emulateMedia({ reducedMotion: 'reduce' });
    await display.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const failures: string[] = [];
    for (const [width, height] of [[320, 568], [640, 360], [768, 432], [1280, 720], [1920, 1080]] as const) {
      const { problems } = await settledProblems(display, width, height, { checkFontSize: false, checkHeight: false });
      for (const p of problems) failures.push(`${String(width)}×${String(height)}（文字 200%）: ${p}`);
    }
    expect(failures, '文字 200% の崩れ').toEqual([]);
  });

  test('Given 映す画面 / When 縦横比の境目の前後の大きさと、幅・高さを 25px ずつ上げた並びを測る / Then 数字の高さの差が 10% 以内で、増やして縮むことが無い', async ({ page, openPeer }) => {
    test.setTimeout(300_000);
    await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, page.context());
    await display.emulateMedia({ reducedMotion: 'reduce' });
    const fontOf = async (width: number, height: number): Promise<number> => {
      await settle(display, width, height);
      await display.waitForTimeout(100); // 変えた直後の測定が前の大きさのままのことがあるので、もう一度測る
      return (await settle(display, width, height)).fontSize;
    };

    // 前後の組（縦横比 4:5 の前後・幅 640 の前後・縦横並びの切り替えの前後）。差は 10% 以内
    for (const [a, b] of [
      [[800, 1000], [801, 1000]],
      [[640, 800], [641, 800]],
      [[1092, 1366], [1093, 1366]],
      [[800, 999], [800, 1000]],
      [[639, 900], [640, 900]],
    ] as const) {
      const fa = await fontOf(a[0], a[1]);
      const fb = await fontOf(b[0], b[1]);
      expect(Math.abs(fa - fb) / Math.max(fa, fb), `${String(a[0])}×${String(a[1])}（${fa.toFixed(0)}px）と ${String(b[0])}×${String(b[1])}（${fb.toFixed(0)}px）で数字の高さが跳ぶ`).toBeLessThanOrEqual(0.1);
    }

    // 幅を 25px ずつ上げる（高さ 900・1000）・高さを 25px ずつ上げる（幅 1200・500）。増やして数字が 3% 以上縮まない・隣との差が 10% 以内
    const sweeps = [
      ...[900, 1000].map((h) => ({ label: `高さ ${String(h)} で幅を上げる`, sizes: range(320, 1920, 25).map((w) => [w, h] as const) })),
      ...[1200, 500].map((w) => ({ label: `幅 ${String(w)} で高さを上げる`, sizes: range(360, 1440, 25).map((h) => [w, h] as const) })),
    ];
    const failures: string[] = [];
    for (const sweep of sweeps) {
      let previous: number | null = null;
      for (const [w, h] of sweep.sizes) {
        const f = await fontOf(w, h);
        if (previous !== null) {
          if (f < previous * 0.97) failures.push(`${sweep.label}: ${String(w)}×${String(h)} で数字が縮んだ（${previous.toFixed(0)} → ${f.toFixed(0)}px）`);
          if (Math.abs(f - previous) / Math.max(f, previous) > 0.1) failures.push(`${sweep.label}: ${String(w)}×${String(h)} で数字が跳ぶ（${previous.toFixed(0)} → ${f.toFixed(0)}px）`);
        }
        previous = f;
      }
    }
    expect(failures, '数字の連続').toEqual([]);
  });
});

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let v = from; v <= to; v += step) out.push(v);
  return out;
}
