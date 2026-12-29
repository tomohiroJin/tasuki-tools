/**
 * ログを持ち帰りに入れる帯（#741・#766）。**脇（ログのタブ・シート）の外**に置く。置き場は `<main>` の中、段組み（盤・手元。`.dice-screen`・100dvh）の後ろ（`DiceRoom`）。最初の画面の外（スクロールした先）で、盤・手元の高さを変えない。
 *
 * 脇の幅（279px）は、帯（ボタンの自然な幅 238px ＋ 縁と余白）・一覧の棒・中ほど自身の棒が同時に入らない。帯をログの中に置くと、帯の高さが
 * 「送る形の判定 → 帯の置き場・幅 → 帯の高さ → 判定」の輪を作った（#769 の約束と #766 の約束が両立しなかった。2026-12-14 に利用者が帯を主の列へ出すと決めた。
 * `docs/superpowers/specs/2026-12-09-landing-takeaway-design.md` の補遺）。**帯は脇のスクロールと無関係なので、その輪は作りの上で無い**。
 *
 * - 中身は「Markdown でコピー」と同じ文（`useLogMarkdown`。見出しの時刻の置き場を共有する）。枠は `log`
 * - ログから離れるので、見出し「全員のログを持ち帰りに入れる」で何を入れるかを言う（読み上げの名前も同じ）
 * - ログが空のときは帯が押せない。その理由を帯のすぐ下で言う
 */
import { useId } from "react";
import { TakeawayPutButton, type TakeawayPort } from "@tasuki/web-kit/room";
import { LOG_TAKEAWAY_EMPTY, LOG_TAKEAWAY_HEADING } from "../../copy-result";
import type { ExportRow } from "../../result/export-rows";
import { useLogMarkdown, type ExportStampStore } from "./use-log-markdown";

export function LogTakeaway({
  rows,
  port,
  exportStamp,
}: {
  rows: readonly ExportRow[];
  port: TakeawayPort;
  exportStamp?: ExportStampStore | undefined;
}) {
  const markdown = useLogMarkdown(rows, exportStamp);
  const headingId = useId();
  const empty = rows.length === 0;
  return (
    <section className="dice-takeaway" aria-labelledby={headingId}>
      <h2 id={headingId} className="dice-takeaway-heading">
        {LOG_TAKEAWAY_HEADING}
      </h2>
      <div className="dice-takeaway-band">
        <TakeawayPutButton
          port={port}
          slot="log"
          markdown={markdown}
          disabled={empty}
        />
      </div>
      {/* 理由の置き場は 1 行の高さをいつも持つ（ログが空から埋まっても、帯の高さ・盤の区画が動かない） */}
      <p className="ui-note dice-takeaway-empty">{empty ? LOG_TAKEAWAY_EMPTY : ''}</p>
    </section>
  );
}
