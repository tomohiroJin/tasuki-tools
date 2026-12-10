/**
 * 記録の Markdown コピーの置き場の CSS の契約（#763）。
 * 置き場は格子で、子は既定で横いっぱいに伸びる。「持ち帰りに入れる」の部品は寄せを言い切らない（横並びの行の中央揃えを上書きしないため）ので、
 * 伸びる枠のこちらが左へ寄せ、ボタンを字の幅のままにする（どの道具でも同じ大きさで出る）。
 */
import { describe, expect, it } from 'vitest';
import { foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';

describe('記録の Markdown コピーの置き場', () => {
  it('Given 置き場の CSS / When ボタンの規則を読む / Then ボタンは左へ寄せ、横いっぱいに伸びない', () => {
    const body = foundBody(rulesOf(read('src/styles/record-markdown-copy.css'), '.record-markdown-copy-status + button'), '.record-markdown-copy-status + button');
    expect(body).toMatch(/justify-self:\s*start;/);
  });
});
