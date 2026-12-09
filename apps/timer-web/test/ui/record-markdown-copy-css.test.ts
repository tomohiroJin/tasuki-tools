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
import { foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';
import { RecordMarkdownCopy } from '../../src/ui/components/RecordMarkdownCopy.js';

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
  it('Given 口を渡した置き場 / When 帯を見る / Then 帯は置き場（格子）の直下の子で、横並び（flex）の根・字は左揃え。ボタンは帯の子', () => {
    const { container } = render(
      React.createElement(RecordMarkdownCopy, { record: RECORD, takeaway: { put: vi.fn(), statusOf: () => 'idle' as const } }),
    );
    const place = container.querySelector<HTMLElement>('.record-markdown-copy')!;
    const button = [...container.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('持ち帰りに入れる'))!;
    const band = button.parentElement!;
    expect(band.parentElement).toBe(place);
    expect(band.style.display).toBe('flex');
    expect(band.style.textAlign).toBe('start');
    // ボタンは字の幅のまま。横いっぱいに伸ばす指定（幅・伸びる・自分の寄せ）を自分で持たない
    expect(button.style.width).toBe('');
    expect(button.style.flexGrow).toBe('');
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
});
