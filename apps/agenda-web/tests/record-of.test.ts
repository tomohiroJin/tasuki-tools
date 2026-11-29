/**
 * 終了の一覧から端末の記録を作る純関数（#671）。文は「Markdown でコピー」と同じ（別の計算を書かない）。
 */
import { describe, expect, it } from 'vitest';
import { RECORDS_UNTITLED } from '../src/copy';
import { recordIdOf, recordOf, whenTextOf } from '../src/record-of';
import { summaryMarkdown } from '../src/summary-markdown';
import { Driver } from './support/agenda-states';

const AT = { wallMs: Date.UTC(2026, 10, 23, 5, 5), tzOffsetMin: 540 };

const finished = (title = '朝会'): ReturnType<Driver['view']> => new Driver([1, 2], title).next(60_000).next(200_000).view(200_000);

describe('終了の一覧の端末の記録', () => {
  it('Given 終了した写し / When 記録にする / Then markdown は「Markdown でコピー」と同じ文・見出しは会の名前・残した時刻は渡した値', () => {
    const view = finished();
    const rec = recordOf(view, AT, 1234);
    expect(rec.markdown).toBe(summaryMarkdown(view, AT));
    expect(rec.title).toBe('朝会');
    expect(rec.savedAtMs).toBe(1234);
    expect(rec.id).toBe(recordIdOf(view));
  });

  it('Given 会の名前が空 / When 記録にする / Then 見出しは「名前なし」', () => {
    expect(recordOf(finished('  '), AT, 1).title).toBe(RECORDS_UNTITLED);
  });

  it('Given 同じ写しを開き直した / When 識別を作る / Then 同じ（二重に残さない）', () => {
    expect(recordIdOf(finished())).toBe(recordIdOf(finished()));
  });

  it('Given かかった時間・会の名前・飛ばした有無が違う回 / When 識別を作る / Then 別の識別', () => {
    const base = recordIdOf(finished());
    expect(recordIdOf(finished('夕会'))).not.toBe(base);
    expect(recordIdOf(new Driver([1, 2], '朝会').next(60_000).next(201_000).view(201_000))).not.toBe(base);
    expect(recordIdOf(new Driver([1, 2], '朝会').next(61_000).next(200_000).view(200_000))).not.toBe(base);
    expect(recordIdOf(new Driver([1, 2], '朝会').skip('s-2').next(60_000).view(60_000))).not.toBe(base);
  });

  it('Given 識別 / When 中身を見る / Then ルームのコードなど写しの外の値を含まない', () => {
    expect(recordIdOf(finished())).not.toMatch(/R1|room/i);
  });

  it('Given 日時と時間帯 / When 一覧の日時にする / Then 「年-月-日 時:分」', () => {
    expect(whenTextOf(AT.wallMs, 540)).toBe('2026-11-23 14:05');
    expect(whenTextOf(AT.wallMs, 0)).toBe('2026-11-23 05:05');
    expect(whenTextOf(Date.UTC(2026, 0, 2, 3, 4), 0)).toBe('2026-01-02 03:04');
  });
});
