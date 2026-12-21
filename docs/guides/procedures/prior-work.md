# 同じ ISSUE の先行する作業を確かめる

**いつ使うか**: 作業の**始め**と、**PR を立てる前・終わりを報告する前**。同じ ISSUE の開いた PR・マージ済みの PR・リモートの枝を引き、
見つけたら（途中でも）、続ける前に人へ伝えます。

規則の正本は [`AGENTS.md`](../../../AGENTS.md)「作業の始めに」で、ここはその引き方です（#723 で `AGENTS.md` から移しました）。
拠り所は `docs/adr/0030` 決定 5 と `docs/adr/0032` の追記（#504・#622）。

## 引くコマンド

- PR: `gh pr list --state all --limit 1000 --search "#<番号> in:title,body" --json number,title,body -q 'length as $t|"\($t) 件中:",(.[]|select((.title+.body)|test("#<番号>([^0-9]|$)"))|"\(.number) \(.title)")'`（件数が 1000 に近ければ切れている）
- 枝: `git ls-remote --heads origin | grep -E 'refs/heads/.*[/-]<番号>([^0-9]|$)'`（`git fetch --prune` はしない。他の作業ツリーの参照を消す）

## 検査とフックが見るもの

- 検査もある（`pnpm check:fast` の最初と最後の知らせ・Claude Code の `gh pr create` 直前のフック。`docs/adr/0030` 決定 5）。フックは**止めずに知らせる**（2026-12-20・#804。聞くのは固定の一覧だけ）。知らせるのは、開いた PR か同じ番号のリモートの枝（PR の有無・状態は問わない）があるとき、または確かめられなかったとき（未実行・上限で切れた・gh か git の失敗）で、マージ済み・閉じた PR だけなら、開いた PR・枝は無いと添えて行（PR の番号・状態）を見せる（`pnpm check:fast` の最初と最後の知らせにも出る）（`docs/adr/0032` の追記（#622）・`docs/adr/0037` の 2026-12-20 の追記）。知らせを見たら、続ける前に人へ伝える。人が確かめる操作は残る
- フックは Claude Code だけで効く。Codex では効かないので、上のコマンドを自分で流す（[`development-environments.md`](../development-environments.md) の「Codex で作業するとき」）
- 引き方の実装は `scripts/lib/prior-work.mjs` の 1 つだけ（検査とフックの両方が使う）
