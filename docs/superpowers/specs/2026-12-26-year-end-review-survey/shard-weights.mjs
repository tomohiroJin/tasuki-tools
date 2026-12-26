// #856 段 0: E2E のシャードの重み（PWTEST_SHARD_WEIGHTS）を、CI の実測の秒から計算する（検査ではない。CI にはつながない）
// 使い方: gh run download <run の番号> -p 'e2e-summary-*' -D <置き場>
//         node shard-weights.mjs <置き場> <run のシャードの数>
// 要約のアップロードは CI で失敗しても緑のままなので、シャードが欠けていたら計算せずに落とす。
// 注意: Playwright は skip の印の付いた試験を大きさに数えないが、ここでは数える（測った run に skip は 0 件）。skip が増えたら除くこと。
// 置き場の各ディレクトリの summary.json を全部読む。Playwright と同じく、ファイル名順に並べた連続の範囲で切る。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const shardTotal = Number(process.argv[3]);
if (dir === undefined || !Number.isInteger(shardTotal) || shardTotal < 1) {
  console.error("使い方: node shard-weights.mjs <e2e-summary-* を置いたディレクトリ> <run のシャードの数>");
  process.exit(2);
}
const WORKERS = 2; // CI の Playwright のワーカーの数

const summaries = readdirSync(dir)
  .filter((name) => name.startsWith("e2e-summary-"))
  .map((name) => JSON.parse(readFileSync(join(dir, name, "summary.json"), "utf8")));
const found = summaries.map((s) => s.shard).sort((a, b) => a - b);
const expected = Array.from({ length: shardTotal }, (_, i) => i + 1);
if (found.join() !== expected.join()) {
  console.error(`シャードの要約が揃っていません（要る: ${expected.join()} / ある: ${found.join() || "なし"}）`);
  process.exit(1);
}

const tests = summaries
  .flatMap((s) => s.tests)
  .map((t) => ({ file: t.file, sec: t.durationMs / 1000 }))
  .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
if (tests.length === 0) {
  console.error(`${dir} に e2e-summary-*/summary.json のテストがありません`);
  process.exit(1);
}

/** 空いたワーカーへ順に渡したときの所要 */
function wallOf(list) {
  const free = Array.from({ length: WORKERS }, () => 0);
  for (const t of list) free[free.indexOf(Math.min(...free))] += t.sec;
  return Math.round(Math.max(...free));
}

const total = tests.reduce((sum, t) => sum + t.sec, 0);
console.log(`テスト ${tests.length} 件・延べ ${Math.round(total)} 秒`);
for (const shards of [4, 5, 6]) {
  const counts = [];
  let acc = 0;
  let from = 0;
  tests.forEach((t, i) => {
    acc += t.sec;
    if (counts.length < shards - 1 && acc >= (total * (counts.length + 1)) / shards) {
      counts.push(i + 1 - from);
      from = i + 1;
    }
  });
  counts.push(tests.length - from);
  let at = 0;
  const walls = counts.map((n) => wallOf(tests.slice(at, (at += n))));
  console.log(`${shards} 本: PWTEST_SHARD_WEIGHTS=${counts.join(":")} 所要 ${walls.join("/")} 秒・最長 ${Math.max(...walls)} 秒`);
}
