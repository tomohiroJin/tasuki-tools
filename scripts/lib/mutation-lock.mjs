import fs from "node:fs";
import path from "node:path";
import { MUTATIONS_DIR } from "./mutation-paths.mjs";
import { isProcessAlive, parsePid } from "./process-alive.mjs";

/** ロックの置き場（リポジトリからの相対）。拒む理由の文言に出す。 */
const LOCK_LABEL = "scripts/mutations/.lock";

/**
 * 既存のロックを見て、実行を拒む理由を返す（拒まないなら null）。`scripts/mutation-check.mjs` から分けた（#542）。
 *
 * **判定を純粋関数にしてある**（I/O は呼び出し側）。ロックの有無で分岐する経路は
 * 実際に 2 つ走らせないと再現できず、そのままではテストが書けないため。
 * 入口（`mutation-check.mjs`）は変異のパッチで書き換えない決まりなので、変異で守りたい判定はこちらに置く。
 *
 * **生死の判定は `lib/process-alive.mjs` の `isProcessAlive` の 1 本。** `kill(pid, 0)` だけだとゾンビを生きていると読む。
 * クラウドのコンテナは PID 1 が孤児を回収しないので、中断された実行がゾンビで残り、ロックが永久に拒む。
 * 判定の決めは `isProcessAlive` のとおり: ESRCH は死んだ。EPERM（別ユーザーの実行）は存在するので、続けて `/proc/<pid>/stat` の状態を読み、
 * ゾンビ（Z）と死亡（X）だけを死んだとする。状態が読めなければ生きている側に数える（別ユーザーの実行を踏み潰さない）。
 * 例外: `hidepid` つきの `/proc` では、kill が EPERM でも他ユーザーの stat は見えず ENOENT になり、自分の名前空間の `/proc` では
 * 「消えた」と読んで死んだ（X）にする。その環境では別ユーザーの生きた実行も死んだと数えうる。
 *
 * 壊れたロック（PID として読めない中身）は**無いものとして扱う**。中身が壊れるのは
 * 書き込みの途中で殺された場合が主で、そのとき書き手はもう死んでいる。拒む側へ
 * 倒すと、誰も走っていないのに永久に実行できなくなる（消し方を知らない人が詰む）。
 * 代わりに呼び出し側が警告を出す。
 */
export function lockRefusalReason(rawLockText, isAlive = isProcessAlive) {
  if (rawLockText === null || rawLockText === undefined) return null;
  const pid = parsePid(rawLockText); // 読めない pid（0・負・桁あふれ）は壊れたロック
  if (pid === null) return null;
  if (!isAlive(pid)) return null;
  return (
    `[mutation-check] 同じ作業ツリーで別の実行（PID ${pid}）が走っています。\n` +
    "2 つを同時に走らせると、片方の変異をもう片方の復元が消し、**変異が当たったまま**\n" +
    "残ることがあります。終わるのを待ってから再実行してください。\n\n" +
    `そのプロセスがもう居ないと分かっている場合だけ、${LOCK_LABEL} を消してください。`
  );
}

/**
 * 同時実行を拒むためのロック。自分の PID を書く。ここから下はロックのファイルの I/O（取る・外す）で、入口から出した（#723）。
 *
 * **マーカー（`.applied`）とは役目が違う。** あちらは「異常終了した過去の実行」の
 * 後始末で、こちらは「いま並走している別の実行」を止める。片方だけでは、
 * 2 つが同時に走って互いの復元を潰し合う経路（入口 `mutation-check.mjs` のヘッダの docstring）を塞げない。
 */
const LOCK_PATH = path.join(MUTATIONS_DIR, ".lock");

/**
 * ロックを取る。
 * @returns {boolean} 取れたら true。取れなければ理由を出して false（呼び出し側が `exitCode` を立てて戻る）
 */
export function acquireLock() {
  const raw = fs.existsSync(LOCK_PATH) ? fs.readFileSync(LOCK_PATH, "utf8") : null;
  const reason = lockRefusalReason(raw);
  if (reason !== null) {
    console.error(reason);
    return false;
  }
  if (raw !== null) {
    console.error(
      `[mutation-check] 前回の実行が残したロックを引き取ります（中身: ${JSON.stringify(raw.trim())}）。`,
    );
  }
  // 置き場が無いことがある（エントリ判定のテストはこのスクリプトだけを一時ディレクトリへ
  // 複製して起動する）。ロックが取れないせいで main() に入れないのは筋が違うので作る。
  fs.mkdirSync(path.dirname(LOCK_PATH), { recursive: true });
  fs.writeFileSync(LOCK_PATH, String(process.pid), "utf8");
  // **exit で必ず外す。** main() は複数の場所で終わる（戻る・シグナルの `exitAfterFlush`）ので、
  // 呼び出し箇所ごとに解放を書くと必ずどれかが漏れる。
  process.on("exit", releaseLock);
  return true;
}

/** ロックを外す。**自分が書いたものだけ**を消す。 */
function releaseLock() {
  try {
    if (!fs.existsSync(LOCK_PATH)) return;
    if (fs.readFileSync(LOCK_PATH, "utf8").trim() !== String(process.pid)) return;
    fs.rmSync(LOCK_PATH);
  } catch {
    // 解放に失敗しても終了は妨げない。次の実行が「死んだ PID のロック」として引き取る。
  }
}
