/**
 * `support/lag-probe.ts`（主スレッドの停止の記録）の自己テスト。
 *
 * - 環境変数が空なら、何も付けない（既定では記録しない）
 * - 道具の字句は、流した時点で `setInterval`・`performance.now` を握る。あとから大域を偽の時計に差し替えても（`page.clock.install()` と同じ）、
 *   実時間で刻み続ける。刻みの総数（`ticks`）が増えること = 道具が生きていること
 * - 遅れが閾値を超えた回だけ、遅れを渡す
 * ページの上の振る舞いは `node:vm` の大域で見る（ブラウザを起動しない。時計を差し替える形は `page.clock.install()` と同じ: 大域の関数を置き換える）。
 */
import { createContext, runInContext } from 'node:vm';
import type { BrowserContext, TestInfo } from '@playwright/test';
import { describe, expect, it, vi } from 'vitest';
import { LAG_BINDING, LAG_STATS, WORKER_STATS, lagFileOf, lagProbeScript, watchLag, workerProbeScript } from '../support/lag-probe';

interface Sandbox {
  setInterval: typeof setInterval;
  performance: { now: () => number };
  [key: string]: unknown;
}

function pageGlobals(report: (gap: number) => void): Sandbox {
  const sandbox: Sandbox = { setInterval, performance: { now: () => performance.now() } };
  sandbox['globalThis'] = sandbox;
  sandbox[LAG_BINDING] = report;
  return sandbox;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('lagFileOf', () => {
  it('Given 環境変数が無い・空 / When 読む / Then 空（記録しない）', () => {
    expect(lagFileOf({})).toBe('');
    expect(lagFileOf({ TASUKI_E2E_LAG_FILE: '' })).toBe('');
  });

  it('Given 環境変数に記録先 / When 読む / Then その値', () => {
    expect(lagFileOf({ TASUKI_E2E_LAG_FILE: '/tmp/lag.jsonl' })).toBe('/tmp/lag.jsonl');
  });
});

describe('watchLag', () => {
  it('Given 記録先が空 / When 付ける / Then 文脈に何も足さない（束縛も init script も）', async () => {
    const exposeBinding = vi.fn();
    const addInitScript = vi.fn();
    const context = { exposeBinding, addInitScript } as unknown as BrowserContext;
    await watchLag(context, 'page', { workerIndex: 0, file: '/x/a.spec.ts', line: 1 } as TestInfo, '');
    expect(exposeBinding).not.toHaveBeenCalled();
    expect(addInitScript).not.toHaveBeenCalled();
  });

  it('Given 記録先がある / When 付ける / Then 遅れの受け口と、ページの先頭で流す字句（停止の記録と Worker の数え）を付ける', async () => {
    const exposeBinding = vi.fn();
    const addInitScript = vi.fn();
    const context = { exposeBinding, addInitScript } as unknown as BrowserContext;
    await watchLag(context, 'page', { workerIndex: 0, file: '/x/a.spec.ts', line: 1 } as TestInfo, '/tmp/lag.jsonl');
    expect(exposeBinding).toHaveBeenCalledTimes(1);
    expect(exposeBinding.mock.calls[0]?.[0]).toBe(LAG_BINDING);
    expect(addInitScript).toHaveBeenCalledTimes(2);
  });
});

describe('workerProbeScript', () => {
  class FakeWorker {
    readonly listeners: ((event: { data: unknown }) => void)[] = [];
    readonly posted: unknown[] = [];
    addEventListener(_type: string, listener: (event: { data: unknown }) => void): void {
      this.listeners.push(listener);
    }
    postMessage(message: unknown): void {
      this.posted.push(message);
    }
    emit(data: unknown): void {
      for (const listener of this.listeners) listener({ data });
    }
  }

  it('Given Worker が無い端末・枝 / When 流す / Then 何もしない（数字の置き場も作らない）', () => {
    const sandbox = pageGlobals(() => undefined);
    createContext(sandbox);
    runInContext(workerProbeScript(), sandbox);
    expect(sandbox[WORKER_STATS]).toBeUndefined();
  });

  it('Given Worker がある / When 起こして ready・drawn・presented が返り、draw を送る / Then 最初の ready までの ms と、draw・drawn・presented の数を数え、中身は包んだ Worker へそのまま渡す', async () => {
    const sandbox = pageGlobals(() => undefined);
    sandbox['Worker'] = FakeWorker;
    createContext(sandbox);
    runInContext(workerProbeScript(), sandbox);
    const Wrapped = sandbox['Worker'] as unknown as new () => FakeWorker;
    const worker = new Wrapped();
    await sleep(30);
    worker.emit({ type: 'ready', gen: 1 });
    worker.emit({ type: 'ready', gen: 2 });
    worker.postMessage({ type: 'draw', seq: 1 });
    worker.postMessage({ type: 'init' });
    worker.emit({ type: 'drawn', seq: 1 });
    worker.emit({ type: 'presented', seq: 1 });
    const stats = sandbox[WORKER_STATS] as { readyMs: number[]; draws: number; drawn: number; presented: number };
    expect(stats.readyMs, '最初の ready だけ').toHaveLength(1);
    expect(stats.readyMs[0]).toBeGreaterThanOrEqual(25);
    expect([stats.draws, stats.drawn, stats.presented]).toEqual([1, 1, 1]);
    expect(worker.posted, '送ったものはそのまま渡る').toEqual([{ type: 'draw', seq: 1 }, { type: 'init' }]);
  });
});

describe('lagProbeScript', () => {
  it('Given 流した字句 / When 時計が回る / Then 刻みの総数が増える', async () => {
    const sandbox = pageGlobals(() => undefined);
    createContext(sandbox);
    runInContext(lagProbeScript(5, 1_000), sandbox);
    await sleep(120);
    const stats = sandbox[LAG_STATS] as { ticks: number };
    expect(stats.ticks).toBeGreaterThan(3);
  });

  it('Given 流した後に大域の setInterval・performance.now を止まった偽物へ差し替える（page.clock.install と同じ） / When 実時間が進む / Then 握った本物で刻み続ける', async () => {
    const gaps: number[] = [];
    const sandbox = pageGlobals((gap) => gaps.push(gap));
    createContext(sandbox);
    runInContext(lagProbeScript(5, 60), sandbox);
    await sleep(30);
    const stats = sandbox[LAG_STATS] as { ticks: number };
    // 偽の時計: 何も刻まず、時刻は止まったまま
    sandbox.setInterval = (() => 0) as unknown as typeof setInterval;
    sandbox.performance = { now: () => 1 };
    const before = stats.ticks;
    await sleep(120);
    expect(stats.ticks, '偽の時計の下でも刻みが進む（道具が生きている）').toBeGreaterThan(before + 3);
    // 時刻も握った本物で測る: 偽の時計が止まっていても、塞いだ実時間の遅れを渡す
    const until = performance.now() + 150;
    while (performance.now() < until) {
      /* 塞ぐ */
    }
    await sleep(30);
    expect(gaps.length, '偽の時計の下でも、実時間の遅れを渡す').toBeGreaterThanOrEqual(1);
  });

  it('Given 閾値を超える遅れ / When 刻みが遅れる / Then 遅れを渡す。閾値以下は渡さない', async () => {
    const gaps: number[] = [];
    const sandbox = pageGlobals((gap) => gaps.push(gap));
    createContext(sandbox);
    runInContext(lagProbeScript(5, 60), sandbox);
    await sleep(40);
    expect(gaps, '遅れていないあいだは渡さない').toEqual([]);
    // 主スレッドを 150ms 塞ぐ
    const until = performance.now() + 150;
    while (performance.now() < until) {
      /* 塞ぐ */
    }
    await sleep(30);
    expect(gaps.length).toBeGreaterThanOrEqual(1);
    expect(gaps[0]).toBeGreaterThan(60);
  });
});
