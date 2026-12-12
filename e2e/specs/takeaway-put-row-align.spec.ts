/**
 * 「持ち帰りに入れる」の帯の作り（#763 の /code-review・#766 の 1 回目のレビューで言い直した）。
 *
 * 帯（部品の根。破線の縁の枠）は、コピー・保存の並びとは別に **1 行を丸ごと取る**。その中でボタンと添え書きが並ぶ。
 * 前の作りは「同じ行の隣と縦の中心が揃う」を、帯の中の添え書き・隠したリンクと比べていて、帯の外の要素とは何も比べなかった
 * （比べた組が 0 件にならないだけの偽の緑）。新しい作りの性質を測る:
 *
 *  (a) 帯が行を丸ごと取る: 帯の兄弟（同じ置き場の直下の子。`display: contents` は平らにする）のうち、見えているものは、
 *      帯と縦に重ならない（帯の行に帯の外の要素が並ばない）
 *  (b) 帯の中で、ボタンと添え書きが横に並ぶ幅では縦の中心が揃い（{@link TOLERANCE}px 以内）、積む幅では添え書きがボタンのすぐ下に付く
 *      （間は {@link MAX_STACK_GAP}px 以下・上に重ならない）。隠したリンクのような見えないものは比べる相手に含めない
 *  (c) 比べた数が 0 なら落とす（測る対象が消えたまま緑にならない）
 *
 * 文字 100%・200%・幅 320・390・640・1280。タグを付けない（`local` 専用）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { PUT_TOOLS, putButton } from '../support/takeaway-put';

const WIDTHS = [320, 390, 640, 1280] as const;
const SCALES = [100, 200] as const;
/** 縦の中心のずれの許容（px）。 */
const TOLERANCE = 1.5;
/** 積む幅で、ボタンと添え書きの間に許す縦の空き（文字 100% のときの px。帯の行の間 `--space-2` = 0.5rem = 8px。文字の拡大に比例して広がる）。 */
const MAX_STACK_GAP = 8.5;
/** 帯の外の要素と縦に重なってよい幅（px。端数の丸め）。 */
const OVERLAP_SLACK = 0.5;
/** 帯の兄弟が並ぶ道具（コピー・保存・見出しなどが帯と同じ置き場にある）。ここは (a) の比べる数が 0 でないこと。 */
const ROW_TOOL_IDS: readonly string[] = ['dice', 'track', 'agenda', 'checkin', 'vote', 'amida'];

interface BandMeasure {
  /** 帯の外の兄弟のうち、見えていて帯と縦に重なったもの。 */
  readonly overlapping: readonly string[];
  /** 比べた帯の外の兄弟の数。 */
  readonly siblings: number;
  /** ボタンと添え書きの並び。 */
  readonly layout: 'row' | 'stack' | 'unknown';
  /** row: 縦の中心のずれ。stack: ボタンの下端から添え書きの上端までの縦の空き。 */
  readonly metric: number;
}

async function measureBand(page: Page): Promise<BandMeasure> {
  return putButton(page).evaluate((button) => {
    const band = button.parentElement;
    if (band === null) throw new Error('帯が無い');
    const flatten = (el: Element): Element[] =>
      [...el.children].flatMap((c) => (getComputedStyle(c).display === 'contents' ? flatten(c) : [c]));
    let box: Element | null = band.parentElement;
    while (box !== null && getComputedStyle(box).display === 'contents') box = box.parentElement;
    // 帯だけを入れた包み（あみだの `.amida-takeaway`・#766 の 11 回目）は、兄弟が 0 になって守れているか見えなくなる。包みの 1 つ外の子と比べる（帯の行に並ぶものが無いことを、枠など隣の箱で確かめる）
    if (box !== null && box.children.length === 1 && box.parentElement !== null) box = box.parentElement;
    const bandRect = band.getBoundingClientRect();
    const overlapping: string[] = [];
    let siblings = 0;
    for (const el of box === null ? [] : flatten(box)) {
      if (el === band || el.contains(band) || band.contains(el)) continue;
      if (el.classList.contains('ui-visually-hidden')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      siblings += 1;
      const overlap = Math.min(r.bottom, bandRect.bottom) - Math.max(r.top, bandRect.top);
      if (overlap > 0.5) overlapping.push((el.textContent ?? '').trim().slice(0, 12));
    }
    // 帯の中: ボタンと、見えている添え書き（隠したリンク・読み上げの領域は含めない）
    const note = band.querySelector<HTMLElement>('p.ui-note > span');
    const me = button.getBoundingClientRect();
    if (note === null) return { overlapping, siblings, layout: 'unknown' as const, metric: Number.NaN };
    const n = note.getBoundingClientRect();
    const verticalOverlap = Math.min(n.bottom, me.bottom) - Math.max(n.top, me.top);
    if (verticalOverlap > 0) {
      return { overlapping, siblings, layout: 'row' as const, metric: Math.abs((n.top + n.bottom) / 2 - (me.top + me.bottom) / 2) };
    }
    return { overlapping, siblings, layout: 'stack' as const, metric: n.top - me.bottom };
  });
}

test.describe('持ち帰りに入れるの帯は、1 行を丸ごと取り、中でボタンと添え書きが並ぶ', () => {
  test('帯の兄弟が並ぶ道具の一覧が、持ち帰りの道具の一覧から引ける', () => {
    expect(PUT_TOOLS.filter((t) => ROW_TOOL_IDS.includes(t.id))).toHaveLength(ROW_TOOL_IDS.length);
  });

  for (const tool of PUT_TOOLS) {
    test(`Given ${tool.id} の結果の画面 / When 幅 320・390・640・1280 と文字 100%・200% で測る / Then 帯の行に帯の外の要素が並ばず、帯の中でボタンと添え書きが（横なら縦の中心が ${String(TOLERANCE)}px 以内で・積むならすぐ下に）並ぶ`, async ({ page }) => {
      test.setTimeout(150_000);
      await tool.open(page);
      await expect(putButton(page)).toBeVisible();
      let siblings = 0;
      let compared = 0;
      for (const scale of SCALES) {
        await page.evaluate((v) => {
          document.documentElement.style.fontSize = `${String(v)}%`;
        }, scale);
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 900 });
          await tool.reveal?.(page);
          await putButton(page).scrollIntoViewIfNeeded();
          const m = await measureBand(page);
          const at = `${tool.id} ${String(width)}px・文字 ${String(scale)}%`;
          siblings += m.siblings;
          // (a) 帯の行に帯の外の要素が並ばない
          expect(m.overlapping, `${at}: 帯と同じ行に並んだ帯の外の要素`).toEqual([]);
          // (b) 帯の中
          expect(m.layout, `${at}: 添え書きが見えていてボタンと比べられる`).not.toBe('unknown');
          compared += 1;
          if (m.layout === 'row') expect(m.metric, `${at}: ボタンと添え書きの縦の中心`).toBeLessThanOrEqual(TOLERANCE);
          else {
            expect(m.metric, `${at}: 添え書きはボタンの上に重ならない`).toBeGreaterThanOrEqual(-OVERLAP_SLACK);
            expect(m.metric, `${at}: 添え書きはボタンのすぐ下に付く（間は 0.5rem 以内）`).toBeLessThanOrEqual((MAX_STACK_GAP * scale) / 100);
          }
        }
      }
      // (c) 比べた数が 0 なら、この道具では何も守っていない
      expect(compared, `${tool.id}: 帯の中で比べた組の数`).toBe(SCALES.length * WIDTHS.length);
      if (ROW_TOOL_IDS.includes(tool.id)) expect(siblings, `${tool.id}: 帯の外の兄弟と比べた数`).toBeGreaterThan(0);
    });
  }
});
