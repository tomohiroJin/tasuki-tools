/** CI のブロック形式の workflow を分割する共有処理（#487・#488）。 */
/** `jobs:` の直下（2 字下げ）の名前ごとに行を分ける。 */
export function splitJobs(text) {
  const jobs = [];
  let inJobs = false;
  let current = null;
  text.split("\n").forEach((raw, i) => {
    if (/^jobs:\s*$/.test(raw)) {
      inJobs = true;
      return;
    }
    if (!inJobs) return;
    if (/^\S/.test(raw)) {
      inJobs = false;
      current = null;
      return;
    }
    const m = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(raw);
    if (m) {
      current = { name: m[1], lines: [] };
      jobs.push(current);
      return;
    }
    if (current) current.lines.push({ text: raw, line: i + 1 });
  });
  return jobs;
}

/** ジョブの行を、6 字下げの `- ` ごとのステップに分ける。 */
export function splitSteps(lines) {
  const steps = [];
  let current = null;
  for (const { text, line } of lines) {
    if (/^ {6}- /.test(text)) {
      current = { line, lines: [text] };
      steps.push(current);
    } else if (current && (/^ {7,}\S/.test(text) || text.trim() === "")) {
      current.lines.push(text);
    } else {
      current = null;
    }
  }
  return steps.map((s) => ({ line: s.line, text: s.lines.join("\n") }));
}


/** コメント行（行頭の `#`）を外す。`dropBlank` なら空行も外す。`run:` の中の ` #` はシェルに渡るので触らない。 */
export function stripComments(text, { dropBlank = false } = {}) {
  return text
    .split("\n")
    .filter((l) => !/^\s*#/.test(l) && !(dropBlank && l.trim() === ""))
    .join("\n");
}

/** workflow 直下の `env:` の塊（インデントした行）をそのまま返す。無ければ undefined。 */
export function topLevelEnvBlock(workflow) {
  return /^env:\n((?:[ \t].*\n|\n)*)/m.exec(workflow)?.[1];
}

/** ジョブの本文（コメントを外した）。無ければ undefined。 */
function jobText(workflow, name) {
  const job = splitJobs(workflow).find((j) => j.name === name);
  return job && stripComments(job.lines.map((l) => l.text).join("\n"));
}

/** ジョブ直下（4 字下げ）の `timeout-minutes:` の数。無ければ null。 */
export function jobTimeoutMinutes(workflow, name) {
  const m = /^ {4}timeout-minutes: (\d+)\s*$/m.exec(jobText(workflow, name) ?? "");
  return m ? Number(m[1]) : null;
}

/**
 * 集約ジョブ（シャードの結果を 1 つにまとめ、main の必須チェックの名前を持つジョブ）の形の問題を返す。無ければ空。
 * シャードを needs に持ち、いつも走り（`if: always()`）、結果が success でなければ赤くなること。
 * どれかが欠けると、シャードが落ちても取り消されても集約が緑や「飛ばした」になり、必須チェックが偽の緑で通る。
 * 変異検査の集約（mutation-all）と E2E の集約（e2e）が使う。
 */
export function aggregateJobProblems(workflow, { job, needs }) {
  const text = jobText(workflow, job);
  if (text === undefined) return [`${job} ジョブが見つからない`];
  const escaped = needs.replaceAll("-", "\\-");
  const checks = [
    [new RegExp(`^ {4}needs: ${escaped}\\s*$`, "m"), `needs: ${needs} が無い`],
    [/^ {4}if: always\(\)\s*$/m, "if: always() が無い"],
    [new RegExp(`^\\s*RESULT: \\$\\{\\{ needs\\.${escaped}\\.result \\}\\}\\s*$`, "m"), `RESULT が needs.${needs}.result でない`],
    [/test "\$RESULT" = success/, 'test "$RESULT" = success が無い'],
  ];
  return checks.filter(([re]) => !re.test(text)).map(([, msg]) => msg);
}
