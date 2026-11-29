/**
 * 「いまやっていること」の欄の高さを状態で変えない（#706）。
 * 実寸は E2E（`e2e/specs/track-left-column.spec.ts`）が測る。ここは描画の構造と CSS の契約を固める
 * （jsdom は配置を持たない）。どの状態でも、同じ場所取りの行（ghost）と取り消しの行が在ること。
 */
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';
import { NowPanel } from '../src/components/NowPanel';
import { UNDO_BUTTON } from '../src/copy';
import { EMPTY_TRACK, MIN, runningTrack, stoppedTrack, seg, trackView } from './support/track-states';

const css = read('src/index.css');

function panel(view = EMPTY_TRACK, undoSeconds: number | null = null) {
  const { container } = render(<NowPanel view={view} nowMs={60 * MIN} undoSeconds={undoSeconds} canOperate onStop={() => {}} onBreak={() => {}} onUndo={() => {}} />);
  return container;
}

const UNDO = { rev: 3, kind: 'stop' as const, remainingMs: 8000 };
const breakRunning = trackView({ nowMs: 60 * MIN, segments: [seg('g-1', 'break', '', 0, null)], rev: 1 });

const STATES: [string, () => HTMLElement][] = [
  ['記録が空', () => panel(EMPTY_TRACK)],
  ['止まっている', () => panel(stoppedTrack())],
  ['計測中', () => panel(runningTrack())],
  ['休憩中', () => panel(breakRunning)],
  ['止まっていて取り消しが出る', () => panel(stoppedTrack(60 * MIN, { undo: UNDO }), 8)],
  ['計測中で取り消しが出る', () => panel(runningTrack(60 * MIN, { undo: UNDO }), 8)],
];

/**
 * @requirements #706
 */
describe('いまやっていること（場所取り）', () => {
  it.each(STATES)('Given %s / When 描く / Then 計測中の形の場所取りと取り消しの行が 1 つずつ在り、場所取りは読み上げ・操作の対象外', (_name, render) => {
    const root = render();
    const ghosts = root.querySelectorAll('.track-now-ghosts');
    expect(ghosts).toHaveLength(1);
    expect(ghosts[0]?.getAttribute('aria-hidden')).toBe('true');
    expect(ghosts[0]?.hasAttribute('inert')).toBe(true);
    // 場所取りは計測中の形（名前・経過・ボタンの段）を持つ
    expect(ghosts[0]?.querySelector('.track-ghost-name')).not.toBeNull();
    expect(ghosts[0]?.querySelector('.track-ghost-elapsed')).not.toBeNull();
    expect(ghosts[0]?.querySelectorAll('.track-ghost-actions .track-ghost-button').length).toBeGreaterThanOrEqual(2);
    // 取り消しの行の場所取りは常に 1 つ（出ているときは本物がその上に重なる）
    expect(root.querySelectorAll('.track-ghost-undo')).toHaveLength(1);
    expect(root.querySelectorAll('.track-undo-slot > *').length).toBeGreaterThanOrEqual(1);
  });

  it('Given 取り消しが出ない状態 / When 描く / Then 取り消しの行は場所を取るが、読み上げ・押す対象から外れ、押せるボタンが無い', () => {
    const root = panel(stoppedTrack());
    const row = root.querySelector('.track-ghost-undo');
    expect(row).not.toBeNull();
    expect(root.querySelector('.track-undo')).toBeNull();
    expect(row?.getAttribute('aria-hidden')).toBe('true');
    expect(row?.hasAttribute('inert')).toBe(true);
    expect(root.querySelector('button')).toBeNull();
  });

  it('Given 取り消しが出る状態 / When 描く / Then 取り消しの行は見えて押せる', () => {
    const root = panel(stoppedTrack(60 * MIN, { undo: UNDO }), 8);
    const row = root.querySelector('.track-undo');
    expect(root.querySelectorAll('.track-ghost-undo')).toHaveLength(1);
    expect(root.querySelector('.track-undo-slot')?.contains(row ?? null)).toBe(true);
    expect(row?.hasAttribute('aria-hidden')).toBe(false);
    expect(row?.hasAttribute('inert')).toBe(false);
    expect(row?.querySelector('button')?.textContent).toBe(UNDO_BUTTON);
  });

  it('Given 場所取り / When 描く / Then 画面の読み上げに出る文言を増やさない（場所取りの字は CSS の content で出す）', () => {
    const root = panel(runningTrack());
    expect(root.querySelector('.track-now-ghosts')?.textContent).toBe('');
  });
});

/**
 * @requirements #706
 */
describe('場所取りと知らせの CSS の契約', () => {
  it('Given 場所取りの層 / When 規則を読む / Then 見えず（visibility: hidden）、ほかの層と同じ格子の同じ場所に重ねる', () => {
    expect(foundBody(rulesOf(css, '.track-now-ghosts'), '.track-now-ghosts')).toMatch(/visibility:\s*hidden/);
    expect(foundBody(rulesOf(css, '.track-now-body > *'), '.track-now-body > *')).toMatch(/grid-area:\s*1\s*\/\s*1/);
  });

  it('Given 隠れた取り消しの行 / When 規則を読む / Then 見えないが場所は取る（display: none にしない）', () => {
    const body = foundBody(rulesOf(css, '.track-ghost-undo'), '.track-ghost-undo');
    expect(body).toMatch(/visibility:\s*hidden/);
    expect(body).not.toMatch(/display:\s*none/);
  });

  it('Given 列の上の知らせ / When 規則を読む / Then 浮かべて（position: fixed）、左の列を押し下げない', () => {
    expect(foundBody(rulesOf(css, '.track-notices'), '.track-notices')).toMatch(/position:\s*fixed/);
  });
});

/**
 * @requirements #706
 */
describe('場所取りは本物を指す名前を奪わない', () => {
  const REAL = ['track-now-name', 'track-now-elapsed', 'track-now-actions', 'track-now-idle', 'track-undo', 'track-undo-note', 'track-undo-remaining', 'track-digits', 'track-intro', 'ui-button', 'ui-note'];

  it.each(STATES)('Given %s / When 描く / Then 場所取りの中に、本物を指すクラスが 1 つも無い（E2E・試験が本物を数える・引くため）', (_name, render) => {
    const root = render();
    const ghostEls = [...root.querySelectorAll('.track-now-ghosts, .track-now-ghosts *, .track-ghost-undo, .track-ghost-undo *')];
    expect(ghostEls.length).toBeGreaterThan(5);
    const used = new Set(ghostEls.flatMap((el) => [...el.classList]));
    expect(REAL.filter((name) => used.has(name))).toEqual([]);
  });
});
