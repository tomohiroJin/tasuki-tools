/**
 * 変異を戻したことの検証（判定の部分）。`scripts/mutation-check.mjs` から出した（#723）。
 *
 * 「コマンドが成功した」でなく「実際に戻った」を確かめてから、適用中の印（`.applied`）を消す。その規則と再試行・文言をここに置く。
 * 実 I/O（`git checkout --`・`git status`・印のファイル）は呼び出し側が注入する: 通常の 1 件ごとの復元は入口の `restoreCurrentMutation`、
 * 前回の異常終了からの回復は `mutation-marker.mjs` の `recoverFromCrashedRun`。
 * 入口は変異のパッチで書き換えない決まりなので、変異で守りたい判定はこちらに置く。
 */

/** 復元の再試行回数と待機時間。index.lock の競合は一過性という前提で決めた値。 */
export const RESTORE_MAX_ATTEMPTS = 5;
export const RESTORE_RETRY_DELAY_MS = 300;

/**
 * 復元を再試行込みで実行し、最終的に戻ったかどうかを判定する。
 *
 * **「コマンドが成功した」と「実際に戻った」は別の事実である。** `git checkout --` の
 * 失敗（`.git/index.lock` の競合等）は一過性なので、`checkoutFn` が例外を投げても
 * 即座には諦めない。一方 `checkoutFn` が例外を投げずに終わっても、それだけでは
 * 戻ったとは判定しない —— 必ず `isRestoredFn` で実際に HEAD と一致したかを確かめる。
 * 両方の意味で「コマンドの結果」を鵜呑みにしない。
 *
 * **判定を純粋関数にしてある**（実 I/O は呼び出し側が注入する）。git のロック競合は
 * 実際に再現しなくても、「コマンドは成功したのにファイルが戻っていない」状況を
 * 注入した関数で作れば、再試行の回数・打ち切りの判定はテストできる。
 *
 * @param {string[]} files - 復元対象（REPO_ROOT からの相対パス）
 * @param {object} io
 * @param {() => void} io.checkoutFn - 復元コマンドを 1 回試みる。失敗時は投げてよい
 *   （ここで捕まえ、次の試行へ回す。最後の試行の例外も握りつぶし、戻ったかどうかは
 *   常に isRestoredFn で判定する）
 * @param {() => boolean} io.isRestoredFn - files が HEAD と一致していれば true。投げたら「戻っていない」として次の試行へ回す
 * @param {(attempt: number) => void} io.waitFn - 次の試行前の待機（試行番号を渡す）
 * @param {number} [io.maxAttempts]
 * @returns {{ restored: boolean, attempts: number }}
 */
export function restoreWithRetry(
  files,
  { checkoutFn, isRestoredFn, waitFn, maxAttempts = RESTORE_MAX_ATTEMPTS },
) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      checkoutFn();
    } catch {
      // 投げても即座には諦めない。index.lock の競合は一過性であり得るため、
      // 最終判定は下の isRestoredFn に委ねる（コマンドの成否では判定しない）。
    }
    if (restoredOrFalse(isRestoredFn)) return { restored: true, attempts: attempt };
    if (attempt < maxAttempts) waitFn(attempt);
  }
  return { restored: false, attempts: maxAttempts };
}

/**
 * 戻ったかの確かめを 1 回流す。**投げたら「戻っていない」とする**（#831 の /code-review）。
 * 確かめは中身のハッシュ（`git ls-files`・`git hash-object`）を取るので、ファイルが途中で消えた・clean フィルタが失敗した、で投げうる。
 * 例外のまま抜けると、再試行も致命の知らせも飛ばし、シグナルの経路では何も知らせずに変異が当たったまま残る。
 */
function restoredOrFalse(isRestoredFn) {
  try {
    return isRestoredFn() === true;
  } catch {
    return false;
  }
}

/**
 * 復元に失敗したときの、見逃しようのないメッセージを組み立てる（純粋関数）。
 *
 * 長い走行のログに `console.error` の 1 行が流れて見逃された実例があるため、
 * **致命的である旨・試行回数・残っているファイル名**を必ず含める。
 *
 * 確かめ方と戻し方も添える（#831）。stat（大きさ・時刻）が index と一致すると、変異が当たったままでも `git status` は空で、
 * `git checkout --` も書き戻さない。中身のハッシュで確かめ、時刻を進めてから戻す。
 */
export function formatRestoreFailureMessage(files, attempts) {
  return (
    `[mutation-check] 致命的: ${attempts} 回試行しても復元できませんでした。\n` +
    "製品コードに変異が当たったままです（認証バイパスや入力検証の迂回を含みうる）。\n" +
    "手動で以下を確認し、必要なら git checkout -- で戻してください:\n" +
    files.map((f) => `  - ${f}`).join("\n") +
    "\n" +
    "git status が空でも、stat が index と一致して中身が違うまま残ることがあります。中身で確かめ（2 つのハッシュが違えば残っている）、\n" +
    "残っていれば時刻を進めてから戻してください（stat が一致したままだと git checkout -- は書き戻しません）。\n" +
    "パスはリポジトリの直下からの相対なので、リポジトリの直下で流してください:\n" +
    files.map((f) => `  git hash-object ${f}; git rev-parse :${f}\n  touch ${f} && git checkout -- ${f}`).join("\n")
  );
}

/**
 * 復元を再試行込みで実行し、**戻ったと確認できてから初めてマーカーを消す**。
 * `restoreCurrentMutation`（通常サイクルの復元）と `recoverFromCrashedRun`
 * （前回の異常終了からの復旧）の両方が、この 1 つの関数を通してマーカーを消す。
 *
 * **なぜ 2 箇所から呼ぶ 1 つの関数にしたか。** 「検証してから消す」という規則を
 * 最初は `recoverFromCrashedRun` 側の判定（旧 `decideCrashRecovery` 独自実装）
 * にだけ入れ、`restoreCurrentMutation` の主経路（毎回の変異適用→復元）には
 * 入れ忘れていた実績がある（レビューで指摘された）。あちらは
 * `clearMarker()` が `currentlyAppliedFiles.length === 0` の判定より**前**にあり、
 * 通常サイクルでも復元の成否に関わらずマーカーが先に消えていた。同じ規則を
 * 2 箇所に別々に書くと、片方を直したときもう片方が古いまま取り残される
 * （このリポジトリの記録にある「対策は自分が塞ぐ欠陥を持つ」そのもの）。
 * ここで一本化し、二度目の取り残しを構造的に起こせなくする。
 *
 * `files.length === 0` のときだけ、検証を待たずにマーカーを消す。これは
 * 「そもそも戻すものが無い」ケース（`restoreCurrentMutation` 側でいう、
 * `git apply` 自体が失敗して何も適用されていない状態。マーカーは `git apply`
 * の**前**に書くため、apply が失敗すると空の `currentlyAppliedFiles` と
 * マーカーだけが残る。実際に m05 のパッチでこれが起きた）と、
 * `recoverFromCrashedRun` 側でいう「マーカーの中身が壊れて空」のケースを兼ねる。
 * どちらも戻す対象が無いので、検証する意味がない。
 *
 * `files.length > 0` のときは、`restoreWithRetry` が「戻った」と確認できてから
 * `clearMarkerFn` を呼ぶ。戻らなければマーカーは**残したまま**致命的な結果を返す。
 * ここで消してしまうと、復元が失敗したときに「変異が製品コードに残っている」
 * という唯一の記録が消え、次回の起動（`recoverFromCrashedRun`）が
 * 復旧を試みなくなる（非 0 の終了で人には見えても、状態としては失われる）。
 *
 * @param {string[]} files
 * @param {object} io
 * @param {() => void} io.checkoutFn
 * @param {() => boolean} io.isRestoredFn
 * @param {(attempt: number) => void} io.waitFn
 * @param {() => void} io.clearMarkerFn - 戻ったこと（または戻すものが無いこと）が
 *   確認できたときだけ呼ばれる
 * @param {(attempts: number) => void} [io.onRestored] - 戻ったときに 1 度だけ呼ばれる
 *   （呼び出し側ごとに文言が違うログはここで出す）
 * @param {number} [io.maxAttempts]
 * @returns {{ restored: boolean | null, attempts?: number }} restored が null なら
 *   「戻すものが無かった」（files が空）。
 */
export function verifyRestoreAndClearMarker(
  files,
  { checkoutFn, isRestoredFn, waitFn, clearMarkerFn, onRestored = () => {}, maxAttempts = RESTORE_MAX_ATTEMPTS },
) {
  if (files.length === 0) {
    clearMarkerFn();
    return { restored: null };
  }

  const result = restoreWithRetry(files, { checkoutFn, isRestoredFn, waitFn, maxAttempts });

  if (result.restored) {
    // ここまで来て初めて「戻った」と確認できたので、ここでマーカーを消す。
    clearMarkerFn();
    onRestored(result.attempts);
    return { restored: true, attempts: result.attempts };
  }

  // マーカーはあえて消さない（上のコメント参照）。次回の起動がここをもう一度拾う。
  return { restored: false, attempts: result.attempts };
}

/**
 * 前回の実行が変異を適用したまま終了していた場合の復旧を判定する（recoverFromCrashedRun の判定部分）。
 * マーカーを消すタイミングの規則は `verifyRestoreAndClearMarker` に一本化してある。
 *
 * @param {string[]} files - マーカーから読んだ、適用中だったはずのファイル一覧
 * @param {object} io
 * @param {() => void} io.checkoutFn
 * @param {() => boolean} io.isRestoredFn
 * @param {(attempt: number) => void} io.waitFn
 * @param {() => void} io.clearMarkerFn
 * @param {(msg: string) => void} [io.logFn]
 * @param {number} [io.maxAttempts]
 * @returns {{ restored: boolean | null, attempts?: number }}
 */
export function decideCrashRecovery(
  files,
  { checkoutFn, isRestoredFn, waitFn, clearMarkerFn, logFn = () => {}, maxAttempts = RESTORE_MAX_ATTEMPTS },
) {
  if (files.length > 0) {
    logFn(
      "[mutation-check] 前回の実行が変異を適用したまま異常終了していました。復元します:\n" +
        files.map((f) => `  - ${f}`).join("\n"),
    );
  }

  const outcome = verifyRestoreAndClearMarker(files, {
    checkoutFn,
    isRestoredFn,
    waitFn,
    clearMarkerFn,
    onRestored: (attempts) => {
      logFn(
        "[mutation-check] 復元しました。" +
          (attempts > 1 ? `（${attempts} 回目の試行で確認）` : ""),
      );
    },
    maxAttempts,
  });

  if (outcome.restored === false) {
    logFn(formatRestoreFailureMessage(files, outcome.attempts));
  }

  return outcome;
}

/**
 * `restoreCurrentMutation`（通常サイクルの復元）の判定部分。`decideCrashRecovery`
 * と対になる形（実 I/O を呼び出し側が注入する・ログ文言だけ持つ）にして、
 * `restoreCurrentMutation` 本体を「モジュール変数を読んで実 I/O を注入するだけの
 * 配線」に薄く保つ。マーカーを消すタイミングの規則自体は `verifyRestoreAndClearMarker`
 * に一元化してあるので、ここでは持たない（**同じ規則を 2 つ持たない**）。
 *
 * @param {string[]} files - 直前の変異で `git apply` した（はずの）ファイル一覧
 * @param {object} io
 * @param {() => void} io.checkoutFn
 * @param {() => boolean} io.isRestoredFn
 * @param {(attempt: number) => void} io.waitFn
 * @param {() => void} io.clearMarkerFn
 * @param {(msg: string) => void} [io.logFn]
 * @param {number} [io.maxAttempts]
 * @returns {{ restored: boolean | null, attempts?: number }}
 */
export function decideMutationRestore(
  files,
  { checkoutFn, isRestoredFn, waitFn, clearMarkerFn, logFn = () => {}, maxAttempts = RESTORE_MAX_ATTEMPTS },
) {
  const outcome = verifyRestoreAndClearMarker(files, {
    checkoutFn,
    isRestoredFn,
    waitFn,
    clearMarkerFn,
    onRestored: (attempts) => {
      logFn(
        `[mutation-check] 復元しました: ${files.join(", ")}` +
          (attempts > 1 ? `（${attempts} 回目の試行で確認）` : ""),
      );
    },
    maxAttempts,
  });

  if (outcome.restored === false) {
    logFn(formatRestoreFailureMessage(files, outcome.attempts));
  }

  return outcome;
}

/** 再試行の待機（同期）。SharedArrayBuffer + Atomics.wait は追加依存なしで同期待機できる。 */
export function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
