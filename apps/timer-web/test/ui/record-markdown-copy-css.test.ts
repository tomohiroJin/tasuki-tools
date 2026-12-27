// @vitest-environment jsdom
/**
 * 記録の Markdown コピーの置き場（`.record-markdown-copy`）と「持ち帰りに入れる」の帯の契約（#763 を #766 の 1 回目のレビューで言い直した）。
 *
 * 置き場は格子で、字は中央揃え。部品は破線の帯（根）を 1 つの子として置く。
 * - 帯は格子の直下の子（1 行を丸ごと取る）。中のボタンは帯の flex の子で、字の幅のまま左に寄り、横いっぱいに伸びない
 *   （前は置き場の `.record-markdown-copy-status + button { justify-self: start }` が寄せていたが、帯の根が間に入って当たらなくなった）
 * - 帯の字は左揃えを帯が言い切る（置き場の中央揃えを受けない）
 * - 置き場の CSS は、持ち帰りの帯・ボタンを寄せる規則を持たない（当たらない規則を残さない）
 */
import { cleanup, render } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompletionRecord } from '@tasuki/timer-core';
import { foundBody, readFromCwd as read, rulesMatching, rulesOf } from '@tasuki/test-css/css-rules';
import { Summary } from '../../src/ui/Summary.js';

afterEach(cleanup);

const RECORD: CompletionRecord = {
  id: 'rec-1',
  topicTitle: 'FizzBuzz',
  elapsedSeconds: 300,
  members: ['Alice', 'Bob'],
  totalSwitches: 2,
  completedAt: 1_000_000,
};

describe('記録の Markdown コピーの置き場の、持ち帰りに入れるの帯', () => {
  it('Given 口を渡したまとめ / When 帯を見る / Then 帯は置き場（コピーの格子）の中でなく、保存・コピー・新しいセッションの並びの外の別の行にあり、横並び（flex）の根・字は左揃え。ボタンは帯の子', () => {
    const { container } = render(
      React.createElement(Summary, {
        endType: 'complete',
        record: RECORD,
        onNewSession: vi.fn(),
        onSaveRecord: vi.fn(),
        takeaway: { put: vi.fn(), statusOf: () => 'idle' as const },
      }),
    );
    const place = container.querySelector<HTMLElement>('.record-markdown-copy')!;
    const button = [...container.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('持ち帰りに入れる'))!;
    const band = button.parentElement!;
    expect(place.contains(band)).toBe(false);
    const actions = container.querySelector<HTMLElement>('.summary-actions')!;
    expect(actions.contains(band)).toBe(false);
    expect(band.parentElement?.className).toBe('summary-takeaway');
    // 保存の説明文は並びのすぐ下、帯はその下（帯が説明文と保存ボタンの間に入らない・#766 の 7 回目）
    const hint = container.querySelector<HTMLElement>('.summary-hint')!;
    expect(hint.previousElementSibling).toBe(actions);
    expect(band.parentElement?.previousElementSibling).toBe(hint);
    expect(band.style.display).toBe('flex');
    expect(band.style.textAlign).toBe('start');
    // ボタンは字の幅のまま。横いっぱいに伸ばす指定（幅・伸びる・自分の寄せ）を自分で持たない
    expect(button.style.width).toBe('');
    // 部品はボタンに `flex: none` を言い切る（伸びない）。`flex-grow` は 0 か空のどちらかで、1 以上は横いっぱいに伸ばす
    expect(['', '0']).toContain(button.style.flexGrow);
    expect(button.style.justifySelf).toBe('');
  });

  it('Given 置き場の CSS / When 規則を読む / Then 置き場は格子で中央揃え。当たらない `+ button` の寄せの規則は持たない', () => {
    const css = read('src/styles/record-markdown-copy.css');
    const body = foundBody(rulesOf(css, '.record-markdown-copy'), '.record-markdown-copy');
    expect(body).toMatch(/display:\s*grid;/);
    expect(body).toMatch(/text-align:\s*center;/);
    expect(css).not.toMatch(/\+\s*button/);
    expect(css).not.toMatch(/justify-self:\s*start/);
  });

  it('Given 置き場の CSS / When 置き場の中の帯・ボタンを指す規則を探す / Then 無い。置き場自身も幅・寄せを言い切らない（ボタンが横いっぱいに伸びない）', () => {
    const css = read('src/styles/record-markdown-copy.css');
    // 置き場（`.record-markdown-copy`）の子孫・子・隣・要素名（button・div・*）を指す規則は、帯の中のボタンを伸ばせる
    const inside = rulesMatching(css, /^\.record-markdown-copy(?![-\w]).*[\s>+~]|^\.record-markdown-copy(?![-\w]).*(button|div|\*|\[)/);
    expect(inside).toEqual([]);
    const body = foundBody(rulesOf(css, '.record-markdown-copy'), '.record-markdown-copy');
    expect(body).not.toMatch(/(?:inline-size|width|justify-items|justify-content|grid-template)\s*:/);
  });
});
