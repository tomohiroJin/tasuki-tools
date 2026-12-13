/**
 * `support/clock.ts` の `pauseClockNow` の分岐を、偽の `Page` で守る（2026-12-13 の敵対的レビュー）。
 *
 * 実ブラウザの E2E では「過去」で断られる道も、ほかのエラーの道も、止まっていない道も狙って起こせないので、
 * `clock.pauseAt` の結果（過去のエラー・ほかのエラー・成功）と `evaluate` が返す時刻の列を決めた偽物で、
 * 断られたら読み直す分岐・ほかのエラーを握りつぶさないこと・止まったかを確かめること・上限で諦めることを見る。
 * 偽の Page の振る舞いは分岐を通すためのもので、実ブラウザがそう動くことは言わない。
 */
import type { Page } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { MAX_ATTEMPTS, pauseClockNow } from '../support/clock';

/** Playwright が投げる「過去」のエラーの文（実物の文言） */
const PAST = 'clock.pauseAt: Error: Cannot fast-forward to the past';

type Outcome = 'ok' | 'past' | Error;

interface FakePage {
  readonly page: Page;
  /** `pauseAt` に渡された時刻（呼ばれた順） */
  readonly pausedAt: number[];
}

/**
 * 偽の `Page`。`evaluate` は `times` を順に返し（使い切ったら最後の値）、`clock.pauseAt` は `outcomes` を順に返す
 * （使い切ったら成功）。
 */
function fakePage(times: readonly number[], outcomes: readonly Outcome[]): FakePage {
  const pausedAt: number[] = [];
  let read = 0;
  const page = {
    evaluate: async () => times[Math.min(read++, times.length - 1)],
    clock: {
      pauseAt: async (time: number) => {
        const outcome = outcomes[pausedAt.length] ?? 'ok';
        pausedAt.push(time);
        if (outcome === 'past') throw new Error(PAST);
        if (outcome instanceof Error) throw outcome;
      },
    },
  };
  return { page: page as unknown as Page, pausedAt };
}

describe('pauseClockNow', () => {
  it('Given 1 回目で通る / When 止める / Then 読んだ時刻で 1 回だけ止め、止まったことを確かめて終える', async () => {
    // Given: 読む時刻 1000 → 止めた後も 1000
    const { page, pausedAt } = fakePage([1000, 1000], ['ok']);
    // When / Then
    await expect(pauseClockNow(page)).resolves.toBeUndefined();
    expect(pausedAt).toEqual([1000]);
  });

  it('Given 断られた pauseAt も時計を止める振る舞い / When 止める / Then 2 周目で止まった時刻を読み直して止める', async () => {
    // Given: 1000 を読んで断られる。断った pauseAt が 1030 で止めたので、以後は 1030 のまま
    const { page, pausedAt } = fakePage([1000, 1030, 1030], ['past', 'ok']);
    // When / Then
    await expect(pauseClockNow(page)).resolves.toBeUndefined();
    expect(pausedAt).toEqual([1000, 1030]);
  });

  it('Given 偽の Page が 2 回断ってから通す（分岐の確かめ。実ブラウザがこう動くとは言わない） / When 止める / Then 断られるたびに読み直し、通った回の時刻で止める', async () => {
    // Given: 偽の Page は断るたびに時刻を進め、3 回目で通す（読み直しの分岐だけを見る。
    //        実ブラウザで「断ったら止めない」振る舞いだと、混んだ環境では上限まで断られる。support/clock.ts の冒頭）
    const { page, pausedAt } = fakePage([1000, 1050, 1100, 1100], ['past', 'past', 'ok']);
    // When / Then
    await expect(pauseClockNow(page)).resolves.toBeUndefined();
    expect(pausedAt).toEqual([1000, 1050, 1100]);
  });

  it('Given 「過去」以外のエラー / When 止める / Then そのエラーで落ち、やり直さない', async () => {
    // Given: 2 回目なら通る形にしておく（握りつぶすと緑になる）
    const other = new Error('clock.pauseAt: Target page, context or browser has been closed');
    const { page, pausedAt } = fakePage([1000, 1000, 1000], [other, 'ok']);
    // When / Then
    await expect(pauseClockNow(page)).rejects.toBe(other);
    expect(pausedAt).toEqual([1000]);
  });

  it('Given pauseAt は通ったが時計が止まっていない / When 止める / Then 止まっていないとして落ちる', async () => {
    // Given: 1000 で止めたはずが、読み直すと 1016（進んでいる）
    const { page } = fakePage([1000, 1016], ['ok']);
    // When / Then
    await expect(pauseClockNow(page)).rejects.toThrow('時計が 1000 で止まっていない（ページの Date.now() は 1016）');
  });

  it(`Given 「過去」で断られ続ける / When 止める / Then ${MAX_ATTEMPTS} 回で諦め、最後のエラーと振る舞いが変わった疑いを添えて落ちる`, async () => {
    // Given
    const times = Array.from({ length: MAX_ATTEMPTS + 1 }, (_, i) => 1000 + i * 50);
    const { page, pausedAt } = fakePage(times, Array.from({ length: MAX_ATTEMPTS + 1 }, () => 'past' as const));
    // When
    const error: unknown = await pauseClockNow(page).then(
      () => null,
      (e: unknown) => e,
    );
    // Then
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('時計を止められなかった');
    expect((error as Error).message).toContain('Playwright の pauseAt の振る舞いが変わった疑い');
    expect((error as Error).message).toContain(PAST);
    expect(pausedAt).toHaveLength(MAX_ATTEMPTS);
  });
});
