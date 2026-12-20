/**
 * 「画面に触れる PR か・どのアプリを撮るか」の判定（#806）。
 *
 * 表は `e2e/screenshots/targets.json`（撮る側の spec も同じ表を読む）。**撮るのは見せるためで、合否に使わない**（ADR 0035 決定 4）ので、
 * 迷ったら全アプリを撮る側へ倒す（fail-open。撮りすぎても時間が掛かるだけで、撮り損ねは「見せ損ね」になる）。
 */
import fs from "node:fs";

/** 表を読む。 */
export function loadTargets(url = new URL("../../e2e/screenshots/targets.json", import.meta.url)) {
  return JSON.parse(fs.readFileSync(url, "utf8"));
}

/** 画面を変えない変更（試験・文書）。置き場がアプリでも、これだけなら撮らない。 */
function isNotScreenFile(file) {
  return /\.(md|test\.[cm]?[jt]sx?|spec\.[cm]?[jt]sx?)$/.test(file) || /(^|\/)(tests|__tests__)\//.test(file);
}

/**
 * 変更ファイルの一覧から、撮るかどうかと撮るアプリを決める。
 * `apps` は表の並びで返す。共有の置き場・表に無い `apps/` 配下・一覧が読めないときは全アプリ。
 */
export function decideScreens(changedFiles, targets) {
  const all = targets.apps.map((a) => a.app);
  if (!Array.isArray(changedFiles) || changedFiles.length === 0) return { screens: true, apps: all };
  const hit = new Set();
  for (const file of changedFiles) {
    if (isNotScreenFile(file)) continue;
    if (targets.notScreens.some((p) => file.startsWith(p))) continue;
    if (targets.shared.some((p) => file.startsWith(p))) return { screens: true, apps: all };
    const owner = targets.apps.find((a) => a.paths.some((p) => file.startsWith(p)));
    if (owner) hit.add(owner.app);
    // 表に無いアプリ（apps/ の新顔）は、どれを撮ればよいか分からないので全アプリ
    else if (file.startsWith("apps/")) return { screens: true, apps: all };
  }
  return { screens: hit.size > 0, apps: all.filter((a) => hit.has(a)) };
}

/** `$GITHUB_OUTPUT` へ書く行。 */
export function formatScreenOutputs(result) {
  return `screens=${result.screens}\nscreen_apps=${result.apps.join(",")}\n`;
}
