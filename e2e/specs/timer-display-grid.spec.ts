/**
 * timer の映す画面（`?view=display`・#736・#768）の大きさの格子。タグ無し（`local` 専用）。
 *
 * #768 のレビュー 1〜3 で、同じ型の穴（札・行が画面の外へ切れる／数字が境目で跳ぶ）が、別の大きさで 3 回続けて出た。
 * 境目（メディアクエリ）を足して塞ぐ直しをやめ、大きさを札の器の幅・高さから連続に決める作りに替えた（`display.css`）。
 * ここは、**作りが替わっても同じ型の穴が戻らない**ことを、大きさの格子で確かめる:
 *
 * - 幅 12 通り × 高さ 11 通り（縦長・横長・正方形が入る）の全部で、ページの高さ＝画面の高さ・横のはみ出し 0・
 *   人の札と接続の行が画面の中・札どうしが重ならない・数字が札の中・名前が切れない（名前は短い 2 字と、上限の 40 字の 2 通り）
 * - 名前の見え方（レビュー 5）: 行ごとに「全部見える・字の途中で横に切れる・隠れる」を測る。短い名前は必ず全部見える。
 *   切れてよいのは「12 字以上・字が下限・全文が title・最後の見える行が line-clamp の行（「…」が出る）・字の途中で切れた行なし」の物理的な限界だけ。
 *   名前は短い 2 字・上限の 40 字・大文字の英字（WILLIAM WORTHINGTON・MMMMMMMM WWWWWWWW）の 3 通り
 * - 語の途中で折れない（レビュー 6）: 字が下限より大きいのに、英数字の語が別の行へ分かれたら落とす（「WORTHINGTO／N」）
 * - 型つきの算術（長さ ÷ 長さ）が使えない環境をまねて（`@supports` の規則を外す）、名前が 1 行で切れ、字の途中で横に切れない
 * - 縦並びと横並びの切り替え（8:5）をまたいで、名前の字が縮まず 20% を超えて跳ばない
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
  /** 文字の基準の大きさ（1rem。文字 200% なら 32px） */
  readonly rootFont: number;
  /** 人の札ごとの、見出しの下端から名前の字の上端までの距離と、名前の字の大きさ */
  readonly groupGaps: readonly { readonly gap: number; readonly nameFont: number }[];
  /** 人の札ごとの、見出し（役割の字）と名前の字の大きさ */
  readonly personFonts: readonly { readonly label: number; readonly name: number }[];
  /** 見出しの中で、行頭に来てしまった長音（ー）の数（「ドライバ／ー」の折れ） */
  readonly chouonAtLineStart: number;
  /** 見出しのうち、いちばん行数が多いものの行数 */
  readonly labelLines: number;
  /** 見出しが札からはみ出した人の札 */
  readonly labelClipped: readonly string[];
  /** 人の札ごとの名前の見え方 */
  readonly names: readonly NameInfo[];
}

/** 名前（`.timer-display-person-name-text`）の見え方。行は字の矩形の上端で数える。 */
interface NameInfo {
  readonly text: string;
  readonly title: string | null;
  readonly font: number;
  /** 下限の字の大きさ（0.75rem） */
  readonly floorFont: number;
  /** 組まれた行の数（隠れる行を含む） */
  readonly lines: number;
  /** 箱の中に全部見える行の数 */
  readonly visibleFull: number;
  /** 箱の下端をまたぐ行（字の途中で横に切れた行）の数 */
  readonly partial: number;
  /** 字が箱の右へ出た量 */
  readonly rightOver: number;
  /** `line-clamp` の行数（最後の見える行に「…」が出る行の数）。無ければ 0 */
  readonly clamp: number;
  /** 名前の箱の中身が箱より高い量 */
  readonly boxOver: number;
  /** 英数字の語（空白・ハイフンで区切った続き）が、別の行に分かれた数（「WORTHINGTO／N」の折れ。レビュー 6） */
  readonly midWordBreaks: number;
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
    const rootFont = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const labelClipped: string[] = [];
    const names = [...document.querySelectorAll('.timer-display-person')].map((card): NameInfo => {
      const dd = card.querySelector('.timer-display-person-name')!;
      const span = card.querySelector('.timer-display-person-name-text')!;
      const label = card.querySelector('.timer-display-person-label')!;
      if (label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > card.clientHeight) labelClipped.push(`見出し（${label.textContent ?? ''}）`);
      const ddRect = dd.getBoundingClientRect();
      const spanRect = span.getBoundingClientRect();
      const limit = Math.min(ddRect.bottom, spanRect.bottom); // 箱の高さは小数のまま使う（`clientHeight` は整数に丸まり、ちょうど入る行を切れたとみなす）
      const range = document.createRange();
      range.selectNodeContents(span);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0);
      // 行は字の矩形の上端で数え、行の箱（行の高さ × 行の番号）で見える・切れるを決める（日本語の字の矩形は行の高さより 4〜5px 高く、矩形の下端で測ると 1 行目まで切れて見える）
      const lineHeight = Number.parseFloat(getComputedStyle(span).lineHeight);
      // 字ごとに使う書体が違うと矩形の上端が数 px ずれる。行の高さの半分以内のずれは同じ行とみなす
      let lines = 0;
      let lineStart = Number.NEGATIVE_INFINITY;
      for (const top of rects.map((r) => r.top).sort((a, b) => a - b)) {
        if (top - lineStart > lineHeight / 2) {
          lines += 1;
          lineStart = top;
        }
      }
      const lineTop = (k: number): number => spanRect.top + k * lineHeight;
      let visibleFull = 0;
      let partial = 0;
      for (let k = 0; k < lines; k += 1) {
        if (lineTop(k + 1) <= limit + 0.5) visibleFull += 1;
        else if (lineTop(k) < limit - 0.5) partial += 1;
      }
      const clamp = Number.parseInt(getComputedStyle(span).getPropertyValue('-webkit-line-clamp'), 10);
      // 英数字の語を 1 字ずつ測り、語の途中で別の行へ落ちていれば数える（字の矩形の上端が行の高さの半分より離れたら別の行）
      let midWordBreaks = 0;
      const textNode = span.firstChild;
      if (textNode !== null && textNode.nodeType === Node.TEXT_NODE) {
        const text = textNode.textContent ?? '';
        const wordRe = /[A-Za-z0-9]+/g;
        for (let found = wordRe.exec(text); found !== null; found = wordRe.exec(text)) {
          let first: number | null = null;
          let broke = false;
          for (let i = found.index; i < found.index + found[0].length; i += 1) {
            const charRange = document.createRange();
            charRange.setStart(textNode, i);
            charRange.setEnd(textNode, i + 1);
            const top = charRange.getBoundingClientRect().top;
            if (first === null) first = top;
            else if (Math.abs(top - first) > lineHeight / 2) broke = true;
          }
          if (broke) midWordBreaks += 1;
        }
      }
      return {
        text: span.textContent ?? '',
        title: span.getAttribute('title'),
        font: Number.parseFloat(getComputedStyle(dd).fontSize),
        floorFont: 0.75 * rootFont,
        lines,
        visibleFull,
        partial,
        rightOver: Math.max(0, ...rects.map((r) => r.right - ddRect.right)),
        clamp: Number.isNaN(clamp) ? 0 : clamp,
        boxOver: Math.max(0, spanRect.bottom - ddRect.bottom),
        midWordBreaks,
      };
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
    const personFonts = [...document.querySelectorAll('.timer-display-person')].map((card) => ({
      label: Number.parseFloat(getComputedStyle(card.querySelector('.timer-display-person-label')!).fontSize),
      name: Number.parseFloat(getComputedStyle(card.querySelector('.timer-display-person-name')!).fontSize),
    }));
    return {
      groupGaps,
      personFonts,
      chouonAtLineStart,
      labelLines: Math.max(...[...document.querySelectorAll('.timer-display-person-label')].map((el) => Math.round(el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight)))),
      rootFont,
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
      labelClipped,
      names,
    };
  });
}

/**
 * 画面の大きさを変え、器の大きさがその幅の値（器の幅 ＋ 左右の余白 ＝ 画面の幅）になるのを待つ。
 * レビュー 8: 幅を変えた直後は、画面の幅（`innerWidth`）が変わっても、器の大きさ・左右の余白が古い値のままのことがあり（並行で流すと起きる）、
 * 「続けて同じ測定」が古い配置で成り立って、境目の見積もり・札の位置が古い大きさのものになった（`--repeat-each=3` で新しい試験が 9/240 落ちた）。
 */
async function waitLayout(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const cs = getComputedStyle(document.querySelector('.timer-display')!);
          const stage = document.querySelector('.timer-display-stage')!.getBoundingClientRect();
          return Math.round(Math.abs(stage.width + Number.parseFloat(cs.paddingLeft) + Number.parseFloat(cs.paddingRight) - innerWidth));
        }),
      { message: '器の大きさが画面の幅に追いつかない' },
    )
    .toBeLessThanOrEqual(1);
}

/** 画面の大きさを変え、配置が落ち着く（続けて 3 回同じ測定になる）まで待って測る。 */
async function settle(page: Page, width: number, height: number): Promise<Measure> {
  await page.bringToFront(); // 裏のタブは描画の更新が止まる
  await page.setViewportSize({ width, height });
  await expect.poll(() => page.evaluate(() => `${String(innerWidth)}x${String(innerHeight)}`), { message: '画面の大きさが変わらない' }).toBe(`${String(width)}x${String(height)}`);
  const frames = (): Promise<void> => page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await frames();
  await waitLayout(page);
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

/** 名前の字の大きさだけを測る軽い測定（行ごとの切れは測らない）。1px 刻みの掃引で、全体の測定（字ごとに矩形を取る）を何百回も流さないために使う。 */
interface Light {
  /** 人の札ごとの名前の字の大きさ（px） */
  readonly fonts: readonly number[];
  /** 並びが「人の札が大きな札の下に横に並ぶ」（縦並び）か。横並びは右の列に縦に 2 枚 */
  readonly stacked: boolean;
  /** 札を並べる器の大きさ */
  readonly stageWidth: number;
  readonly stageHeight: number;
  /** 残り時間の数字の字の大きさ（px） */
  readonly digit: number;
}

function measureLight(page: Page): Promise<Light> {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('.timer-display-person')];
    const stage = document.querySelector('.timer-display-stage')!.getBoundingClientRect();
    return {
      fonts: cards.map((card) => Number.parseFloat(getComputedStyle(card.querySelector('.timer-display-person-name')!).fontSize)),
      stacked: Math.abs(cards[0]!.getBoundingClientRect().y - cards[1]!.getBoundingClientRect().y) < 1,
      stageWidth: stage.width,
      stageHeight: stage.height,
      digit: Number.parseFloat(getComputedStyle(document.querySelector('.timer-display-remaining')!).fontSize),
    };
  });
}

/** `settle` の軽い版: 画面の大きさと器の大きさが決まるのを待ち、名前・数字の字の大きさが続けて 4 回同じになるまで待つ（負荷で測定が前の大きさのままになるのを防ぐ）。 */
async function settleLight(page: Page, width: number, height: number): Promise<Light> {
  await page.bringToFront();
  await page.setViewportSize({ width, height });
  await expect.poll(() => page.evaluate(() => `${String(innerWidth)}x${String(innerHeight)}`), { message: '画面の大きさが変わらない' }).toBe(`${String(width)}x${String(height)}`);
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await waitLayout(page);
  let last = JSON.stringify(await measureLight(page));
  let same = 0;
  for (let i = 0; i < 80 && same < 4; i += 1) {
    await page.waitForTimeout(20);
    const json = JSON.stringify(await measureLight(page));
    same = json === last ? same + 1 : 0;
    last = json;
  }
  return JSON.parse(last) as Light;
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

/** 名前を「物理的な限界として切れてよい」ものと見るための、長い名前の字数（12 字以上） */
const LONG_NAME_CHARS = 12;

/**
 * 名前が切れている（隠れる行がある）とき、それを「物理的な限界」として通してよいか。
 * 通すのは、名前が長く（12 字以上）・字が下限で止まり・全文が `title` にあり・最後の見える行が `line-clamp` の行（＝「…」が出る行）で・
 * 字の途中で切れた行が無いときだけ。短い名前の切れは必ず落とす（レビュー 5: 「字が下限なら何でも通す」例外が広すぎた）。
 */
function isPhysicalLimit(n: NameInfo): boolean {
  return [...n.text].length >= LONG_NAME_CHARS && n.font <= n.floorFont + 0.1 && n.title === n.text && n.visibleFull >= 1 && n.clamp === n.visibleFull && n.partial === 0 && n.rightOver <= 1;
}

/** 名前の見え方の問題（空なら問題なし。通した切れは `allowed` に数える） */
function nameProblems(n: NameInfo): { readonly problems: string[]; readonly allowed: boolean } {
  const problems: string[] = [];
  if (n.partial > 0) problems.push(`名前（${n.text}）の行が字の途中で横に切れる（${String(n.partial)} 行）`);
  if (n.rightOver > 1) problems.push(`名前（${n.text}）が箱の右へはみ出す（${n.rightOver.toFixed(0)}px）`);
  if (n.boxOver > 1) problems.push(`名前（${n.text}）の行が名前の箱より高い（${n.boxOver.toFixed(0)}px）`);
  if (n.visibleFull < 1) problems.push(`名前（${n.text}）が 1 行も見えない`);
  // 字が下限より大きいのに、英数字の語が途中で別の行へ折れるのは、幅の見積もりの誤り（`name-fit.ts`。入る語は折れない。レビュー 6）
  if (n.midWordBreaks > 0 && n.font > n.floorFont + 0.1) problems.push(`名前（${n.text}）の英数字の語が途中で折れる（${String(n.midWordBreaks)} か所・字 ${n.font.toFixed(1)}px〔下限 ${n.floorFont.toFixed(1)}px〕）`);
  const hidden = n.lines > n.visibleFull;
  if (hidden && problems.length === 0) {
    if (isPhysicalLimit(n)) return { problems, allowed: true };
    problems.push(`名前（${n.text}）が切れているのに物理的な限界ではない（${String(n.text.length)} 字・字 ${n.font.toFixed(1)}px〔下限 ${n.floorFont.toFixed(1)}px〕・${String(n.visibleFull)}/${String(n.lines)} 行・clamp ${String(n.clamp)}）`);
  }
  return { problems, allowed: false };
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
  // 大きな札は中身に要る高さを大きく超えて伸びない（レビュー 6: 390×844 で画面の 63% に伸び、数字の上下の空白が主役になった。縦並びで数字の箱の高さの 2.3 倍まで）
  if (stacked && b.height > 2.3 * d.height + 1 && m.rootFont <= 16.5) out.push(`大きな札が中身より高く伸びる（${b.height.toFixed(0)}px > 数字の箱 ${d.height.toFixed(0)}px の 2.3 倍。画面の高さの ${((b.height / m.ih) * 100).toFixed(0)}%）`);
  // 横並びでは、いまのドライバーの札が次の人の札より高い（レビュー 6: 時間 → いまの担当 → 次の人の順）
  if (!stacked && m.people[0]!.height <= m.people[1]!.height + 1) out.push(`ドライバーの札が次の人の札より高くない（${m.people[0]!.height.toFixed(0)}px・${m.people[1]!.height.toFixed(0)}px）`);
  if (stacked) {
    m.people.forEach((p, i) => {
      // 幅の 0.8 倍まで。ただし見出し（狭ければ 2 行）＋名前 1 行が入る最低の高さ（4rem）までは許す（文字 200% の狭い画面）
      if (p.height > 0.8 * p.width + 1 && p.height > 4 * m.rootFont + 1) out.push(`${String(i)} 枚目の人の札が縦に長すぎる（${p.height.toFixed(0)}px > 幅 ${p.width.toFixed(0)}px の 0.8 倍）`);
    });
  }
  if (m.chouonAtLineStart > 0) out.push(`見出しの長音（ー）が行頭に折れる（${String(m.chouonAtLineStart)} か所）`);
  if (d.x < b.x - 1 || d.x + d.width > b.x + b.width + 1 || d.y < b.y - 1 || d.y + d.height > b.y + b.height + 1) out.push('数字が大きな札からはみ出す');
  if (options.checkFontSize && m.fontSize < minFontSize(m) - 0.5) {
    out.push(`数字が小さい（${m.fontSize.toFixed(0)}px < ${minFontSize(m).toFixed(0)}px。画面の高さの ${((m.fontSize / m.ih) * 100).toFixed(1)}%）`);
  }
  for (const c of m.labelClipped) out.push(`${c}が札の中で切れる`);
  for (const n of m.names) out.push(...nameProblems(n).problems);
  return out;
}

/** 型つきの算術（長さ ÷ 長さ）が使えない環境をまねる: `@supports (width: calc(10px / 1px * 1px))` の規則を CSSOM から外し、外した数を返す。 */
function dropTypedArithmetic(page: Page): Promise<number> {
  return page.evaluate(() => {
    let count = 0;
    for (const sheet of document.styleSheets) {
      for (let i = sheet.cssRules.length - 1; i >= 0; i -= 1) {
        const rule = sheet.cssRules[i];
        if (rule instanceof CSSSupportsRule && rule.conditionText.includes('10px / 1px')) {
          sheet.deleteRule(i);
          count += 1;
        }
      }
    }
    return count;
  });
}

const NAME_CASES = [
  { label: '短い名前（2 字）', host: '山田', guest: '佐藤' },
  { label: '上限の長さの名前（全角 40 字・英字 40 字）', host: 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろ'.slice(0, 40), guest: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ABCD' },
  { label: '大文字の英字の名前（WILLIAM WORTHINGTON・MMMMMMMM WWWWWWWW）', host: 'WILLIAM WORTHINGTON', guest: 'MMMMMMMM WWWWWWWW' },
] as const;

/**
 * 使えない環境の試験の名前。上の 3 つに、語が長くて貪欲な折り返しが「全体 ÷ 行数」の見積もりより行を増やす名前を足す（レビュー 8:
 * 1400×1050 の次の人「Ed Featherstonehaugh Jr」で「Jr」が「…」なしで消え、800×600 の「WWWWWWW MMMMMMMMMMMM WWWWWWW」の 3 行目が字の途中で切れた）
 */
const FALLBACK_NAME_CASES = [
  ...NAME_CASES,
  { label: '語が長い名前（Ed Featherstonehaugh Jr・Ng Wolverhampton Yu）', host: 'Ed Featherstonehaugh Jr', guest: 'Ng Wolverhampton Yu' },
  { label: '幅の広い英字の語が並ぶ名前（WWWWWWW MMMMMMMMMMMM WWWWWWW・Al Bo Cy Di Ed Fa Gu Hi）', host: 'WWWWWWW MMMMMMMMMMMM WWWWWWW', guest: 'Al Bo Cy Di Ed Fa Gu Hi' },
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
          if (m.names.some((n) => nameProblems(n).allowed)) floorCuts.push(`${String(width)}×${String(height)}`);
        }
      }
      console.log(`格子（${nameCase.label}）: はみ出しの最大 ${String(maxOverflow)}px・数字の大きさ／求める大きさの最小 ${minRatio.toFixed(3)}・数字の大きさ／画面の高さの最小 ${(minShare * 100).toFixed(1)}%（${minShareAt}）`);
      console.log(`字が下限 12px で止まり名前を切った大きさ（${nameCase.label}）: ${String(floorCuts.length)} 通り（${floorCuts.join('・')}）`);
      expect(failures, `格子の中の崩れ（${String(failures.length)} 件）`).toEqual([]);
    });
  }

  for (const nameCase of [
    // 個数は、直す前（半角の幅で数えていたとき）に名前が欠けた個数（𠮷 は 4・5・7・9、🍣 は 3〜9）と、欠けなかった個数（𠮷 の 3・6・13）の両方。数え方の誤りは、個数ごとに見積もりが行の境目をまたぐかどうかで出る
    // 1 つのルームで両方を測る（#856）。漢字をドライバー・絵文字を次の人に置く。3 個だけは逆（🍣 × 3 の欠けは、ドライバーの札でしか出ない）
    { label: '絵文字 🍣 × 3・BMP の外の漢字 𠮷 × 3', host: '🍣'.repeat(3), guest: '𠮷'.repeat(3) },
    ...[4, 5, 6, 7, 9, 13].map((n) => ({ label: `BMP の外の漢字 𠮷 × ${String(n)}・絵文字 🍣 × ${String(n)}`, host: '𠮷'.repeat(n), guest: '🍣'.repeat(n) })),
    { label: '結合の絵文字（👨‍👩‍👧 を 12 個・👨‍👩‍👧山田）', host: '👨\u200D👩\u200D👧'.repeat(12), guest: '👨\u200D👩\u200D👧山田' },
  ] as const) {
    test(`Given ${nameCase.label} / When 1920×1080・1280×720・640×480 で開く / Then 名前が札の中で欠けない（BMP の外の字を半角の幅で数えて、字が大きすぎて末尾が切れない。レビュー 13）`, async ({ page, openPeer }) => {
      test.setTimeout(240_000);
      await startGlanceSession(page, openPeer, undefined, { host: nameCase.host, guest: nameCase.guest });
      const display = await openDisplayPage(page, page.context());
      await display.emulateMedia({ reducedMotion: 'reduce' });
      const failures: string[] = [];
      for (const [width, height] of [[1920, 1080], [1280, 720], [640, 480]] as const) {
        const { m, problems } = await settledProblems(display, width, height, { checkFontSize: true, checkHeight: true });
        for (const p of problems) failures.push(`${String(width)}×${String(height)}: ${p}`);
        // 既存の名前の欠けの確かめと同じ物差し（切れ・字の途中の折れ・「…」の有無）。物理的な限界（長い名前で字が下限）だけは通す
        for (const [i, n] of m.names.entries()) {
          const p = nameProblems(n);
          if (p.problems.length > 0 && !p.allowed) failures.push(`${String(width)}×${String(height)}: ${String(i)} 枚目の名前が欠ける（${p.problems.join('・')}）`);
        }
      }
      expect(failures, 'BMP の外の字の名前の欠け').toEqual([]);
    });
  }

  for (const nameCase of [NAME_CASES[0], NAME_CASES[1], NAME_CASES[2]]) {
    test(`Given ${nameCase.label} / When 文字を 200% にして 5 つの大きさで開く / Then 横にはみ出さず、札の字が切れず（短い名前は必ず全部見える）、札が画面の中`, async ({ page, openPeer }) => {
      test.setTimeout(240_000);
      await startGlanceSession(page, openPeer, undefined, { host: nameCase.host, guest: nameCase.guest });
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
  }

  for (const nameCase of FALLBACK_NAME_CASES) {
    test(`Given ${nameCase.label} / When 型つきの算術（長さ ÷ 長さ）が使えない環境をまねる / Then 名前は字の途中で横に切れず・最後の語が「…」なしで消えず（行数の上限は、器が 26rem 以上の高さなら 3・そうでなければ 1）、短い名前は全部見える。1280×720 以上で全角 40 字の名前の字は 20px 以上（40 字の英字は 1 語で折れないので対象外）`, async ({ page, openPeer }) => {
      test.setTimeout(240_000);
      await startGlanceSession(page, openPeer, undefined, { host: nameCase.host, guest: nameCase.guest });
      const display = await openDisplayPage(page, page.context());
      await display.emulateMedia({ reducedMotion: 'reduce' });
      // `@supports (width: calc(10px / 1px * 1px))` の規則を外す（使えない環境の既定の値に戻る。レビュー 6: 戻ると、行の数を数えないまま複数行の
      // 大きさを使い、箱が字の途中で切って「…」も出なかった）
      const removed = await dropTypedArithmetic(display);
      expect(removed, '型つきの算術を使う @supports の規則が見つからない（まねが空振り）').toBeGreaterThanOrEqual(3);
      const failures: string[] = [];
      for (const [width, height, text200] of [[320, 360, false], [320, 568, false], [390, 844, false], [640, 360, false], [800, 600, false], [1280, 720, false], [1920, 1080, false], [1400, 1050, false], [1280, 1024, false], [320, 568, true], [640, 360, true]] as const) {
        await display.evaluate((on) => {
          document.documentElement.style.fontSize = on ? '200%' : '';
        }, text200);
        // 見るのは名前（と見出し・横はみ出し）の切れだけ。使えない環境の最低の高さは大きめに見積もるので、札の大きさや数字の位置はこの試験の対象ではない
        let m = await settle(display, width, height);
        if (m.names.some((n) => nameProblems(n).problems.length > 0)) {
          await display.waitForTimeout(500);
          m = await settle(display, width, height);
        }
        const at = `${String(width)}×${String(height)}${text200 ? '（文字 200%）' : ''}`;
        const stageHeight = await display.evaluate(() => document.querySelector('.timer-display-stage')!.getBoundingClientRect().height);
        // 器の高さの条件 `@container (min-height: 26rem)`。境目の 1px 以内は、切り捨てで判定が分かれるので見ない
        const tall = stageHeight >= 26 * m.rootFont;
        const nearEdge = Math.abs(stageHeight - 26 * m.rootFont) < 1.5;
        for (const n of m.names) {
          // 使えない環境の行数の上限は、低い器で 1・高い器（26rem 以上）で 3（器の高さと結びつける）。それ以外（6 など）なら、行の数を数えないまま複数行にして、字の途中で切れて「…」が出ない
          // レビュー 8: 「1 か 3」だけを見ていたので、低い器で 3 になっても、高い器で 1 になっても通った
          if (!nearEdge && n.clamp !== (tall ? 3 : 1)) failures.push(`${at}: 使えない環境の名前の行数の上限が器の高さに合わない（器 ${stageHeight.toFixed(0)}px・26rem ${(26 * m.rootFont).toFixed(0)}px・clamp ${String(n.clamp)}。高い器は 3・低い器は 1）`);
          if (nearEdge && n.clamp !== 1 && n.clamp !== 3) failures.push(`${at}: 使えない環境の名前の行数の上限が 1・3 のどちらでもない（clamp ${String(n.clamp)}）`);
          // レビュー 7: 1920×1080 の全角 40 字の名前が 1 行で 12.75px に縮んだ（使える環境は 46px）。高い器では 3 行を使い、1280×720 以上で 20px 以上
          if (nameCase === NAME_CASES[1] && n.text === nameCase.host && width >= 1280 && !text200 && n.font < 20) failures.push(`${at}: 使えない環境の 40 字の名前の字が 20px に届かない（${n.font.toFixed(1)}px・clamp ${String(n.clamp)}）`);
          for (const p of nameProblems(n).problems) failures.push(`${at}: ${p}`);
        }
        if (m.scrollWidth > m.iw + 1) failures.push(`${at}: 横に ${String(m.scrollWidth - m.iw)}px はみ出す`);
        for (const c of m.labelClipped) failures.push(`${at}: ${c}が札の中で切れる`);
      }
      expect(failures, '使えない環境での名前の切れ').toEqual([]);
    });
  }

  test('Given 短い名前の映す画面 / When 横並びの大きな画面で開く / Then ドライバーの名前は次の人より 15% 以上大きく、役割の字は名前の 40% 以下', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await startGlanceSession(page, openPeer, undefined, { host: '山田', guest: '佐藤' });
    const display = await openDisplayPage(page, page.context());
    await display.emulateMedia({ reducedMotion: 'reduce' });
    const failures: string[] = [];
    for (const [width, height] of [[1920, 1080], [1600, 900], [1280, 720]] as const) {
      const m = await settle(display, width, height);
      const [driver, next] = m.personFonts as [Measure['personFonts'][number], Measure['personFonts'][number]];
      // レビュー 6: 1920×1080 でドライバーと次の人の名前が同じ大きさ（106px）で、役割の字（42px）と王冠（46px）が名前より目立った
      if (driver.name < next.name * 1.15) failures.push(`${String(width)}×${String(height)}: ドライバーの名前が次の人より 15% 以上大きくない（${driver.name.toFixed(0)}px・${next.name.toFixed(0)}px）`);
      if (driver.label > driver.name * 0.4) failures.push(`${String(width)}×${String(height)}: 役割の字が名前の 40% を超える（${driver.label.toFixed(0)}px・名前 ${driver.name.toFixed(0)}px）`);
      if (next.label > next.name * 0.4) failures.push(`${String(width)}×${String(height)}: 次の人の役割の字が名前の 40% を超える（${next.label.toFixed(0)}px・名前 ${next.name.toFixed(0)}px）`);
    }
    expect(failures, '名前と役割の字の強弱').toEqual([]);
  });

  test('Given 映す画面 / When 文字を 200% にして幅を 6px ずつ変える / Then 見出し「ドライバー」の長音（ー）が、どの幅でも行頭に折れない', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await startGlanceSession(page, openPeer, undefined, { host: '山田', guest: '佐藤' });
    const display = await openDisplayPage(page, page.context());
    await display.emulateMedia({ reducedMotion: 'reduce' });
    await display.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    // 王冠＋「ドライバ」は入って「ー」だけ入らない幅が、どこかにある（見出しの折れ目は幅で動く）。幅を細かく変えて、全部で行頭に来ないことを見る
    const failures: string[] = [];
    let wrapped = 0;
    for (let width = 300; width <= 700; width += 6) {
      const m = await settle(display, width, 900);
      if (m.chouonAtLineStart > 0) failures.push(`${String(width)}px: 長音が行頭に折れる`);
      if (m.labelLines > 1) wrapped += 1;
    }
    expect(wrapped, '見出しが 2 行に折れる幅が無いと、長音の折れを確かめたことにならない').toBeGreaterThan(5);
    expect(failures, '長音の折れ').toEqual([]);
  });

  test('Given 短い名前の映す画面 / When 縦並びと横並びが切り替わる縦横比（8:5）をまたいで幅を上げる / Then 名前の字は縮まず、1 歩（高さの 5%）で 20% を超えて跳ばない', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await startGlanceSession(page, openPeer, undefined, { host: '山田', guest: '佐藤' });
    const display = await openDisplayPage(page, page.context());
    await display.emulateMedia({ reducedMotion: 'reduce' });
    const failures: string[] = [];
    for (const height of [500, 720, 1080]) {
      let previous: number | null = null;
      for (let width = Math.round(1.3 * height); width <= Math.round(2.0 * height); width += Math.round(height / 20)) {
        const m = await settleLight(display, width, height);
        const font = m.fonts[0]!;
        // レビュー 5: 8:5 の境目で名前の字が 68〜80% 跳んだ（縦並びの人の札が低く、名前の上限が札の高さの 22% だった）
        if (previous !== null && font > previous * 1.2) failures.push(`高さ ${String(height)}: 幅 ${String(width)} で名前の字が跳ぶ（${previous.toFixed(1)} → ${font.toFixed(1)}px）`);
        if (previous !== null && font < previous * 0.97) failures.push(`高さ ${String(height)}: 幅 ${String(width)} で名前の字が縮む（${previous.toFixed(1)} → ${font.toFixed(1)}px）`);
        previous = font;
      }
    }
    expect(failures, '名前の字の連続').toEqual([]);
  });

  for (const nameCase of [
    // 「8 字×渡辺 健一郎」「山田×Christopher Montgomery」は、下の「並びの切り替え位置」の掃引が同じ高さと幅を測る（#856）
    { label: '大文字の英字の名前（WILLIAM WORTHINGTON・MMMMMMMM WWWWWWWW）', host: 'WILLIAM WORTHINGTON', guest: 'MMMMMMMM WWWWWWWW' },
    { label: '長い英字の名前（Mo Montgomery-Worthington Li・Ng Wolverhampton Yu）', host: 'Mo Montgomery-Worthington Li', guest: 'Ng Wolverhampton Yu' },
    { label: '短い名前（2 字）', host: '山田', guest: '佐藤' },
  ] as const) {
    test(`Given ${nameCase.label} / When 縦並びと横並びの境目（8:5）の前後を 1px ずつ幅を上げる / Then 名前の字が 1px で 20% を超えて跳ばず、縦並びも横並びも測っている`, async ({ page, openPeer }) => {
      test.setTimeout(300_000);
      await startGlanceSession(page, openPeer, undefined, { host: nameCase.host, guest: nameCase.guest });
      const display = await openDisplayPage(page, page.context());
      await display.emulateMedia({ reducedMotion: 'reduce' });
      const failures: string[] = [];
      for (const height of [500, 720, 1080]) {
        // 器の縦横比 8:5 になる幅を、器の大きさから見積もる（左右の余白の分だけ幅を足す）。見積もりの前後 4px を 1px ずつ測る
        // 古い大きさの器から見積もらないよう、器の大きさが幅の値になるのを待ってから測る（`settleLight`。レビュー 8）
        const probe = await settleLight(display, 1000, height);
        const guess = Math.round(1.6 * probe.stageHeight + (1000 - probe.stageWidth));
        let previous: Light | null = null;
        let sawStacked = false;
        let sawSide = false;
        for (let width = guess - 4; width <= guess + 4; width += 1) {
          const m = await settleLight(display, width, height);
          if (m.stacked) sawStacked = true;
          else sawSide = true;
          if (previous !== null) {
            m.fonts.forEach((font, i) => {
              const before = previous!.fonts[i]!;
              // レビュー 7: 56:44 に割ってから、8 字の名前が +39.5%・大文字の英字が −27.9%・長い次の人が −9.7% 跳んだ（札の形が境目で変わる）
              if (Math.abs(font - before) / before > 0.2) failures.push(`高さ ${String(height)}: 幅 ${String(width - 1)}→${String(width)} で ${String(i)} 枚目の名前の字が跳ぶ（${before.toFixed(1)}→${font.toFixed(1)}px）`);
            });
          }
          previous = m;
        }
        if (!sawStacked || !sawSide) failures.push(`高さ ${String(height)}: 幅 ${String(guess - 4)}〜${String(guess + 4)} に並びの境目が無い（縦並び ${String(sawStacked)}・横並び ${String(sawSide)}。見積もりの誤り）`);
      }
      expect(failures, '名前の字の跳び').toEqual([]);
    });
  }

  for (const nameCase of [
    { label: '8 字の名前（たかはしけんいち）', host: 'たかはしけんいち', guest: 'やまもとさぶろう', binds: true },
    { label: '8 字のドライバーと長さの違う次の人（たかはしけんいち・渡辺 健一郎）', host: 'たかはしけんいち', guest: '渡辺 健一郎', binds: true },
    { label: '長い英字の名前（Mo Montgomery-Worthington Li・Ng Wolverhampton Yu）', host: 'Mo Montgomery-Worthington Li', guest: 'Ng Wolverhampton Yu', binds: false },
    { label: '大文字の英字の名前（WILLIAM WORTHINGTON・MMMMMMMM WWWWWWWW）', host: 'WILLIAM WORTHINGTON', guest: 'MMMMMMMM WWWWWWWW', binds: false },
    { label: '短い名前と全角 40 字（山田・佐藤×20）', host: '山田', guest: '佐藤'.repeat(20), binds: false },
    { label: '短い名前と長い英字の名前（山田・Christopher Montgomery）', host: '山田', guest: 'Christopher Montgomery', binds: false },
    { label: '短い名前（2 字）', host: '山田', guest: '佐藤', binds: false },
  ] as const) {
    test(`Given ${nameCase.label} / When 縦横比 4:3 の画面と、境目の 640×480・644×480・768×568・772×568 で開く / Then 名前の字が上限をはずした字の 0.9 倍以上、ドライバー÷次の人が上限なしの比の 0.9 倍以上（640×480 だけ 0.8 倍）`, async ({ page, openPeer }) => {
      test.setTimeout(240_000);
      await startGlanceSession(page, openPeer, undefined, { host: nameCase.host, guest: nameCase.guest });
      const display = await openDisplayPage(page, page.context());
      await display.emulateMedia({ reducedMotion: 'reduce' });
      const failures: string[] = [];
      const lines: string[] = [];
      let nearMin = Number.POSITIVE_INFINITY;
      // 縦横比 4:3 の画面は、器が縦並びと横並びの境目（8:5）の近く。レビュー 8: 境目の重みが近い器で名前を抑え続け、r6 の 0.65〜0.8 倍に縮んだ（谷が境目の前後で 20% 下がって上がった）。
      // 重みは境目のごく近く（幅 6px ほど）でだけ効く。上限は札ごとに、その札の名前で決める（相手の名前では縮めない。レビュー 11）。
      // 640×480 だけは、並びの境目から 0.5px しか離れていない。上限は「縦並びの札の字（26.8px）× (1 ＋ k × 境目からの距離)」で、
      //  - 高さが 1px 動くと距離が約 0.85 動くので、1px で 20% 以内に保つには k ≤ 0.2 ÷ 0.85 ≒ 0.235（採った傾きは 0.2）
      //  - 距離 0.5px で 0.9 倍（33.5px）にするには 1.25 倍以上、つまり k ≥ 0.5 が要る
      // で両立しない。利用者の決め（2026-12-12）で、この 1 点だけ下限を 0.8 倍にした（8 字の名前の実測は 0.80 倍・順序 0.83〜0.86 倍の 0.8 倍以上）。ほかの大きさは 0.9 倍
      for (const [width, height, near] of [[1024, 768, false], [1400, 1050, false], [1600, 1200, false], [800, 600, false], [1920, 1440, false], [1280, 960, false], [1280, 1024, false], [640, 480, true], [644, 480, false], [768, 568, false], [772, 568, false]] as const) {
        await settleLight(display, width, height);
        const capped = await settleLight(display, width, height);
        // 重みを効かなくした（上限をはずした）名前の字。重みの数式は `.timer-display-table` の `--wa`
        const style = await display.addStyleTag({ content: '.timer-display .timer-display-table { --wa: 1000; }' });
        const free = await settleLight(display, width, height);
        await style.evaluate((el) => {
          el.parentNode?.removeChild(el);
        });
        // レビュー 10: ドライバーと次の人の強弱は、上限なしのときの比（ドライバー ÷ 次の人）の 0.9 倍以上を保つ（上限が長い名前の札だけを縮めて、強弱が逆転した）
        const orderCapped = capped.fonts[0]! / capped.fonts[1]!;
        const orderFree = free.fonts[0]! / free.fonts[1]!;
        lines.push(`${String(width)}×${String(height)}: ドライバー÷次の人 ${orderCapped.toFixed(2)}（上限なし ${orderFree.toFixed(2)}）`);
        // 640×480 だけ 0.8 倍（上の説明。設計文書 §18）。ほかは 0.9 倍
        const floor = near ? 0.8 : 0.9;
        if (orderCapped < floor * orderFree) failures.push(`${String(width)}×${String(height)}: ドライバー÷次の人が ${orderCapped.toFixed(2)}（上限なし ${orderFree.toFixed(2)} の ${String(floor)} 倍未満）`);
        capped.fonts.forEach((font, i) => {
          const ratio = font / free.fonts[i]!;
          lines.push(`${String(width)}×${String(height)}#${String(i)}: ${font.toFixed(1)}/${free.fonts[i]!.toFixed(1)} = ${ratio.toFixed(2)}`);
          if (near) nearMin = Math.min(nearMin, ratio);
          if (ratio < (near ? 0.8 : 0.9) - 0.005) failures.push(`${String(width)}×${String(height)}: ${String(i)} 枚目の名前の字が、上限をはずした字の ${ratio.toFixed(2)} 倍（${font.toFixed(1)}px・${free.fonts[i]!.toFixed(1)}px）`);
        });
      }
      console.log(`4:3 の名前の字（${nameCase.label}）:\n${lines.join('\n')}`);
      // 空振りの防止: 境目の近くでは、上限が効く名前（8 字）があること（試験が上限を測っている）
      if (nameCase.binds) expect(nearMin, '境目の近くで上限が効いていない（試験が空振り）').toBeLessThan(0.99);
      expect(failures, '4:3 の名前の字').toEqual([]);
    });
  }

  test('Given 短い名前の映す画面 / When 縦並びの狭い画面と、文字 200% で開く / Then ドライバーの名前は次の人の名前より小さくならない', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await startGlanceSession(page, openPeer, undefined, { host: '山田', guest: '佐藤' });
    const display = await openDisplayPage(page, page.context());
    await display.emulateMedia({ reducedMotion: 'reduce' });
    const failures: string[] = [];
    for (const [width, height, text200] of [[320, 360, false], [390, 360, false], [320, 568, false], [390, 844, false], [390, 844, true], [320, 568, true], [640, 360, true], [768, 1024, true]] as const) {
      await display.evaluate((on) => {
        document.documentElement.style.fontSize = on ? '200%' : '';
      }, text200);
      const m = await settle(display, width, height);
      const [driver, next] = m.personFonts as [Measure['personFonts'][number], Measure['personFonts'][number]];
      // レビュー 7: 320〜390×360 で 0.974・文字 200% の 390×844 で 0.92（見出し「ドライバー」が 2 行になり、ドライバーの名前の箱だけが低くなった）
      if (driver.name < next.name - 0.01) failures.push(`${String(width)}×${String(height)}${text200 ? '（文字 200%）' : ''}: ドライバーの名前が次の人より小さい（${driver.name.toFixed(2)}px・${next.name.toFixed(2)}px）`);
    }
    expect(failures, 'ドライバーと次の人の名前の大きさ').toEqual([]);
  });

  test('Given 映す画面 / When 縦長の大きさで開く / Then 題字の行は札から離れず、題字の行から人の札までのまとまりが、上の余白と下の余白の真ん中に来る', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await startGlanceSession(page, openPeer, undefined, { host: '山田', guest: '佐藤' });
    const display = await openDisplayPage(page, page.context());
    await display.emulateMedia({ reducedMotion: 'reduce' });
    const failures: string[] = [];
    for (const [width, height] of [[390, 844], [390, 700], [768, 1366], [1080, 1080], [1024, 1366]] as const) {
      await settle(display, width, height);
      const r = await display.evaluate(() => {
        const rect = (sel: string): DOMRect => document.querySelector(sel)!.getBoundingClientRect();
        const root = document.querySelector('.timer-display')!;
        const cs = getComputedStyle(root);
        const top = rect('.timer-display-top');
        const body = rect('.timer-display-body');
        const people = [...document.querySelectorAll('.timer-display-person')].map((el) => el.getBoundingClientRect());
        const conn = rect('.timer-display-connection');
        const rowGap = Number.parseFloat(cs.rowGap);
        const regionTop = Number.parseFloat(cs.paddingTop);
        const regionBottom = conn.top - rowGap;
        const groupBottom = Math.max(...people.map((p) => p.bottom));
        return { top: top.top, topBottom: top.bottom, bodyTop: body.top, regionTop, regionBottom, groupBottom, ih: innerHeight, sh: document.documentElement.scrollHeight };
      });
      const above = r.top - r.regionTop;
      const below = r.regionBottom - r.groupBottom;
      // 題字の行と大きな札の間は、札の間と同程度（画面の高さの 5% 以内）。レビュー 7: 390×844 で題字が画面の上端に残り、札との間が約 130px 空いた
      if (r.bodyTop - r.topBottom > 0.05 * height) failures.push(`${String(width)}×${String(height)}: 題字の行と大きな札の間が空きすぎる（${(r.bodyTop - r.topBottom).toFixed(0)}px）`);
      // 余る高さは、まとまりの上下へ等しく空く（3px 以内。器の高さの見積もりの誤差を含む）
      if (Math.abs(above - below) > 3) failures.push(`${String(width)}×${String(height)}: まとまりが縦の中ほどにない（上 ${above.toFixed(0)}px・下 ${below.toFixed(0)}px）`);
      if (r.sh > r.ih + 1) failures.push(`${String(width)}×${String(height)}: ページが画面より ${String(r.sh - r.ih)}px 高い`);
      console.log(`縦長のまとまり ${String(width)}×${String(height)}: 上 ${above.toFixed(0)}px・下 ${below.toFixed(0)}px・題字と札の間 ${(r.bodyTop - r.topBottom).toFixed(0)}px`);
      // 390×844 は余る高さが十分にある（空振りの防止）
      if (width === 390 && height === 844 && above < 40) failures.push(`390×844: 余る高さが無く、検査が空振り（上 ${above.toFixed(0)}px）`);
    }
    expect(failures, '縦長のまとまり').toEqual([]);
  });

  test('Given 映す画面 / When 320×568 で文字を 200% にして開く / Then 大きな札の高さを詰め（札の空白が大きくならない）、横にはみ出さず、人の札は画面のすぐ下に続く', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await startGlanceSession(page, openPeer, undefined, { host: '山田', guest: '佐藤' });
    const display = await openDisplayPage(page, page.context());
    await display.emulateMedia({ reducedMotion: 'reduce' });
    await display.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const m = await settle(display, 320, 568);
    const first = m.people[0]!;
    console.log(`320×568・文字 200%: 大きな札 ${m.body.height.toFixed(0)}px（数字の箱 ${m.digits.height.toFixed(0)}px）・ドライバーの札の上端 ${first.y.toFixed(0)}px（画面の高さ 568px）・ページの高さ ${String(m.scrollHeight)}px`);
    // レビュー 7: 大きな札が 321px（数字の箱 103px の 3.1 倍）で、上下の帯と前置きの空白が大きかった。文字を大きくした分の帯を詰めて 3 倍以内にする
    // レビュー 8: それでも 295px（2.9 倍）で、札の上下が空いて担当が初めの画面から押し出された。縦長の文字 100% の規則（数字の箱の 2.3 倍以内）を文字 200% にも使う
    // （数字の字は縮めない。帯・前置きと数字の間・伸びしろ・器の下限・題字の行の高さ・行の間を詰める）
    expect(m.body.height, '大きな札が中身より高い').toBeLessThanOrEqual(2.3 * m.digits.height + 1);
    // ドライバーの名前が、初めの画面（高さ 568px）に入る。レビュー 8: 名前の下端が 614px で画面の下へ押し出された
    const nameBottom = await display.evaluate(() => document.querySelector('.timer-display-person-name-text')!.getBoundingClientRect().bottom);
    console.log(`320×568・文字 200%: ドライバーの名前の下端 ${nameBottom.toFixed(0)}px（画面の高さ 568px）`);
    expect(nameBottom, 'ドライバーの名前が初めの画面に入らない').toBeLessThanOrEqual(m.ih);
    expect(m.scrollWidth, '横にはみ出す').toBeLessThanOrEqual(m.iw + 1);
    // ドライバーの札の上端は、大きな札のすぐ下（札の間だけ）
    expect(first.y - (m.body.y + m.body.height), '大きな札と人の札の間').toBeLessThanOrEqual(24);
  });

  test('Given 映す画面 / When 縦横比の境目の前後の大きさと、幅・高さを 25px ずつ上げた並びを測る / Then 数字の高さの差が 10% 以内で、増やして縮むことが無い', async ({ page, openPeer }) => {
    test.setTimeout(300_000);
    await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, page.context());
    await display.emulateMedia({ reducedMotion: 'reduce' });
    const fontOf = async (width: number, height: number): Promise<number> => {
      // 軽い測り方（大きさが落ち着くのを待つ）。重い `settle` を 2 回ずつ 200 回余り流すと、負荷で 300 秒を超えた（レビュー 8）
      return (await settleLight(display, width, height)).digit;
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

  for (const pair of [
    { label: '8 字×8 字', host: 'たかはしけんいち', guest: 'やまもとさぶろう' },
    { label: '8 字×渡辺 健一郎', host: 'たかはしけんいち', guest: '渡辺 健一郎' },
    { label: '山田×全角 40 字', host: '山田', guest: '佐藤'.repeat(20) },
    { label: '山田×Christopher Montgomery', host: '山田', guest: 'Christopher Montgomery' },
  ] as const) {
    test(`Given ${pair.label} / When 高さ 480・500・720・1080 で、並びの切り替え位置と幅 640 の前後を 1px ずつ上げる / Then 名前の字は 1px で 20% を超えて跳ばない`, async ({ page, openPeer }) => {
      test.setTimeout(300_000);
      await startGlanceSession(page, openPeer, undefined, { host: pair.host, guest: pair.guest });
      const display = await openDisplayPage(page, page.context());
      await display.emulateMedia({ reducedMotion: 'reduce' });
      // 横並びに変わる幅は高さ 480・500・720・1080 で 638・669・985・1503（#856 で測り直した。前の 600・629 は境目から外れていた）。その前後 4px を測る。
      // 高さ 480 の窓は幅 639→640 を含む（接続の行の高さを幅 640 で切り替えていたとき 66% 跳んだ。レビュー 11）
      const windows = [[480, 638], [500, 669], [720, 985], [1080, 1503]] as const;
      const failures: string[] = [];
      for (const [height, center] of windows) {
        let previous: Light | null = null;
        let sawStacked = false;
        let sawSide = false;
        for (let width = center - 4; width <= center + 4; width += 1) {
          const m = await settleLight(display, width, height);
          if (m.stacked) sawStacked = true;
          else sawSide = true;
          if (previous) {
            m.fonts.forEach((font, i) => {
              const before = previous!.fonts[i]!;
              // 前の値で割る（増える向きは、大きい方で割るより厳しい）
              if (Math.abs(font - before) / before > 0.2) failures.push(`高さ ${String(height)}: 幅 ${String(width - 1)}→${String(width)} で ${String(i)} 枚目の名前の字が跳ぶ（${before.toFixed(1)}→${font.toFixed(1)}px）`);
            });
          }
          previous = m;
        }
        // 空振りの防止: 窓を狭くしたので、並びの変わる幅が窓の外へ動いたら落とす
        if (!sawStacked || !sawSide) failures.push(`高さ ${String(height)}: 幅 ${String(center - 4)}〜${String(center + 4)} に並びの境目が無い（縦並び ${String(sawStacked)}・横並び ${String(sawSide)}。窓の中心を測り直す）`);
      }
      expect(failures, '名前の字の 1px の跳び').toEqual([]);
    });
  }
});

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let v = from; v <= to; v += step) out.push(v);
  return out;
}
