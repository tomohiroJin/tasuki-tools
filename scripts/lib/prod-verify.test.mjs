import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  resolveBaseUrl,
  parseAppEnv,
  parseAppStates,
  planTargets,
  extractAssets,
  verifyProd as verifyProdWith,
  formatReport,
  INDEXABLE_PATHS,
} from "./prod-verify.mjs";

/** 手元の js の本文を渡さない試験は、塊を指さない本文（空）を読めたことにする。 */
const verifyProd = (deps) => verifyProdWith({ readLocalAsset: () => "", ...deps });

/** `scripts/lib/prod-verify.mjs` の自己テスト（#675）。取得と手元の読み取りは偽物を渡し、ネットワークを叩かない。 */

const BASE = "https://tasuki.example.com";
const html = (...assets) => `<!doctype html><html><head>${assets.map((a) => `<script type="module" src="/x/${a}"></script>`).join("")}</head></html>`;
const JS = "assets/index-AAAA1111.js";
const CSS = "assets/index-BBBB2222.css";
const OTHER_JS = "assets/index-ZZZZ9999.js";

const appEnv = (name, publicPath, dist = `apps/${name}-web/dist`) => `# コメント\nAPP_NAME=${name}\nSTATIC_ONLY=1\n\nWEB_DIST=${dist}\nPUBLIC_PATH=${publicPath}\n`;
const readme = (rows) =>
  `# デプロイ手順\n\n## アプリ一覧\n\n| アプリ | サービス | ポート | 配置先 | 公開パス | 状態 |\n|---|---|---|---|---|---|\n${rows
    .map(([name, state]) => `| \`${name}\` | （無し・静的） | — | \`/var/www/x\` | \`/${name}/\` | ${state} |`)
    .join("\n")}\n\n> 注記の中の | \`ghost\` | は表ではない\n\n## 通常運用\n\n| \`later\` | a | b | c | d | 公開中 |\n`;

const target = (app, publicPath = `/${app}/`) => ({ app, publicPath, webDist: `apps/${app}-web/dist` });

/**
 * 偽の取得。`pages` は URL → 応答（`{ status, contentType, body }`）か、投げる Error。
 * 載っていない URL は 404 を返す。
 */
function fakeFetch(pages) {
  const calls = [];
  const fetchText = async (url) => {
    calls.push(url);
    const hit = pages[url];
    if (hit instanceof Error) throw hit;
    return hit ?? { status: 404, contentType: "text/plain", body: "" };
  };
  return { fetchText, calls };
}

const NOINDEX = "noindex, nofollow";
const SITE_PATHS = ["/", "/about/", "/guide/", "/privacy/", "/contact/"];
const ROOM_URL = `${BASE}/?room=VERIFY`;

/** 検索の扱いの確かめが読む、揃っている応答（5 つの道は見出し無し・参加用 URL は noindex）。 */
function indexingPages(assets) {
  const page = { status: 200, contentType: "text/html", body: html(...assets) };
  const pages = { [ROOM_URL]: { ...page, robotsTag: NOINDEX } };
  for (const p of SITE_PATHS) pages[`${BASE}${p}`] = { ...page, robotsTag: null };
  return pages;
}

/** 道具 1 つぶんの、揃っている本番の応答。 */
function healthyPages(apps, assets = [JS, CSS]) {
  const pages = { [`${BASE}/ws`]: { status: 426, contentType: "text/plain", body: "Upgrade Required" }, ...indexingPages(assets) };
  for (const t of apps) {
    const robotsTag = t.publicPath === "/" ? null : NOINDEX;
    pages[`${BASE}${t.publicPath}`] = { status: 200, contentType: "text/html; charset=utf-8", body: html(...assets), robotsTag };
    for (const a of assets) {
      pages[`${BASE}${t.publicPath}${a}`] = { status: 200, contentType: a.endsWith(".js") ? "text/javascript; charset=utf-8" : "text/css; charset=utf-8", body: "x" };
    }
  }
  return pages;
}

const localOf = (map) => (webDist) => map[webDist] ?? null;
const healthyLocal = (apps, assets = [JS, CSS]) => localOf(Object.fromEntries(apps.map((t) => [t.webDist, html(...assets)])));
/** 手元の dist/assets/ の一覧（`assets/` の下のファイル名）。`lazy` は index.html に載らない塊。 */
const healthyList = (apps, assets = [JS, CSS], lazy = []) => {
  const names = [...assets, ...lazy].map((a) => a.replace(/^assets\//, ""));
  return (webDist) => (apps.some((t) => t.webDist === webDist) ? names : null);
};
const LAZY = "assets/DiceStage3D-CCCC3333.js";

describe("resolveBaseUrl", () => {
  test("https の公開ドメインを受け取り、末尾の / を落とす", () => {
    assert.deepEqual(resolveBaseUrl({ TASUKI_E2E_BASE_URL: " https://tasuki.example.com/ " }), { ok: true, baseUrl: BASE });
  });

  test("未設定・空・URL でない値は、既定に倒さず理由を返す", () => {
    for (const env of [{}, { TASUKI_E2E_BASE_URL: "  " }, { TASUKI_E2E_BASE_URL: "tasuki.example.com" }]) {
      const r = resolveBaseUrl(env);
      assert.equal(r.ok, false, JSON.stringify(env));
      assert.match(r.problem, /TASUKI_E2E_BASE_URL/);
    }
  });

  test("http とローカル宛は拒む（本番を見たつもりで手元を見ない。e2e/harness/target.ts と同じ）", () => {
    for (const url of ["http://tasuki.example.com", "https://localhost", "https://127.0.0.1:8443", "https://192.168.1.5", "https://10.0.0.1", "https://172.16.0.1", "https://[::1]"]) {
      assert.equal(resolveBaseUrl({ TASUKI_E2E_BASE_URL: url }).ok, false, url);
    }
  });

  test("パス・問い合わせ・資格情報の付いた URL は拒む（公開パスを後ろへ足すので、根だけを受け取る）", () => {
    for (const url of ["https://tasuki.example.com/timer/", "https://tasuki.example.com/?a=1", "https://user:pw@tasuki.example.com"]) {
      assert.equal(resolveBaseUrl({ TASUKI_E2E_BASE_URL: url }).ok, false, url);
    }
  });
});

describe("resolveBaseUrl は、資格情報を文に出さない", () => {
  test("Given 資格情報の付いた http・ローカル宛・パス付きの URL / When 解く / Then 断り、文に資格情報が出ない", () => {
    // Given: 資格情報のほかにも断る理由がある値（値を文に出す判定が先に当たると、資格情報ごと出る）
    const urls = ["http://user:s3cret@tasuki.example.com", "https://user:s3cret@localhost", "https://user:s3cret@tasuki.example.com/timer/"];
    for (const url of urls) {
      // When
      const result = resolveBaseUrl({ TASUKI_E2E_BASE_URL: url });
      // Then
      assert.equal(result.ok, false, url);
      assert.doesNotMatch(result.problem, /s3cret|user:/, url);
    }
  });
});

describe("parseAppEnv", () => {
  test("コメントと空行を除き、KEY=値 を読む", () => {
    assert.deepEqual(parseAppEnv(appEnv("poker", "/poker/")), { APP_NAME: "poker", STATIC_ONLY: "1", WEB_DIST: "apps/poker-web/dist", PUBLIC_PATH: "/poker/" });
  });
});

describe("parseAppStates", () => {
  test("「アプリ一覧」の表の行だけから、道具ごとの状態を読む", () => {
    const states = parseAppStates(readme([["timer", "公開中"], ["track", "未公開（#476。配る順は NOTES）"], ["odd", "準備中"]]));
    assert.deepEqual([...states], [["timer", "published"], ["track", "unpublished"], ["odd", "unknown"]]);
  });

  test("節が無ければ空（呼び出し側が道具の欠けとして止める）", () => {
    assert.equal(parseAppStates("# 別の文書\n").size, 0);
  });
});

describe("planTargets", () => {
  const envs = (names) => names.map((n) => ({ dir: n, text: appEnv(n, `/${n}/`) }));

  test("公開中の道具を対象にし、未公開は飛ばしたと名指しする", () => {
    const plan = planTargets({ appEnvs: envs(["timer", "track"]), readme: readme([["timer", "公開中"], ["track", "未公開"]]) });
    assert.deepEqual(plan.problems, []);
    assert.deepEqual(plan.targets, [target("timer")]);
    assert.deepEqual(plan.skipped, ["track"]);
  });

  test("表に無い道具は、黙って飛ばさず名指しする", () => {
    const plan = planTargets({ appEnvs: envs(["timer", "poker"]), readme: readme([["timer", "公開中"]]) });
    assert.equal(plan.problems.length, 1);
    assert.match(plan.problems[0], /poker/);
  });

  test("表にあって app.env の無い道具も名指しする", () => {
    const plan = planTargets({ appEnvs: envs(["timer"]), readme: readme([["timer", "公開中"], ["poker", "公開中"]]) });
    assert.equal(plan.problems.length, 1);
    assert.match(plan.problems[0], /poker/);
  });

  test("状態が読めない道具は、公開中とも未公開ともせず名指しする", () => {
    const plan = planTargets({ appEnvs: envs(["timer"]), readme: readme([["timer", "準備中"]]) });
    assert.equal(plan.problems.length, 1);
    assert.match(plan.problems[0], /timer/);
    assert.deepEqual(plan.targets, []);
  });

  test("WEB_DIST・PUBLIC_PATH が欠けた app.env、/ で囲まれていない公開パスは名指しする", () => {
    const broken = [
      { dir: "a", text: "APP_NAME=a\nPUBLIC_PATH=/a/\n" },
      { dir: "b", text: "APP_NAME=b\nWEB_DIST=apps/b-web/dist\n" },
      { dir: "c", text: appEnv("c", "/c") },
      { dir: "d", text: appEnv("x", "/d/") },
    ];
    const plan = planTargets({ appEnvs: broken, readme: readme([["a", "公開中"], ["b", "公開中"], ["c", "公開中"], ["d", "公開中"]]) });
    assert.equal(plan.problems.length, 4, plan.problems.join("\n"));
    assert.deepEqual(plan.targets, []);
  });

  test("公開中の道具が 1 つも無ければ止める（確かめが空振りする）", () => {
    const none = planTargets({ appEnvs: [], readme: readme([]) });
    assert.equal(none.problems.length, 1);
    const allSkipped = planTargets({ appEnvs: envs(["track"]), readme: readme([["track", "未公開"]]) });
    assert.equal(allSkipped.problems.length, 1);
  });
});

describe("extractAssets", () => {
  test("assets/ の js と css を、重複なく並べて返す", () => {
    assert.deepEqual(extractAssets(html(JS, CSS, JS)), [JS, CSS].sort());
  });

  test("空の応答・別のページからは何も取らない", () => {
    assert.deepEqual(extractAssets(""), []);
    assert.deepEqual(extractAssets("<html><body>502 Bad Gateway</body></html>"), []);
  });
});

describe("verifyProd", () => {
  const apps = [target("landing", "/"), target("timer")];

  test("揃っていれば、道具ごとの一致と /ws の 426 を ok で返す", async () => {
    const { fetchText, calls } = fakeFetch(healthyPages(apps));
    const report = await verifyProd({ baseUrl: BASE, targets: apps, readLocalIndex: healthyLocal(apps), listLocalAssets: healthyList(apps), fetchText });
    assert.equal(report.ok, true, formatReport(report));
    assert.deepEqual(report.checks.map((c) => [c.label, c.ok]), [["landing", true], ["timer", true], ["/ws", true], ["検索", true]]);
    // 公開パスの応答・js と css の 1 本ずつ・/ws を、道具ごとに実際に取りに行っている
    const expected = [`${BASE}/`, `${BASE}/${JS}`, `${BASE}/${CSS}`, `${BASE}/timer/`, `${BASE}/timer/${JS}`, `${BASE}/timer/${CSS}`, `${BASE}/ws`];
    // 検索の扱い: 5 つの道・参加用 URL・道具の入口
    expected.push(...SITE_PATHS.map((p) => `${BASE}${p}`), ROOM_URL, `${BASE}/timer/`);
    assert.deepEqual(calls.sort(), expected.sort());
  });

  test("配信のハッシュが手元と違えば、道具と両方の名前を名指しする", async () => {
    const pages = healthyPages(apps);
    pages[`${BASE}/timer/`] = { status: 200, contentType: "text/html", body: html(OTHER_JS, CSS) };
    pages[`${BASE}/timer/${OTHER_JS}`] = { status: 200, contentType: "text/javascript", body: "" };
    const report = await verifyProd({ baseUrl: BASE, targets: apps, readLocalIndex: healthyLocal(apps), listLocalAssets: healthyList(apps), fetchText: fakeFetch(pages).fetchText });
    assert.equal(report.ok, false);
    const timer = report.checks.find((c) => c.label === "timer");
    assert.equal(timer.ok, false);
    assert.match(timer.detail, new RegExp(JS.replace(".", "\\.")));
    assert.match(timer.detail, new RegExp(OTHER_JS.replace(".", "\\.")));
    assert.equal(report.checks.find((c) => c.label === "landing").ok, true, "ずれていない道具まで巻き込まない");
  });

  test("css だけが違っても、ずれとして名指しする", async () => {
    const pages = healthyPages(apps);
    pages[`${BASE}/timer/`] = { status: 200, contentType: "text/html", body: html(JS, "assets/index-CCCC3333.css") };
    const report = await verifyProd({ baseUrl: BASE, targets: apps, readLocalIndex: healthyLocal(apps), listLocalAssets: healthyList(apps), fetchText: fakeFetch(pages).fetchText });
    assert.equal(report.checks.find((c) => c.label === "timer").ok, false);
  });

  test("空どうしを「一致」にしない（手元も配信も assets を持たない）", async () => {
    const pages = healthyPages(apps);
    pages[`${BASE}/timer/`] = { status: 200, contentType: "text/html", body: "" };
    const local = localOf({ "apps/landing-web/dist": html(JS, CSS), "apps/timer-web/dist": "" });
    const report = await verifyProd({ baseUrl: BASE, targets: apps, readLocalIndex: local, listLocalAssets: healthyList(apps), fetchText: fakeFetch(pages).fetchText });
    assert.equal(report.ok, false);
    assert.equal(report.checks.find((c) => c.label === "timer").ok, false);
  });

  test("css だけで js の無い index.html どうしも「一致」にしない", async () => {
    const one = [target("timer")];
    const report = await verifyProd({ baseUrl: BASE, targets: one, readLocalIndex: healthyLocal(one, [CSS]), listLocalAssets: healthyList(one, [CSS]), fetchText: fakeFetch(healthyPages(one, [CSS])).fetchText });
    assert.equal(report.ok, false);
  });

  test("dist が無い道具は「一致」にせず、ビルドを促す", async () => {
    const local = localOf({ "apps/landing-web/dist": html(JS, CSS) });
    const report = await verifyProd({ baseUrl: BASE, targets: apps, readLocalIndex: local, listLocalAssets: healthyList(apps), fetchText: fakeFetch(healthyPages(apps)).fetchText });
    assert.equal(report.ok, false);
    const timer = report.checks.find((c) => c.label === "timer");
    assert.equal(timer.ok, false);
    assert.match(timer.detail, /apps\/timer-web\/dist/);
    assert.match(timer.detail, /build/);
  });

  test("公開パスが 200 でなければ、本文にハッシュがあっても通さない", async () => {
    const pages = healthyPages(apps);
    pages[`${BASE}/timer/`] = { status: 503, contentType: "text/html", body: html(JS, CSS) };
    const report = await verifyProd({ baseUrl: BASE, targets: apps, readLocalIndex: healthyLocal(apps), listLocalAssets: healthyList(apps), fetchText: fakeFetch(pages).fetchText });
    const timer = report.checks.find((c) => c.label === "timer");
    assert.equal(timer.ok, false);
    assert.match(timer.detail, /503/);
  });

  test("js・css の実体が取れない・html が返る（SPA のフォールバックに吸われた）ときは通さない", async () => {
    const brokens = [
      { status: 404, contentType: "text/plain", body: "" },
      // 種類は名前どおりでも、200 でなければ通さない（状態コードと種類を別々に見る。#675 のレビュー）
      { status: 404, contentType: "text/javascript", body: "" },
      { status: 404, contentType: "text/css", body: "" },
      { status: 200, contentType: "text/html", body: html(JS) },
      new Error("reset"),
    ];
    for (const name of [JS, CSS]) {
      for (const broken of brokens) {
        const pages = healthyPages(apps);
        pages[`${BASE}/timer/${name}`] = broken;
        const report = await verifyProd({ baseUrl: BASE, targets: apps, readLocalIndex: healthyLocal(apps), listLocalAssets: healthyList(apps), fetchText: fakeFetch(pages).fetchText });
        const timer = report.checks.find((c) => c.label === "timer");
        assert.equal(timer.ok, false, `${name} ${JSON.stringify(broken)}`);
        assert.match(timer.detail, new RegExp(name.replace(".", "\\.")));
        assert.equal(report.checks.find((c) => c.label === "landing").ok, true);
      }
    }
  });

  test("/ws が 426 でなければ通さない（200 は SPA のフォールバックに吸われている）", async () => {
    for (const status of [200, 404, 502]) {
      const pages = healthyPages(apps);
      pages[`${BASE}/ws`] = { status, contentType: "text/html", body: "" };
      const report = await verifyProd({ baseUrl: BASE, targets: apps, readLocalIndex: healthyLocal(apps), listLocalAssets: healthyList(apps), fetchText: fakeFetch(pages).fetchText });
      assert.equal(report.ok, false, String(status));
      const ws = report.checks.find((c) => c.label === "/ws");
      assert.equal(ws.ok, false);
      assert.match(ws.detail, new RegExp(String(status)));
    }
  });

  test("取得が失敗しても投げずに、その道具を名指しして残りを確かめる", async () => {
    const pages = healthyPages(apps);
    pages[`${BASE}/timer/`] = new Error("fetch failed");
    pages[`${BASE}/ws`] = new Error("timeout");
    const report = await verifyProd({ baseUrl: BASE, targets: apps, readLocalIndex: healthyLocal(apps), listLocalAssets: healthyList(apps), fetchText: fakeFetch(pages).fetchText });
    assert.deepEqual(report.checks.map((c) => [c.label, c.ok]), [["landing", true], ["timer", false], ["/ws", false], ["検索", false]]);
    assert.match(report.checks[1].detail, /fetch failed/);
  });

  describe("index.html に載らない遅延読み込みの塊", () => {
    const dice = [target("dice")];
    const lazyList = healthyList(dice, [JS, CSS], [LAZY]);
    const withLazy = (lazyResponse) => {
      const pages = healthyPages(dice);
      pages[`${BASE}/dice/${LAZY}`] = lazyResponse;
      return pages;
    };
    const base = (name) => name.replace(/^assets\//, "");
    /** 入口の js の本文（Vite の出力と同じ `./名前.js` の動的 import）が、渡した塊を指す。ほかの js の本文は `bodies` で足す */
    const entryImports = (names, bodies = {}) => (webDist, file) => {
      if (file === base(JS)) return names.map((n) => `import(\`./${base(n)}\`)`).join(";");
      return bodies[file] ?? "";
    };
    const run = (pages, list = lazyList, readLocalAsset = entryImports([LAZY])) =>
      verifyProdWith({ baseUrl: BASE, targets: dice, readLocalIndex: healthyLocal(dice), listLocalAssets: list, readLocalAsset, fetchText: fakeFetch(pages).fetchText });

    test("Given 手元の dist/assets に index.html に載らない DiceStage3D-xxxx.js / When 配信がそれを 404 で返す / Then dice の行が NG で、名前を出す", async () => {
      const report = await run(withLazy({ status: 404, contentType: "text/plain", body: "" }));
      assert.equal(report.ok, false);
      const row = report.checks.find((c) => c.label === "dice");
      assert.equal(row.ok, false);
      assert.match(row.detail, /DiceStage3D-CCCC3333\.js/);
      assert.match(row.detail, /404/);
    });

    test("Given 同じ塊が text/html で返る / Then NG（SPA のフォールバックに吸われている疑い）", async () => {
      const report = await run(withLazy({ status: 200, contentType: "text/html", body: html(JS) }));
      const row = report.checks.find((c) => c.label === "dice");
      assert.equal(row.ok, false);
      assert.match(row.detail, /DiceStage3D-CCCC3333\.js/);
      assert.match(row.detail, /SPA/);
    });

    test("Given 塊が取得に失敗する / Then NG で名前を出す", async () => {
      const report = await run(withLazy(new Error("reset")));
      const row = report.checks.find((c) => c.label === "dice");
      assert.equal(row.ok, false);
      assert.match(row.detail, /DiceStage3D-CCCC3333\.js/);
    });

    test("Given 塊が 200 の JavaScript / Then OK で、本数に数える", async () => {
      const report = await run(withLazy({ status: 200, contentType: "text/javascript; charset=utf-8", body: "export {}" }));
      assert.equal(report.ok, true, formatReport(report));
      const row = report.checks.find((c) => c.label === "dice");
      assert.match(row.detail, /遅延読み込みの塊 1 本/);
      assert.match(row.detail, /DiceStage3D-CCCC3333\.js/);
    });

    test("Given 塊を持たない道具 / Then 今までと同じ OK の文", async () => {
      const report = await run(healthyPages(dice), healthyList(dice), entryImports([]));
      const row = report.checks.find((c) => c.label === "dice");
      assert.equal(row.ok, true, formatReport(report));
      assert.equal(row.detail, "/dice/ 一致（2 本: assets/index-AAAA1111.js, assets/index-BBBB2222.css）");
    });

    test("Given 手元の dist/assets の一覧が読めない・空 / Then 「一致」と出さず NG", async () => {
      for (const list of [() => null, () => []]) {
        // 入口が塊を指さない本文にして、一覧の欠けだけが NG の理由になる形にする
        const report = await run(healthyPages(dice), list, entryImports([]));
        const row = report.checks.find((c) => c.label === "dice");
        assert.equal(row.ok, false);
        assert.match(row.detail, /dist\/assets/);
        assert.doesNotMatch(row.detail, /一致/);
      }
    });

    test("Given 塊は css など js でない / Then 取りに行かない（js だけが動的 import の塊）", async () => {
      const { fetchText, calls } = fakeFetch(healthyPages(dice));
      const report = await verifyProd({
        baseUrl: BASE,
        targets: dice,
        readLocalIndex: healthyLocal(dice),
        listLocalAssets: healthyList(dice, [JS, CSS], ["assets/Stage-DDDD4444.css", "assets/Stage-DDDD4444.js.map"]),
        fetchText,
      });
      assert.equal(report.ok, true, formatReport(report));
      assert.equal(calls.some((u) => /Stage-DDDD4444/.test(u)), false);
    });

    test("Given 手元の dist/assets に前のビルドの js が残り、入口はそれを指さない / Then 取りに行かず、OK で本数にも数えない", async () => {
      const { fetchText, calls } = fakeFetch(healthyPages(dice));
      const report = await verifyProdWith({
        baseUrl: BASE,
        targets: dice,
        readLocalIndex: healthyLocal(dice),
        listLocalAssets: healthyList(dice, [JS, CSS], ["assets/DiceStage3D-OLD00000.js", "assets/index-OLD11111.js"]),
        readLocalAsset: entryImports([]),
        fetchText,
      });
      assert.equal(report.ok, true, formatReport(report));
      assert.equal(calls.some((u) => /OLD/.test(u)), false, "古いビルドの js を取りに行った");
      assert.doesNotMatch(report.checks.find((c) => c.label === "dice").detail, /遅延読み込みの塊/);
    });

    test("Given 入口が指す塊が、さらに別の塊を指す / Then 推移で辿り、奥の塊が届かなければ NG（古い塊は取りに行かない）", async () => {
      const INNER = "assets/Dice3DInner-EEEE5555.js";
      const OLD = "assets/Old-FFFF6666.js";
      const list = healthyList(dice, [JS, CSS], [LAZY, INNER, OLD]);
      const reader = entryImports([LAZY], { [base(LAZY)]: `import("./${base(INNER)}")` });
      const pages = withLazy({ status: 200, contentType: "text/javascript", body: "" });
      pages[`${BASE}/dice/${INNER}`] = { status: 404, contentType: "text/plain", body: "" };
      const missing = await run(pages, list, reader);
      const row = missing.checks.find((c) => c.label === "dice");
      assert.equal(row.ok, false);
      assert.match(row.detail, /Dice3DInner-EEEE5555\.js/);

      pages[`${BASE}/dice/${INNER}`] = { status: 200, contentType: "text/javascript", body: "" };
      const { fetchText, calls } = fakeFetch(pages);
      const fine = await verifyProdWith({ baseUrl: BASE, targets: dice, readLocalIndex: healthyLocal(dice), listLocalAssets: list, readLocalAsset: reader, fetchText });
      assert.equal(fine.ok, true, formatReport(fine));
      assert.match(fine.checks.find((c) => c.label === "dice").detail, /遅延読み込みの塊 2 本/);
      assert.equal(calls.some((u) => /Old-FFFF6666/.test(u)), false);
    });

    test("Given 入口が塊を名指しするのに、手元の dist/assets に無い / Then NG（ビルドが不完全）", async () => {
      const report = await run(healthyPages(dice), healthyList(dice), entryImports([LAZY]));
      const row = report.checks.find((c) => c.label === "dice");
      assert.equal(row.ok, false);
      assert.match(row.detail, /DiceStage3D-CCCC3333\.js/);
      assert.match(row.detail, /手元/);
    });

    test("Given 手元の入口の js の本文を読めない / Then 「一致」と出さず NG", async () => {
      const report = await run(healthyPages(dice), healthyList(dice), () => null);
      const row = report.checks.find((c) => c.label === "dice");
      assert.equal(row.ok, false);
      assert.match(row.detail, /本文を読めません/);
      assert.doesNotMatch(row.detail, /一致/);
    });
  });

  test("対象が 0 本なら ok にしない", async () => {
    const report = await verifyProd({ baseUrl: BASE, targets: [], readLocalIndex: localOf({}), listLocalAssets: () => null, fetchText: fakeFetch(healthyPages([])).fetchText });
    assert.equal(report.ok, false);
  });
});

describe("formatReport", () => {
  test("道具ごとの行と、ずれの件数を出す", async () => {
    const apps = [target("landing", "/"), target("timer")];
    const pages = healthyPages(apps);
    pages[`${BASE}/ws`] = { status: 200, contentType: "text/html", body: "" };
    const report = await verifyProd({ baseUrl: BASE, targets: apps, readLocalIndex: healthyLocal(apps), listLocalAssets: healthyList(apps), fetchText: fakeFetch(pages).fetchText });
    const text = formatReport(report);
    assert.match(text, /OK\s+landing/);
    assert.match(text, /OK\s+timer/);
    assert.match(text, /NG\s+\/ws/);
    assert.match(text, /1 件/);
  });
});

describe("検索の扱い（#943）", () => {
  const apps = [target("landing", "/"), target("timer")];
  const run = (pages) => verifyProd({ baseUrl: BASE, targets: apps, readLocalIndex: healthyLocal(apps), listLocalAssets: healthyList(apps), fetchText: fakeFetch(pages).fetchText });
  const row = (report) => report.checks.find((c) => c.label === "検索");

  test("Given 揃っている応答 / Then OK で、本数の数え方は道具の数のまま", async () => {
    const report = await run(healthyPages(apps));
    assert.equal(row(report).ok, true, formatReport(report));
    assert.match(formatReport(report), /OK: 2 本の道具と \/ws/);
  });

  test("Given 5 つの道のどれかに noindex が残る / Then NG で、その道を名指しする", async () => {
    for (const p of SITE_PATHS) {
      for (const robotsTag of [NOINDEX, "none"]) {
        const pages = healthyPages(apps);
        pages[`${BASE}${p}`] = { ...pages[`${BASE}${p}`], robotsTag };
        const report = await run(pages);
        assert.equal(report.ok, false, p);
        assert.ok(row(report).detail.includes(`${p} に noindex`), `${p}: ${row(report).detail}`);
      }
    }
  });

  test("Given 参加用 URL か道具の入口に noindex が無い / Then NG で、その URL を名指しする", async () => {
    for (const path of ["/?room=VERIFY", "/timer/"]) {
      for (const robotsTag of [null, "nofollow"]) {
        const pages = healthyPages(apps);
        pages[`${BASE}${path}`] = { ...pages[`${BASE}${path}`], robotsTag };
        const report = await run(pages);
        assert.equal(row(report).ok, false, path);
        assert.ok(row(report).detail.includes(`${path} に noindex がありません`), row(report).detail);
      }
    }
  });

  test("Given 5 つの道が 200 でない・取得に失敗する / Then 「noindex が無い」で通さず NG", async () => {
    for (const broken of [{ status: 404, contentType: "text/plain", body: "", robotsTag: null }, new Error("reset")]) {
      const pages = healthyPages(apps);
      pages[`${BASE}/about/`] = broken;
      const report = await run(pages);
      assert.equal(row(report).ok, false);
      assert.match(row(report).detail, /\/about\//);
    }
  });

  test("5 つの道は、説明のページの正本（web-kit の SITE_PAGES）と玄関に一致する", () => {
    const source = fs.readFileSync(new URL("../../packages/web-kit/src/room/site-pages.ts", import.meta.url), "utf8");
    const hrefs = [...source.matchAll(/href: '([^']+)' \}/g)].map((m) => m[1]);
    assert.equal(hrefs.length, 4, "SITE_PAGES の読み取りが空振りしています");
    assert.deepEqual([...INDEXABLE_PATHS], ["/", ...hrefs]);
  });
});
