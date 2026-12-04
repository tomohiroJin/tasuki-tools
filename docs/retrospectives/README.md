# docs/retrospectives — 振り返り

epic・大きめの ISSUE を終えたときの教訓の記録です（踏んだ罠・検査の穴・次への申し送り）。
書くことを決めたのは [`docs/adr/0003`](../adr/0003-agile-operations.md) 決定 4、型と書き方の正本は
[`docs/guides/retrospective.md`](../guides/retrospective.md) です。

- **名前**: 型の正本は上のガイド（`YYYY-MM-DD-<topic>.md`）。いま在るファイルはどれも `YYYY-MM-DD-issue-<番号>-<topic>.md` の形です
- **探し方**: 一覧は `git ls-files docs/retrospectives`。ISSUE の番号からは `git ls-files 'docs/retrospectives/*issue-<番号>-*'`、
  罠の言葉からは `git grep -n '<語>' -- docs/retrospectives`。ここに一覧は書きません（増えるたびに腐るため）
- **いつ読むか**: 似た作業（同じ領域の変更・同じ種類の検査の追加）を始める前に、同じ罠を踏まないために
- **書き換えない**: 日付つきの記録として、書かれた時点の記述を保ちます。記録の中の引用を書き換えない決まりは
  [`docs/adr/0002`](../adr/0002-document-system-three-layers.md) の追記（2026-11-03・#506）。
  教訓の反映先は ADR・ガイド・ISSUE で、振り返りの本文を後から現況に合わせません。
  当時のパスが残るので、リンク検査はここのコードパスを見ません（`scripts/check-links.mjs` の `DORMANT_DOCS`。理由は「当時の記述を保つのが正しい」）
