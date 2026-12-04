import { describe, expect, it } from 'vitest';
import { formatDateTime } from '../src/pure/index.js';

/**
 * `@tasuki/web-kit/pure` の日時の書式（#723）。agenda・checkin・roulette の Markdown の見出しと一覧の日時が使う。
 * 境界の入力は、寄せる前の 3 つのアプリのテスト（`summary-markdown`・`reveal-markdown`・`result-markdown`）が見ていたものを写した。
 */
describe('formatDateTime', () => {
  it.each([
    // 分未満は切り捨てる（秒は捨てる）
    [Date.UTC(2026, 10, 23, 5, 5, 59), 540, '2026-11-23 14:05'],
    [Date.UTC(2026, 10, 23, 5, 5, 30), 540, '2026-11-23 14:05'],
    [Date.UTC(2026, 10, 23, 10, 15, 30), 540, '2026-11-23 19:15'],
    // 時間帯のずれで日付をまたぐ（進む側・戻る側）
    [Date.UTC(2026, 10, 23, 15, 0, 0), 540, '2026-11-24 00:00'],
    [Date.UTC(2026, 10, 23, 14, 59, 59), 540, '2026-11-23 23:59'],
    [Date.UTC(2026, 0, 1, 2, 30), -300, '2025-12-31 21:30'],
    // 年をまたぐ
    [Date.UTC(2026, 11, 31, 20, 0, 0), 540, '2027-01-01 05:00'],
    [Date.UTC(2026, 11, 31, 20, 0, 0), 0, '2026-12-31 20:00'],
    [Date.UTC(2026, 11, 31, 23, 5), 540, '2027-01-01 08:05'],
    // うるう日
    [Date.UTC(2024, 1, 29, 23, 59), 0, '2024-02-29 23:59'],
    [Date.UTC(2024, 1, 29, 23, 59), 60, '2024-03-01 00:59'],
    // 100 年に 1 度はうるう年でなく、400 年に 1 度はうるう年
    [Date.UTC(2100, 1, 28, 23, 59), 1, '2100-03-01 00:00'],
    [Date.UTC(2000, 1, 28, 23, 59), 1, '2000-02-29 00:00'],
    // 0 より前（負の時刻）
    [Date.UTC(1970, 0, 1, 0, 0), -1, '1969-12-31 23:59'],
    [-1, 0, '1969-12-31 23:59'],
    [0, 0, '1970-01-01 00:00'],
  ])('%d ms・UTC から %d 分 → %s', (wallMs, tzOffsetMin, expected) => {
    // Given（表の各行が、時刻・時間帯のずれ・期待する字の組）
    // When / Then（formatDateTime は純粋関数なので呼び出しと検証が同じ式になる）
    expect(formatDateTime(wallMs, tzOffsetMin)).toBe(expected);
  });

  it('月・日・時・分は 2 桁にそろえる', () => {
    expect(formatDateTime(Date.UTC(2026, 0, 2, 3, 4), 0)).toBe('2026-01-02 03:04');
  });

  it('1 年のすべての日で、Date の UTC の暦と同じ日付になる（うるう年と平年）', () => {
    // Given（うるう年と平年の、すべての日の正午）
    for (const year of [2023, 2024]) {
      for (let ms = Date.UTC(year, 0, 1, 12); ms < Date.UTC(year + 1, 0, 1); ms += 24 * 60 * 60_000) {
        // When / Then（formatDateTime は純粋関数なので呼び出しと検証が同じ式になる）
        expect(formatDateTime(ms, 0)).toBe(new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
      }
    }
  });
});
