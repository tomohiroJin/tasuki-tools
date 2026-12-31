/**
 * 本番に配った後の、読むだけの確かめの判定（#675）。
 *
 * 入口は `scripts/verify-prod.mjs`（`pnpm verify:prod`）。ここは判定だけを置き、取得（`fetchText`）と
 * 手元の読み取り（`readLocalIndex`）は引数で受け取る。テストは偽物を渡す。
 *
 * ## 何を確かめるか
 *
 * - **公開中の道具ごと**（`deploy/<app>/app.env` と `deploy/README.md` の「アプリ一覧」の表から導く）
 *   - 公開パスが 200 を返す
 *   - 配信の `index.html` が指す `assets/` の js・css の名前（ビルドのハッシュつき）が、手元の `dist/index.html` と同じ
 *   - その js・css の 1 本ずつが 200 で、名前どおりの種類として返る（SPA のフォールバックに吸われて html が返っていない）
 *   - `index.html` が読む js の本文から（推移で）辿れる、`index.html` に載らない js（動的 import の塊。3D など）も、同じく 200 で JavaScript として返る（#725）。
 *     手元の `dist/assets/` に前のビルドの js が残っていても、入口から辿れないものは取りに行かない。
 *     手元の一覧が読めない・空・入口の本文が読めない・入口が名指しする塊が手元に無いなら「一致」と言わず NG。入口が塊を指さない道具は、塊 0 本で OK
 * - **`/ws` が 426**（唯一の WebSocket の入口。200 なら SPA のフォールバックに吸われている）
 * - **検索の扱い**（#943）: 玄関と説明のページ（{@link INDEXABLE_PATHS}）が 200 で、`X-Robots-Tag` に noindex が無い。
 *   参加用 URL（`/?room=`）と道具の入口には noindex がある
 *
 * ## 「一致」と言わない形（過去に、空どうしの比較で偽の「一致」が出た）
 *
 * 手元か配信のどちらかが空・js を 1 つも持たない・`dist` が無い・表に無い道具がある・対象が 0 本のときは、
 * 比べずに名指しして NG にする。**迷ったら NG に倒す。**
 *
 * ## 何を確かめないか
 *
 * - 同期サーバーの `ActiveState`・`NRestarts`（`ssh` が要る。入口が手で流すコマンドを案内する）
 * - 画面の動き（`pnpm e2e:prod`。入口が `--e2e` で続けて流す）
 * - 手元の `dist` が、配った時のビルドかどうか（作り直していれば、作り直した方と比べる）
 *
 * 設計方針: 純粋関数と、I/O を引数で受ける関数だけを置く。追加依存は禁止。
 */

/** ローカル宛と判断するホスト名・IP（`e2e/harness/target.ts` の `LOCAL_HOST_PATTERNS` と同じ並び）。 */
const LOCAL_HOST_PATTERNS = [/^localhost$/i, /^127\./, /^\[?::1\]?$/, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./];

const ENV_NAME = "TASUKI_E2E_BASE_URL";

/**
 * 検索エンジンに出す経路（#943）。玄関と説明のページ。
 * 正本は `packages/web-kit/src/room/site-pages.ts` の `SITE_PAGES`（一致は自己テストが守る）と `deploy/caddy/tasuki.conf`。
 */
export const INDEXABLE_PATHS = ["/", "/about/", "/guide/", "/privacy/", "/contact/"];

/**
 * 接続先を環境変数から決める。**既定値を持たせない**（`pnpm e2e:prod` と同じ変数・同じ拒み方）。
 * @param {Record<string, string | undefined>} env
 * @returns {{ ok: true, baseUrl: string } | { ok: false, problem: string }}
 */
export function resolveBaseUrl(env) {
  const raw = env[ENV_NAME]?.trim() ?? "";
  if (raw === "") return { ok: false, problem: `${ENV_NAME} が必要です（例: ${ENV_NAME}=https://<公開ドメイン> pnpm verify:prod）` };
  let url;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, problem: `${ENV_NAME} が URL として解釈できません: ${raw}` };
  }
  // 資格情報は、値を文に出すほかの判定より先に見る（http やローカル宛の文が、値ごと資格情報を出さないように）
  if (url.username !== "" || url.password !== "") return { ok: false, problem: `${ENV_NAME} に資格情報を含めないでください` };
  if (url.protocol !== "https:") return { ok: false, problem: `${ENV_NAME} は https のみ受け取ります（受け取った値: ${raw}）` };
  if (LOCAL_HOST_PATTERNS.some((p) => p.test(url.hostname))) {
    return { ok: false, problem: `${ENV_NAME} にローカル宛の URL が指定されています（${raw}）。本番を確かめたつもりで手元を見ないよう拒みます` };
  }
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "") {
    return { ok: false, problem: `${ENV_NAME} はサイトの根だけを指定してください（公開パスは道具ごとに足します。受け取った値: ${raw}）` };
  }
  return { ok: true, baseUrl: url.origin };
}

/** `app.env` の `KEY=値` を読む（コメントと空行を除く。値の引用符は使っていないので剥がさない）。 */
export function parseAppEnv(text) {
  const values = {};
  for (const line of text.split("\n")) {
    const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line.trim());
    if (m) values[m[1]] = m[2].trim();
  }
  return values;
}

/**
 * `deploy/README.md` の「アプリ一覧」の表から、道具ごとの公開の状態を読む（表が正本。同 README「公開範囲の方針」）。
 * 見るのは見出し `## アプリ一覧` から次の `## ` までの、先頭のセルが `` `<名前>` `` の行だけ。
 * @returns {Map<string, "published" | "unpublished" | "unknown">}
 */
export function parseAppStates(readme) {
  const states = new Map();
  let inSection = false;
  for (const line of readme.split("\n")) {
    if (/^## /.test(line)) inSection = /^## アプリ一覧\s*$/.test(line);
    if (!inSection) continue;
    const m = /^\|\s*`([a-z0-9-]+)`\s*\|/.exec(line);
    if (!m) continue;
    const cells = line.split("|").map((c) => c.trim());
    const state = cells[cells.length - 2] ?? "";
    states.set(m[1], state.startsWith("公開中") ? "published" : state.startsWith("未公開") ? "unpublished" : "unknown");
  }
  return states;
}

/**
 * 確かめる道具を決める。**道具の欠けを黙って飛ばさない。**
 * @param {{ appEnvs: { dir: string, text: string }[], readme: string }} input `dir` は `deploy/` の下のディレクトリ名
 * @returns {{ targets: { app: string, publicPath: string, webDist: string }[], skipped: string[], problems: string[] }}
 */
export function planTargets({ appEnvs, readme }) {
  const states = parseAppStates(readme);
  const targets = [];
  const skipped = [];
  const problems = [];
  for (const { dir, text } of appEnvs) {
    const env = parseAppEnv(text);
    const where = `deploy/${dir}/app.env`;
    if (env.APP_NAME !== dir) {
      problems.push(`${where}: APP_NAME（${env.APP_NAME ?? "無し"}）がディレクトリ名と違います`);
      continue;
    }
    const state = states.get(dir);
    if (state === undefined) {
      problems.push(`${dir}: deploy/README.md の「アプリ一覧」の表に行がありません（公開中か未公開かを決められない）`);
      continue;
    }
    if (state === "unknown") {
      problems.push(`${dir}: deploy/README.md の「アプリ一覧」の状態が「公開中」「未公開」のどちらでも始まりません`);
      continue;
    }
    if (state === "unpublished") {
      skipped.push(dir);
      continue;
    }
    if (!env.WEB_DIST) {
      problems.push(`${where}: WEB_DIST がありません`);
      continue;
    }
    if (!/^\/(?:[a-z0-9-]+\/)?$/.test(env.PUBLIC_PATH ?? "")) {
      problems.push(`${where}: PUBLIC_PATH（${env.PUBLIC_PATH ?? "無し"}）が / か /<名前>/ の形ではありません`);
      continue;
    }
    targets.push({ app: dir, publicPath: env.PUBLIC_PATH, webDist: env.WEB_DIST });
  }
  const dirs = new Set(appEnvs.map((a) => a.dir));
  for (const name of states.keys()) {
    if (!dirs.has(name)) problems.push(`${name}: deploy/README.md の「アプリ一覧」の表にあるのに、deploy/${name}/app.env がありません`);
  }
  if (problems.length === 0 && targets.length === 0) problems.push("公開中の道具が 1 つもありません（確かめが空振りします）");
  return { targets, skipped, problems };
}

/** `index.html` が指す `assets/` の js・css の名前（重複なし・並べ替え済み）。 */
export function extractAssets(html) {
  return [...new Set(String(html).match(/assets\/[A-Za-z0-9_.-]+\.(?:js|css)/g) ?? [])].sort();
}

const isJs = (name) => name.endsWith(".js");
/** 比べてよい `index.html` か（js を 1 本も指さないものは、空の応答か別のページ。空どうしを「一致」にしない）。 */
const hasEntry = (assets) => assets.some(isJs);
const errorText = (e) => String(e?.cause?.message ?? e?.message ?? e).split("\n")[0];

/** `assets/` の 1 本が 200 で、名前どおりの種類（js・css）として返るか。揃っていれば null、そうでなければ理由。 */
async function checkAsset(pageUrl, name, fetchText) {
  let asset;
  try {
    asset = await fetchText(`${pageUrl}${name}`);
  } catch (e) {
    return `${name} の取得に失敗しました（${errorText(e)}）`;
  }
  if (asset.status !== 200) return `${name} が ${asset.status} を返しました（200 を期待）`;
  const expected = isJs(name) ? /javascript/i : /css/i;
  if (!expected.test(asset.contentType ?? "")) {
    return `${name} が ${isJs(name) ? "JavaScript" : "CSS"} として返りません（content-type: ${asset.contentType ?? "無し"}。SPA のフォールバックに吸われている疑い）`;
  }
  return null;
}

/** js の本文が指す、同じ階層の js の名前（`./名前.js`・`assets/名前.js`。Vite の動的 import の出力）。 */
function referencedJs(body) {
  return [...new Set([...String(body).matchAll(/(?:\.\/|assets\/)([A-Za-z0-9_.-]+\.js)\b/g)].map((m) => m[1]))];
}

/**
 * 入口の js（`index.html` が読むもの）から、本文の参照を推移で辿って届くはずの塊（js）を集める。
 * 入口が塊を指さなければ空（問題なし）。指しているのに手元に無い・本文を読めないときは problem を返す。
 * @returns {{ lazy: string[], problem: string | null }} `lazy` は `assets/<名前>` の形・並べ替え済み
 */
function traceLazyChunks({ webDist, entries, localFiles, readLocalAsset }) {
  const present = new Set(localFiles);
  const entryNames = entries.map((name) => name.replace(/^assets\//, ""));
  const seen = new Set(entryNames);
  const queue = [...entryNames];
  const lazy = [];
  while (queue.length > 0) {
    const file = queue.shift();
    const body = readLocalAsset(webDist, file);
    if (body === null) return { lazy, problem: `手元の ${webDist}/assets/${file} の本文を読めません（遅延読み込みの塊を辿れません。先に pnpm build）` };
    for (const ref of referencedJs(body)) {
      if (seen.has(ref)) continue;
      seen.add(ref);
      if (!present.has(ref)) return { lazy, problem: `${file} が名指しする assets/${ref} が、手元の ${webDist}/assets/ にありません（ビルドが不完全）` };
      lazy.push(`assets/${ref}`);
      queue.push(ref);
    }
  }
  return { lazy: lazy.sort(), problem: null };
}

/** 道具 1 つを確かめる。 */
async function checkApp(baseUrl, { app, publicPath, webDist }, readLocalIndex, listLocalAssets, readLocalAsset, fetchText) {
  const fail = (detail) => ({ label: app, ok: false, detail: `${publicPath} ${detail}` });

  const localHtml = readLocalIndex(webDist);
  if (localHtml === null) return fail(`手元の ${webDist}/index.html がありません（先に pnpm build）`);
  const local = extractAssets(localHtml);
  if (!hasEntry(local)) return fail(`手元の ${webDist}/index.html に assets/ の js がありません（ビルドが不完全）`);

  const pageUrl = `${baseUrl}${publicPath}`;
  let page;
  try {
    page = await fetchText(pageUrl);
  } catch (e) {
    return fail(`取得に失敗しました（${errorText(e)}）`);
  }
  if (page.status !== 200) return fail(`が ${page.status} を返しました（200 を期待）`);
  const remote = extractAssets(page.body);
  if (!hasEntry(remote)) return fail("の応答に assets/ の js がありません（空の応答か、別のページ）");

  if (local.join("\n") !== remote.join("\n")) {
    const onlyLocal = local.filter((a) => !remote.includes(a));
    const onlyRemote = remote.filter((a) => !local.includes(a));
    return fail(`ずれ: 手元だけ [${onlyLocal.join(", ")}] / 配信だけ [${onlyRemote.join(", ")}]`);
  }

  // 名前が同じでも、実体が届いているとは限らない（転送が途中で止まると、index.html だけが新しい）
  const broken = (await Promise.all(remote.map((name) => checkAsset(pageUrl, name, fetchText)))).filter((p) => p !== null);
  if (broken.length > 0) return fail(broken.join(" / "));

  // index.html に載らない遅延読み込みの塊（動的 import。3D など）。入口の js の本文から辿れるものだけを確かめる（#725）。
  // 手元の dist/assets/ に前のビルドの js が残っていても、本番に無いその名前を取りに行かない
  const localFiles = listLocalAssets(webDist);
  if (localFiles === null || localFiles.length === 0) {
    return fail(`手元の ${webDist}/assets/ の一覧を読めません（無い・空。遅延読み込みの塊を確かめられません。先に pnpm build）`);
  }
  const traced = traceLazyChunks({ webDist, entries: local.filter(isJs), localFiles, readLocalAsset });
  if (traced.problem !== null) return fail(traced.problem);
  const lazy = traced.lazy;
  const brokenLazy = (await Promise.all(lazy.map((name) => checkAsset(pageUrl, name, fetchText)))).filter((p) => p !== null);
  if (brokenLazy.length > 0) return fail(`遅延読み込みの塊が届いていません: ${brokenLazy.join(" / ")}`);
  const lazyNote = lazy.length > 0 ? `。遅延読み込みの塊 ${lazy.length} 本: ${lazy.join(", ")}` : "";
  return { label: app, ok: true, detail: `${publicPath} 一致（${remote.length} 本: ${remote.join(", ")}）${lazyNote}` };
}

/** `/ws` が 426 を返すか（WebSocket でない GET に、同期サーバーが Upgrade を求める）。 */
async function checkWs(baseUrl, fetchText) {
  let res;
  try {
    res = await fetchText(`${baseUrl}/ws`);
  } catch (e) {
    return { label: "/ws", ok: false, detail: `取得に失敗しました（${errorText(e)}）` };
  }
  if (res.status !== 426) {
    return { label: "/ws", ok: false, detail: `${res.status} を返しました（426 を期待。200 なら SPA のフォールバックに吸われている）` };
  }
  return { label: "/ws", ok: true, detail: "426" };
}

/** 参加用 URL の形（`/?room=CODE`）を読むための値。静的な配信を読むだけで、同期サーバーには届かない。 */
const PROBE_ROOM_PATH = "/?room=VERIFY";

/** `X-Robots-Tag` の値が、検索から外す指定か（`none` は `noindex, nofollow` と同じ）。 */
const isNoindex = (value) => /\b(?:noindex|none)\b/i.test(value ?? "");

/** 1 つの URL の `X-Robots-Tag` を読み、`indexable` のとおりでなければ理由を返す。 */
async function checkRobots(baseUrl, path, indexable, fetchText) {
  let res;
  try {
    res = await fetchText(`${baseUrl}${path}`);
  } catch (e) {
    return `${path} の取得に失敗しました（${errorText(e)}）`;
  }
  // 出るはずの道が 404 や 503 でも見出しは無いので、状態コードを先に見る
  if (res.status !== 200) return `${path} が ${res.status} を返しました（200 を期待）`;
  if (indexable && isNoindex(res.robotsTag)) return `${path} に noindex が付いています（検索に出すページ）`;
  if (!indexable && !isNoindex(res.robotsTag)) return `${path} に noindex がありません（検索に出してはいけない URL）`;
  return null;
}

/** 検索に出る範囲が、玄関と説明のページだけになっているか（#943）。 */
async function checkIndexing(baseUrl, targets, fetchText) {
  const toolPaths = targets.map((t) => t.publicPath).filter((p) => !INDEXABLE_PATHS.includes(p));
  const results = await Promise.all([
    ...INDEXABLE_PATHS.map((path) => checkRobots(baseUrl, path, true, fetchText)),
    ...[PROBE_ROOM_PATH, ...toolPaths].map((path) => checkRobots(baseUrl, path, false, fetchText)),
  ]);
  const problems = results.filter((p) => p !== null);
  if (problems.length > 0) return { label: "検索", ok: false, detail: problems.join(" / ") };
  return { label: "検索", ok: true, detail: `出るのは ${INDEXABLE_PATHS.join(" ")} だけ（参加用 URL と道具の入口 ${toolPaths.length} 本は noindex）` };
}

/**
 * 本番を読んで確かめる。投げない（取得の失敗も、その行の NG にする）。
 * @param {{
 *   baseUrl: string,
 *   targets: { app: string, publicPath: string, webDist: string }[],
 *   readLocalIndex: (webDist: string) => string | null,
 *   listLocalAssets: (webDist: string) => string[] | null,
 *   fetchText: (url: string) => Promise<{ status: number, contentType: string | null, body: string, robotsTag?: string | null }>,
 * }} deps `readLocalIndex` は `<webDist>/index.html` の中身（無ければ null）。
 *   `listLocalAssets` は `<webDist>/assets/` の下のファイル名（index.html に載らない塊も含む。読めなければ null）。
 *   `readLocalAsset` は `<webDist>/assets/<名前>` の本文（読めなければ null）。入口の js から塊を辿るのに使う
 * @returns {Promise<{ ok: boolean, baseUrl: string, checks: { label: string, ok: boolean, detail: string }[] }>}
 */
export async function verifyProd({ baseUrl, targets, readLocalIndex, listLocalAssets, readLocalAsset, fetchText }) {
  const checks = await Promise.all([...targets.map((t) => checkApp(baseUrl, t, readLocalIndex, listLocalAssets, readLocalAsset, fetchText)), checkWs(baseUrl, fetchText), checkIndexing(baseUrl, targets, fetchText)]);
  return { ok: targets.length > 0 && checks.every((c) => c.ok), baseUrl, checks };
}

/** 結果を、行ごとの文章にする。 */
export function formatReport({ ok, checks }) {
  const width = Math.max(...checks.map((c) => c.label.length));
  const lines = checks.map((c) => `  ${c.ok ? "OK" : "NG"}  ${c.label.padEnd(width)}  ${c.detail}`);
  const failed = checks.filter((c) => !c.ok).length;
  // 道具の行のほかは、/ws と検索の扱いの 2 行
  const apps = checks.length - 2;
  lines.push(ok ? `OK: ${apps} 本の道具と /ws・検索の扱いが揃っています` : failed > 0 ? `NG: ${failed} 件が揃っていません` : "NG: 確かめる道具が 0 本です");
  return lines.join("\n");
}
