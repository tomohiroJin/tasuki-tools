/**
 * 読み込み中の一言（#472）。部品層の規則は `.ui-note.loading-note` の組のセレクタ（`.ui-` 始まりを保つため）。
 * 組で書くと、`ui-note` を持たない要素には効かない。読み込み中の一言を描く部品（web-kit の `LoadingView`）が
 * `loading-note` と `ui-note` の両方のクラスを持つことと、各アプリがそれを読むことを固定する。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = (p) => readFileSync(root + p, 'utf8');

test('Given 部品層の CSS / When 読み込み中の規則を探す / Then セレクタは .ui-note.loading-note の組', () => {
  const css = read('packages/ui/src/components/loading-note.css');
  assert.match(css, /^\.ui-note\.loading-note \{/m);
  assert.doesNotMatch(css, /^\.loading-note \{/m);
});

test('Given packages/web-kit/src/room/loading-view.tsx / When 読み込み中の一言を探す / Then loading-note と ui-note の両方を持つ', () => {
  const hits = [...read('packages/web-kit/src/room/loading-view.tsx').matchAll(/className="([^"]*\bloading-note\b[^"]*)"/g)];
  assert.equal(hits.length, 1);
  assert.deepEqual(hits[0][1].split(/\s+/).sort(), ['loading-note', 'ui-note']);
});

for (const a of ['agenda', 'amida', 'checkin', 'dice', 'poker', 'roulette', 'topic', 'track', 'vote']) {
  test(`Given ${a}-web の src / When 読み込み中の一言を探す / Then 自前の loading-note を持たず web-kit の LoadingView を読む`, () => {
    const src = `apps/${a}-web/src`;
    assert.match(read(`${src}/App.tsx`), /LoadingView.*from '@tasuki\/web-kit\/room'/);
    const files = readdirSync(root + src, { recursive: true }).filter((f) => /\.(tsx?|css)$/.test(f));
    assert.deepEqual(files.filter((f) => read(`${src}/${f}`).includes('loading-note')), []);
  });
}
