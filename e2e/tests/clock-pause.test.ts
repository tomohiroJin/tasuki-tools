/**
 * E2E で偽の時計を止めるときは、共通の補助 `support/clock.ts` の `pauseClockNow` を通すことを固定する（2026-12-13）。
 *
 * `page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 100))` を直に書くと、時刻を読んでから `pauseAt` が
 * ページに届くまでに 100ms を超えて遅れたとき「Cannot fast-forward to the past」で落ちる（全件の中で `dice-result.spec.ts` が落ちた。
 * 理由と止め方の手順は `support/clock.ts` の冒頭）。余裕の値を何にしても時間に依ることは変わらないので、
 * **素の `clock.pauseAt(` を `e2e/specs` と `e2e/support` に書くこと自体**を止める（補助の本体だけは除く）。
 * 固定の日時で止めたいなど、別の止め方が要るときは、補助に足してからここを直す。
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../harness/paths';

/** `clock.pauseAt(` の呼び出し（`page.clock.pauseAt(`・`b.clock.pauseAt(`・改行や空白を挟んだ形も）。 */
const BARE_PAUSE_AT = /\bclock\s*\.\s*pauseAt\s*\(/;

/** 止める処理の本体（ここだけは `pauseAt` を直に呼ぶ）。 */
const HELPER = 'e2e/support/clock.ts';

interface Source {
  readonly file: string;
  readonly text: string;
}

function readSources(dir: string, suffix: string): Source[] {
  return readdirSync(path.join(REPO_ROOT, dir))
    .filter((name) => name.endsWith(suffix))
    .map((name) => `${dir}/${name}`)
    .map((file) => ({ file, text: readFileSync(path.join(REPO_ROOT, file), 'utf8') }));
}

/** 素の `pauseAt` を書いた行（`ファイル:行: 中身`）。 */
function barePauses(sources: readonly Source[]): string[] {
  return sources.flatMap((source) => {
    // 改行を挟んだ形（`page.clock\n  .pauseAt(`）も拾うため、行でなく本文に当てて、当たった位置の行を出す
    const pattern = new RegExp(BARE_PAUSE_AT.source, 'g');
    return [...source.text.matchAll(pattern)].map((match) => {
      const line = source.text.slice(0, match.index).split('\n').length;
      return `${source.file}:${line}: ${source.text.split('\n')[line - 1]?.trim() ?? ''}`;
    });
  });
}

describe('偽の時計を止める書き方', () => {
  const specs = readSources('e2e/specs', '.spec.ts');
  const supports = readSources('e2e/support', '.ts').filter((source) => source.file !== HELPER);

  it('Given e2e/specs と e2e/support / When 走査する / Then 走査先が空でなく、時計を止める場面が補助を使っている', () => {
    // Given / When: 走査先が空だと、下の検査は何も見ずに緑になる
    expect(specs.length, 'spec ファイル').toBeGreaterThan(0);
    expect(supports.length, 'support のファイル').toBeGreaterThan(0);
    // Then: 補助を呼ぶ場面がある（無ければ、時計を止める場面ごと消えたか、名前が変わって検査が空振りしている）
    const uses = specs.filter((source) => /\bpauseClockNow\(/.test(source.text));
    expect(uses.length, 'pauseClockNow を使う spec').toBeGreaterThan(0);
  });

  it('Given 補助の本体 / When 同じ型で探す / Then pauseAt の呼び出しが見つかる（型が実物の書き方に当たる）', () => {
    // Given / When: 補助の本体は `page.clock.pauseAt(` を呼んでいる
    const helper = { file: HELPER, text: readFileSync(path.join(REPO_ROOT, HELPER), 'utf8') };
    // Then: 型が実物に当たらないと、下の検査は素の書き方が戻っても緑のまま
    expect(barePauses([helper]).length, '補助の本体の pauseAt').toBeGreaterThan(0);
  });

  it('Given e2e/specs と e2e/support / When clock.pauseAt( を探す / Then 補助の本体の外には無い', () => {
    // When
    const found = barePauses([...specs, ...supports]);
    // Then: 素の書き方は、読んでから届くまでの遅れで「Cannot fast-forward to the past」になる。`pauseClockNow`（support/clock.ts）を使う
    expect(found.join('\n'), '素の clock.pauseAt(（support/clock.ts の pauseClockNow を使う）').toBe('');
  });
});
