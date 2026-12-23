/**
 * コマンドの書き方の判定（#835・docs/adr/0037 の 2026-12-24 の追記）。`AGENTS.md`「コマンドの書き方」の決まりのうち、
 * フックで見られるものを 3 つに分ける。
 *
 * - **deny（書き直し方を返す）**: 標準入力（heredoc・`<<<`）の本文を、インタプリタにコードとして流す形
 *   （`python3 - <<'EOF'`・`python3 <<'EOF'`・`node <<'EOF'`・`bash <<'EOF'`・`sh <<<'…'` ほか）。
 *   本文のコードはフックから読めず、歯止めの外になる。記録の 25 件はどれも Edit で済んだ
 * - **止めずに知らせる**（`permissionDecision` を付けない。`additionalContext` はモデルに届く）: heredoc でファイルを書く形
 *   （`cat > <パス> <<'EOF'`・`cat >> …`・`tee`）・`for … in …; do`・`python3 -c`・`node -e`
 * - **通す（知らせもしない）**: `$(cat <<'EOF' … EOF)` を引数にする形（`git commit -m`・`gh pr create --body`）・
 *   `while ps -p <PID> > /dev/null; do sleep 10; done`・ファイルに置いたスクリプト（`node <パス>`）・
 *   スクリプトのファイルや `-c`・`-m` を渡したうえで、標準入力にデータを渡す形（`node a.mjs <<'EOF'`）
 *
 * 入口（`scripts/agent-guard-hook.mjs`）は、ほかの判定（本番デプロイ・OS を落とす操作・main へのマージ・履歴を失わせる操作・
 * 未コミットの変更を消す git）が決定（ask・deny）を返したときは、この判定を流さない（既存の決定を今の形のまま返す）。
 *
 * 歯止めであって壁ではない: パイプでインタプリタへ渡す形（`cat x | python3 -`）・`bash -c` の文字列の中・変数を経た呼び出しは読まない。
 * 設計方針: 純粋関数だけを置く。追加依存は禁止。
 */
import path from "node:path";
import { commandHeadIndex, lex, SHELL_TOOLS } from "./agent-guard.mjs";

/** heredoc の演算子と終端の語を置き換える印（字句に分けた後で、どのコマンドが標準入力に本文を受けるかを見るため）。 */
const HEREDOC_MARK = "__tasuki_heredoc__";
/** ヒアストリング（`<<<`）の演算子を置き換える印。次の語が本文。 */
const HERESTRING_MARK = "__tasuki_herestring__";

/** 入れ子（`$(…)`）をこれより深く読まない。 */
const MAX_DEPTH = 8;

/** 語の区切り（空白・制御演算子・リダイレクト）。 */
const BREAK = /[\s;&|()<>]/;

/**
 * heredoc の終端の語を、bash の文法（引用符・`\` を外した文字の並び）で読む。展開（`$`・バッククォート）を含む語や空の語は読めない（null）。
 * @param {string} src
 * @param {number} j 語の始まり
 * @returns {{ tag: string, end: number } | null}
 */
function readHeredocWord(src, j) {
  let tag = "";
  let k = j;
  while (k < src.length) {
    const c = src[k];
    if (c === "'") {
      const e = src.indexOf("'", k + 1);
      if (e === -1) return null;
      tag += src.slice(k + 1, e);
      k = e + 1;
    } else if (c === '"') {
      let e = k + 1;
      while (e < src.length && src[e] !== '"') {
        if (src[e] === "$" || src[e] === "`") return null;
        if (src[e] === "\\" && '$`"\\'.includes(src[e + 1] ?? "")) e += 1;
        tag += src[e];
        e += 1;
      }
      if (e >= src.length) return null;
      k = e + 1;
    } else if (c === "\\") {
      if (k + 1 >= src.length || src[k + 1] === "\n") return null;
      tag += src[k + 1];
      k += 2;
    } else if (c === "$" || c === "`") return null;
    else if (BREAK.test(c)) break;
    else {
      tag += c;
      k += 1;
    }
  }
  return tag === "" ? null : { tag, end: k };
}

/**
 * heredoc の本文を取り除き、演算子（`<<`・`<<-`・`<<<`。前の fd の番号も）を印の語に置き換える。
 * bash の引用の状態（単一・二重・`$'…'`・置換 `$(…)`・バッククォート・算術 `$((…))`）と注釈をたどり、**コードの位置の `<<` だけ**を読む
 * （`echo '<<X'`・`# <<X` は演算子でない）。終端の語が読めない・終端の行が無い heredoc は読めないとして null（fail closed）。
 * @param {string} src
 * @returns {string | null}
 */
function markStdinBodies(src) {
  let out = "";
  /** @type {{ k: string, d?: number }[]} */
  const stack = [{ k: "top" }];
  const pending = [];
  const wordStart = () => out === "" || BREAK.test(out.at(-1));
  const dropFd = () => {
    out = out.replace(/(^|[\s;&|()])\d+$/, "$1");
  };
  let i = 0;
  while (i < src.length) {
    const ctx = stack.at(-1);
    const c = src[i];
    const code = ctx.k === "top" || ctx.k === "sub" || ctx.k === "bt";
    if (c === "\n" && code && pending.length > 0) {
      // 演算子の行の終わり。本文を順に読み飛ばす
      out += "\n";
      let pos = i + 1;
      for (const p of pending) {
        let end = -1;
        for (let s = pos; s <= src.length; ) {
          const nl = src.indexOf("\n", s);
          const stop = nl === -1 ? src.length : nl;
          const line = src.slice(s, stop);
          if ((p.strip ? line.replace(/^\t+/, "") : line) === p.tag) {
            end = stop;
            break;
          }
          if (nl === -1) break;
          s = nl + 1;
        }
        if (end === -1) return null;
        pos = end + 1;
      }
      pending.length = 0;
      i = pos;
      continue;
    }
    if (ctx.k === "sq") {
      if (c === "'") stack.pop();
      out += c;
      i += 1;
      continue;
    }
    if (ctx.k === "ansi") {
      if (c === "\\") {
        out += src.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === "'") stack.pop();
      out += c;
      i += 1;
      continue;
    }
    if (ctx.k === "arith") {
      if (c === "(") ctx.d += 1;
      else if (c === ")" && ctx.d > 0) ctx.d -= 1;
      else if (c === ")" && src[i + 1] === ")") {
        stack.pop();
        out += "))";
        i += 2;
        continue;
      }
      out += c;
      i += 1;
      continue;
    }
    if (c === "\\") {
      out += src.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (c === "$" && src[i + 1] === "(") {
      const arith = src[i + 2] === "(";
      stack.push(arith ? { k: "arith", d: 0 } : { k: "sub", d: 0 });
      out += arith ? "$((" : "$(";
      i += arith ? 3 : 2;
      continue;
    }
    if (c === "`") {
      if (ctx.k === "bt") stack.pop();
      else stack.push({ k: "bt" });
      out += c;
      i += 1;
      continue;
    }
    if (ctx.k === "dq") {
      if (c === '"') stack.pop();
      out += c;
      i += 1;
      continue;
    }
    // ここから先はコードの位置（外・置換・バッククォートの中）
    if (c === "#" && wordStart()) {
      const nl = src.indexOf("\n", i);
      i = nl === -1 ? src.length : nl; // 注釈は読まない（改行は残す）
      continue;
    }
    if (c === "'" || c === '"') {
      stack.push({ k: c === "'" ? "sq" : "dq" });
      out += c;
      i += 1;
      continue;
    }
    if (c === "$" && src[i + 1] === "'") {
      stack.push({ k: "ansi" });
      out += "$'";
      i += 2;
      continue;
    }
    if (c === "(" && src[i + 1] === "(" && wordStart()) {
      stack.push({ k: "arith", d: 0 });
      out += "((";
      i += 2;
      continue;
    }
    if (ctx.k === "sub" && c === "(") ctx.d += 1;
    if (ctx.k === "sub" && c === ")") {
      if (ctx.d > 0) ctx.d -= 1;
      else stack.pop();
    }
    if (src.startsWith("<<<", i)) {
      dropFd();
      out += ` ${HERESTRING_MARK} `;
      i += 3;
      continue;
    }
    if (src.startsWith("<<", i)) {
      dropFd();
      let j = i + 2;
      const strip = src[j] === "-";
      if (strip) j += 1;
      while (src[j] === " " || src[j] === "\t") j += 1;
      const word = readHeredocWord(src, j);
      if (word === null) return null;
      pending.push({ tag: word.tag, strip });
      out += ` ${HEREDOC_MARK} `;
      i = word.end;
      continue;
    }
    out += c;
    i += 1;
  }
  // 本文の始まる改行が無いまま終わった heredoc は読めない
  return pending.length > 0 ? null : out;
}

/** 標準入力を指す引数（`-` と、その別名）。 */
const STDIN_PATHS = new Set(["-", "/dev/stdin", "/dev/fd/0", "/proc/self/fd/0"]);

const SHELL_NAMES = /^(?:bash|sh|zsh|dash|ksh|ash|mksh|fish)$/;

/**
 * インタプリタごとの選択肢の読み方。
 * - `inline`: コードを引数で渡す選択肢（`-c`・`-e`）。あれば標準入力はデータ
 * - `notify`: `inline` を知らせる対象にするか（`python3 -c`・`node -e`。シェルの `-c` は知らせない）
 * - `module`: モジュールを走らせる選択肢（`python3 -m`）。標準入力はデータ
 * - `stdin`: 標準入力からコードを読む選択肢（`bash -s`）
 * - `value`: 次の語を値に取る選択肢
 * - `known`: 値を取らないと分かっている選択肢。ここに無い選択肢（と `--名前=値` でない形）が前にあり、標準入力に本文があれば、
 *   値の数え違いで本当の引数を読み違えうるので stdin-script として止める（fail closed。セキュリティレビュー 6）
 */
const INTERPRETERS = [
  {
    re: /^python(?:\d+(?:\.\d+)?)?$/, notify: true, inline: (w) => /^-[A-Za-z]*c$/.test(w), module: (w) => /^-[A-Za-z]*m/.test(w) && !w.startsWith("--"),
    value: ["-W", "-X"], known: (w) => /^-[bBdEhiIOPqRsSuvVx]+$/.test(w) || /^-[WX]./.test(w),
  },
  {
    re: /^(?:node|nodejs|bun)$/, notify: true,
    inline: (w) => ["-e", "--eval", "-p", "--print"].includes(w) || /^--(?:eval|print)=/.test(w),
    value: ["-r", "--require", "--import", "-C", "--conditions", "--loader", "--input-type"],
    known: (w) => ["--no-warnings", "--enable-source-maps", "--trace-warnings", "--trace-uncaught", "--expose-gc", "--experimental-vm-modules"].includes(w),
  },
  {
    re: SHELL_NAMES, inline: (w) => /^-[A-Za-z]*c[A-Za-z]*$/.test(w), stdin: (w) => /^-[A-Za-z]*s[A-Za-z]*$/.test(w), value: ["-o", "+o", "-O", "+O", "--rcfile", "--init-file"],
    known: (w) => /^[-+][abefhiklmnprtuvxBCEHPT]+$/.test(w) || ["--login", "--norc", "--noprofile", "--posix"].includes(w),
  },
  { re: /^(?:perl|ruby)$/, inline: (w) => /^-[A-Za-z]*[eE]$/.test(w) },
  { re: /^php$/, inline: (w) => w === "-r" },
];

/**
 * 1 つの単純なコマンド（語の並び）の書き方。
 * @param {string[]} words
 * @param {boolean} nested `$(…)` の中か（中の `cat <<'EOF'` は引数を作るデータなので知らせない）
 * @returns {string[]} 当たった種類
 */
function classifyWords(words, nested) {
  const h = commandHeadIndex(words);
  if (h >= words.length) return [];
  const name = path.posix.basename(words[h]);
  if (name === "for") return ["for-loop"];
  const fedStdin = words.includes(HEREDOC_MARK) || words.includes(HERESTRING_MARK);
  if ((name === "cat" || name === "tee") && fedStdin) return nested ? [] : ["heredoc-file"];
  const spec = INTERPRETERS.find((s) => s.re.test(name));
  if (spec === undefined) return [];
  // 印と、ヒアストリングの本文の語を除いた引数
  const args = [];
  for (let k = h + 1; k < words.length; k += 1) {
    if (words[k] === HEREDOC_MARK) continue;
    if (words[k] === HERESTRING_MARK) {
      k += 1;
      continue;
    }
    args.push(words[k]);
  }
  let k = 0;
  let inline = false;
  let module = false;
  let stdinFlag = false;
  let unknown = false;
  while (k < args.length) {
    const w = args[k];
    if (w === "--") {
      k += 1;
      break;
    }
    if (w === "-" || !/^[-+]/.test(w)) break;
    if (spec.inline(w)) {
      inline = true;
      break;
    }
    if (spec.module?.(w)) {
      module = true;
      break;
    }
    if (spec.stdin?.(w)) stdinFlag = true;
    else if (!(spec.value ?? []).includes(w) && !/^--[^=]+=/.test(w) && !spec.known?.(w)) unknown = true;
    k += (spec.value ?? []).includes(w) ? 2 : 1;
  }
  if (inline) return spec.notify ? ["inline-code"] : [];
  if (!fedStdin) return [];
  if (unknown) return ["stdin-script"];
  if (module) return [];
  const positional = args[k];
  return stdinFlag || positional === undefined || STDIN_PATHS.has(positional) ? ["stdin-script"] : [];
}

function classifyMarked(src, depth, nested) {
  if (depth > MAX_DEPTH) return [];
  const { commands, nested: inner } = lex(src);
  const found = [];
  for (const words of commands) found.push(...classifyWords(words, nested));
  for (const s of inner) found.push(...classifyMarked(s, depth + 1, true));
  return found;
}

/**
 * コマンドの文字列の書き方を分ける。
 * @param {string} command
 * 読めない heredoc（終端の語に展開がある・終端の行が無い）は `unreadable-heredoc` だけを返す（本文がコードとして流れるかを確かめられない）。
 * @returns {{ kind: "stdin-script" | "unreadable-heredoc" | "heredoc-file" | "for-loop" | "inline-code" }[]} 当たった種類（出現順・重複なし）
 */
export function classifyCommandStyle(command) {
  const marked = markStdinBodies(command);
  if (marked === null) return [{ kind: "unreadable-heredoc" }];
  return [...new Set(classifyMarked(marked, 0, false))].map((kind) => ({ kind }));
}

const RULE = "AGENTS.md「コマンドの書き方」の決まりから外れる書き方です（docs/adr/0037 の 2026-12-24 の追記）。";

/** 書き直し方（deny の理由と知らせの両方で使う）。 */
const REWRITE = "ファイルは Write・Edit で書き、スクリプトが要るなら Write で作業ツリーの外に置いてから、別の呼び出しで `node <パス>`・`python3 -I <パス>` を流してください。";

const DENY_REASON =
  "標準入力（heredoc・<<<）の本文をインタプリタにコードとして流す形（python3 - <<'EOF'・node <<'EOF'・bash <<'EOF' ほか）は止めます。" +
  "本文のコードはフックから読めず、歯止めの外になります（AGENTS.md「コマンドの書き方」・docs/adr/0037 の 2026-12-24 の追記）。" +
  `書き直し方: ソースやテストの書き換えは Edit で直接直してください。${REWRITE}`;

const UNREADABLE_REASON =
  "heredoc（<<）を読み切れませんでした（終端の語に $・バッククォートがある・終端の行が無い ほか）。本文がコードとして流れるかを確かめられないので止めます（docs/adr/0037 の 2026-12-24 の追記）。" +
  `書き直し方: 終端の語は '…' で囲んだ英字にし、本文の後ろに終端だけの行を置く。ファイルやスクリプトなら、${REWRITE}`;

const INFO_LINES = {
  "heredoc-file": "heredoc の本文を cat・tee に渡しています。ファイルは Write・Edit で書いてください（テストのファイルへの追記も Edit で足せます）。",
  "for-loop": "for のループでコマンドをつないでいます。Bash は 1 呼び出しに 1 操作です。対象を並べて 1 回のコマンドに書くか、1 つずつ別の呼び出しで流してください。",
  "inline-code": "python3 -c・node -e でコードを渡しています（中身はフックから読めません）。スクリプトは Write でファイルに置き、別の呼び出しで `node <パス>`・`python3 -I <パス>` を流してください。",
};

/**
 * Claude Code の PreToolUse フックの入力から、書き方の判定の出力を返す。当たらなければ null。
 * deny が 1 つでもあれば deny（知らせの行を理由に足す）。知らせだけなら `permissionDecision` の無い出力で、
 * `additionalContext`（モデルに届く）と `systemMessage`（人の画面）に同じ文を書く（`pnpm-filter-guard.mjs` と同じ形）。
 * @param {string} raw 標準入力の中身
 * @returns {object | null}
 */
export function decideCommandStyleOutput(raw) {
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return null; // 読めない入力は本番デプロイの判定が ask に倒している
  }
  if (input === null || typeof input !== "object" || !SHELL_TOOLS.includes(input.tool_name)) return null;
  const command = input.tool_input?.command;
  if (typeof command !== "string") return null;
  const kinds = classifyCommandStyle(command).map((h) => h.kind);
  if (kinds.length === 0) return null;
  const lines = kinds.filter((k) => Object.hasOwn(INFO_LINES, k)).map((k) => INFO_LINES[k]);
  if (kinds.includes("stdin-script") || kinds.includes("unreadable-heredoc")) {
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: [kinds.includes("unreadable-heredoc") ? UNREADABLE_REASON : DENY_REASON, ...lines].join("\n"),
      },
    };
  }
  const infoLines = `${RULE}\n${lines.join("\n")}`;
  const text = `${infoLines}\n（止めずに知らせています。次の呼び出しから書き直してください。）`;
  return { systemMessage: text, infoLines, hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: text } };
}
