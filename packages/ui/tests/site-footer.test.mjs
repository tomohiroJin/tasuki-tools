/**
 * サイトのフッター（`.ui-site-footer`・#738）の CSS の契約。
 *
 * 見た目の合否は E2E が測る。ここは、リンクの当たりが 44px を割らないこと・
 * 部品層から読まれていることを字面で固定する。規則が見つからないまま緑にならないよう、`foundBody` で件数を見る。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { foundBody, rulesOf } from '@tasuki/test-css/css-rules';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = (p) => readFileSync(root + p, 'utf8');
const css = read('packages/ui/src/components/site-footer.css');

test('Given site-footer.css / When リンクの規則を読む / Then min-block-size が --tap-target（2.75rem）', () => {
  const body = foundBody(rulesOf(css, '.ui-site-footer a'), '.ui-site-footer a');
  assert.match(body, /min-block-size:\s*var\(--tap-target\);/);
});

test('Given components/index.css / When import を読む / Then site-footer.css を読む', () => {
  assert.match(read('packages/ui/src/components/index.css'), /@import '\.\/site-footer\.css';/);
});
