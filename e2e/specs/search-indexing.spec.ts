/**
 * 検索エンジンに出すのは、玄関と説明のページだけ（#943）。
 *
 * ブラウザを開かず HTTP だけで、実 Caddy の `X-Robots-Tag` を見る。**出る側と出ない側の両方を見る**
 * （出る側だけでは照合が何にでも当たっても緑になり、出ない側だけでは 1 つも出ていなくても緑になる）。
 *
 * `@smoke` は本番にも当てる（`pnpm e2e:prod`）。Caddy と玄関を配るまで赤になる。
 *
 * タグは describe のタイトルの先頭に置く（`e2e/tests/spec-tags.test.ts`）。
 *
 * @requirements #943
 */
import { expect, test } from '../fixtures/test';
import { TOOL_PATHS } from '../support/tool-lists';

const NOINDEX = 'noindex, nofollow';

/** 検索に出すページ（`packages/web-kit/src/room/site-pages.ts` の `SITE_PAGES` と、玄関）。 */
const INDEXABLE = ['/', '/about/', '/guide/', '/privacy/', '/contact/'];

/** 出してはいけない URL。 */
const UNINDEXED = [
  // 問い合わせの付いた URL は、経路が合っていても全部（参加用 URL を載せない）。
  // 中身の無い `/?` は、Playwright が送る前に `/` へ直すので、ここでは試せない
  '/?room=ABC123',
  '/?utm_source=x',
  '/about/?room=ABC123',
  '/guide/?back=%2F%3Froom%3DABC123',
  // 正本と違う形（末尾の / の有無・大文字・重ねた /・符号化・その下の経路）
  '/about',
  '/guide',
  '/privacy',
  '/contact',
  '/About/',
  '//',
  '//about/',
  '/about//',
  '/%61bout/',
  '/about/x',
  // 玄関の実体・知らない経路・資材・無いファイル
  '/index.html',
  '/no-such',
  '/no-such.txt',
  '/og.png',
  '/robots.txt',
  '/timer/assets/no-such.js',
  // 道具の入口と参加用の形
  ...TOOL_PATHS,
  '/timer/?room=ABC123',
];

test.describe('@smoke 検索エンジンに出すのは玄関と説明のページだけ', () => {
  for (const path of INDEXABLE) {
    test(`Given 稼働中のサイト / When ${path} を GET / Then 200 で X-Robots-Tag が付かない`, async ({ request, baseURL }) => {
      // `//…` が相手先の指定と読まれないように、基準の URL を文字列で足す
      const response = await request.get(`${new URL(baseURL!).origin}${path}`);

      expect(response.status(), `${path} の応答`).toBe(200);
      expect(response.headers()['x-robots-tag'], `${path} の X-Robots-Tag`).toBeUndefined();
    });
  }

  for (const path of UNINDEXED) {
    test(`Given 稼働中のサイト / When ${path} を GET / Then X-Robots-Tag: noindex, nofollow が付く`, async ({ request, baseURL }) => {
      const response = await request.get(`${new URL(baseURL!).origin}${path}`, { maxRedirects: 0 });

      expect(response.headers()['x-robots-tag'], `${path}（${response.status()}）の X-Robots-Tag`).toBe(NOINDEX);
    });
  }
});
