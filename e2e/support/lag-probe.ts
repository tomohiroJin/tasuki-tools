/**
 * 主スレッドの停止の記録（#849・ADR 0044 の効き目の測定）。**環境変数 `TASUKI_E2E_LAG_FILE` を入れたときだけ効く**（既定では何もしない）。
 *
 * - 文脈ごとに、ページの先頭で 50ms の間隔のタイマーを置き、前回からの遅れが 500ms を超えた回を JSONL へ 1 行ずつ書く（`kind: 'lag'`）
 * - 試験の終わりに、文脈（ページ）ごとの**刻みの総数**を 1 行書く（`kind: 'ticks'`）。刻みが 0 のページは道具が生きていないので、集計から外して数を別に出す
 * - 同じ行に **rAF の空き**（`rafCount`・`rafMaxGap`・`rafOver`）も書く。タイマーが刻んでもフレームが出ない間（開いた直後の最初の表示）は、`lag` には出ない
 * - `page.clock.install()` の下でも実時間で刻む: 道具は**先に握った** `setInterval`・`performance.now` を使う
 *   （時計の偽物は、あとから大域を差し替えるだけで、握った本物には届かない。`tests/lag-probe.test.ts` が同じ形で固定する）
 */
import { appendFileSync } from 'node:fs';
import type { BrowserContext, TestInfo } from '@playwright/test';

/** 刻みの間隔（ms） */
export const LAG_INTERVAL_MS = 50;
/** 停止として記録する遅れ（ms。刻みの間隔を引いた後） */
export const LAG_THRESHOLD_MS = 500;

/** ページに置く数字: タイマーの刻み・rAF の数・フレームの間隔の最長（ms）・閾値を超えた回数 */
interface FrameStats {
  readonly ticks: number;
  readonly rafCount: number;
  readonly rafMaxGap: number;
  readonly rafOver: number;
}

/** フレームの空き（rAF の間隔が閾値を超えた回）をその場で渡す先（`exposeBinding` で付ける名前） */
export const RAF_GAP_BINDING = '__tasukiRafGapReport';

/** 遅れを渡す先（`exposeBinding` で付ける名前） */
export const LAG_BINDING = '__tasukiLagReport';
/** 刻みの総数を置く大域 */
export const LAG_STATS = '__tasukiLagStats';

/**
 * ページの先頭で流す字句。**`setInterval`・`performance.now` を、流した時点で握る**（`page.clock.install` より前に流れる）。
 * `report` と `stats` は大域から読む名前（試験では差し替える）。
 */
export function lagProbeScript(intervalMs: number, thresholdMs: number): string {
  return `(() => {
  const realSetInterval = globalThis.setInterval.bind(globalThis);
  const realNow = globalThis.performance.now.bind(globalThis.performance);
  const stats = { ticks: 0, rafCount: 0, rafMaxGap: 0, rafOver: 0 };
  globalThis.${LAG_STATS} = stats;
  let last = realNow();
  realSetInterval(() => {
    const now = realNow();
    const gap = now - last - ${intervalMs};
    stats.ticks += 1;
    if (gap > ${thresholdMs}) globalThis.${LAG_BINDING}(Math.round(gap));
    last = now;
  }, ${intervalMs});
  // rAF の空き（フレームの止まり）: タイマーは刻んでも、画面のフレームが出ない間がある（#849。\`close\`・\`matchMedia\` の \`change\` はフレームの中で配られる）。
  // 先に握った本物の rAF で、フレームごとに前回との間隔を測る（\`watchStageTraffic\` の rAF の数え・\`page.clock.install\` の偽物には数えられない）。
  // 動くぶんだけフレームを要るので、記録を取るときだけ効く（環境変数）。rAF が無い端末では何もしない
  const realRaf = typeof globalThis.requestAnimationFrame === 'function' ? globalThis.requestAnimationFrame.bind(globalThis) : null;
  if (realRaf !== null) {
    let lastFrame = null;
    const onFrame = () => {
      const now = realNow();
      stats.rafCount += 1;
      if (lastFrame !== null) {
        const interval = now - lastFrame;
        if (interval > stats.rafMaxGap) stats.rafMaxGap = Math.round(interval);
        if (interval > ${thresholdMs}) {
          stats.rafOver += 1;
          // その場で書く（reload の前の画面の分も残り、最初の表示の止まりと操作中の止まりを時刻と URL で分けられる）
          if (typeof globalThis.${RAF_GAP_BINDING} === 'function') globalThis.${RAF_GAP_BINDING}(Math.round(interval), globalThis.location ? globalThis.location.href : '');
        }
      }
      lastFrame = now;
      realRaf(onFrame);
    };
    realRaf(onFrame);
  }
})();`;
}

/** Worker の数字を置く大域 */
export const WORKER_STATS = '__tasukiWorkerStats';

/**
 * Worker の数字を数える字句（`Worker` が無い端末・枝では何もしない）: 起こしてから最初の `ready` までの ms（期限は置かない。固まりの兆しの記録）・
 * 送った `draw`・受けた `drawn`・`presented` の数。**メッセージの中身は読まない**（型の名前だけ）。
 */
export function workerProbeScript(): string {
  return `(() => {
  const Original = globalThis.Worker;
  if (typeof Original !== 'function') return;
  const now = globalThis.performance.now.bind(globalThis.performance);
  const stats = { readyMs: [], draws: 0, drawn: 0, presented: 0 };
  globalThis.${WORKER_STATS} = stats;
  globalThis.Worker = new Proxy(Original, {
    construct(target, args) {
      const worker = new target(...args);
      const startedAt = now();
      let first = true;
      worker.addEventListener('message', (event) => {
        const type = event.data && event.data.type;
        if (type === 'ready' && first) {
          first = false;
          stats.readyMs.push(Math.round(now() - startedAt));
        }
        if (type === 'drawn') stats.drawn += 1;
        if (type === 'presented') stats.presented += 1;
      });
      const post = worker.postMessage.bind(worker);
      worker.postMessage = (message, transfer) => {
        if (message && message.type === 'draw') stats.draws += 1;
        return post(message, transfer);
      };
      return worker;
    },
  });
})();`;
}

/** 記録先（環境変数が空なら、記録しない） */
export function lagFileOf(env: NodeJS.ProcessEnv): string {
  return env['TASUKI_E2E_LAG_FILE'] ?? '';
}

function testIdOf(testInfo: TestInfo): string {
  return `${testInfo.file.split('/').pop() ?? ''}:${testInfo.line}`;
}

/** 文脈に道具を付ける（**最初の `goto` より前**）。`file` が空なら何もしない。 */
export async function watchLag(context: BrowserContext, label: string, testInfo: TestInfo, file: string): Promise<void> {
  if (file === '') return;
  await context.exposeBinding(LAG_BINDING, (_source, gap: number) => {
    appendFileSync(file, `${JSON.stringify({ kind: 'lag', gap, label, worker: testInfo.workerIndex, test: testIdOf(testInfo) })}\n`);
  });
  await context.exposeBinding(RAF_GAP_BINDING, (_source, gap: number, url: string) => {
    appendFileSync(file, `${JSON.stringify({ kind: 'rafGap', gap, url, at: new Date().toISOString(), label, worker: testInfo.workerIndex, test: testIdOf(testInfo) })}\n`);
  });
  await context.addInitScript(lagProbeScript(LAG_INTERVAL_MS, LAG_THRESHOLD_MS));
  await context.addInitScript(workerProbeScript());
}

/** 試験の終わりに、ページごとの刻みの総数を書く（ページが閉じていれば飛ばす）。 */
export async function finishLag(context: BrowserContext, label: string, testInfo: TestInfo, file: string): Promise<void> {
  if (file === '') return;
  for (const page of context.pages()) {
    let counts: FrameStats;
    try {
      counts = await page.evaluate((name) => (globalThis as unknown as Record<string, FrameStats | undefined>)[name] ?? { ticks: 0, rafCount: 0, rafMaxGap: 0, rafOver: 0 }, LAG_STATS);
    } catch {
      continue;
    }
    const { ticks, rafCount, rafMaxGap, rafOver } = counts;
    appendFileSync(file, `${JSON.stringify({ kind: 'ticks', ticks, rafCount, rafMaxGap, rafOver, label, worker: testInfo.workerIndex, test: testIdOf(testInfo) })}\n`);
    const stats = await page
      .evaluate((name) => (globalThis as unknown as Record<string, { readyMs: number[]; draws: number; drawn: number; presented: number } | undefined>)[name], WORKER_STATS)
      .catch(() => undefined);
    if (stats !== undefined) {
      appendFileSync(file, `${JSON.stringify({ kind: 'worker', ...stats, label, worker: testInfo.workerIndex, test: testIdOf(testInfo) })}\n`);
    }
  }
}
