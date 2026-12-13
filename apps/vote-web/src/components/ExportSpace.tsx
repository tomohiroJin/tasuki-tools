/**
 * 開票の後に脇の末尾へ出る持ち出し（`ResultPanel` の「入れないまま…」の一言と `ResultExport`）と同じ高さの、見えない場所（#766 の 9 回目）。
 *
 * 脇が板の下へ回る幅（64rem 未満・文字を大きくして脇が回る幅）では、段階の間の高さの差を 48px 以内に保つ（`e2e/specs/vote-layout.spec.ts`）。
 * 開票の後の脇は、持ち帰りの帯（添え書きつきで幅 390 で約 187px・幅 320 で約 214px）の分だけ、投票中・作る段階の脇より高くなる。
 * 人工の固定の高さ（px）でなく、**同じ部品を見えない形で描いて**同じ高さを取る（文字 200% で帯が折れても、実物と同じだけ折れる）。
 * 脇の末尾の中身（投票中は「入れる」と席の一覧）と同じ格子の同じ場所に重ね、高いほうの高さになる（`.vote-side-tail`）。
 *
 * 見えず（`visibility: hidden`）・触れず（`inert`）・読み上げず（`aria-hidden`）。狭い幅だけ描く（CSS）。
 */
import { TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import { MD_COPY_BUTTON, notVotedText } from '../copy';
import { TAKEAWAY_SLOT } from './ResultExport';

/** 何も送らない口。見えない複製の持ち帰りの帯に渡す（帯は口が無いと描けない）。 */
const PLACEHOLDER_PORT: TakeawayPort = { put: () => undefined, statusOf: () => 'idle' };

/**
 * `bandOnly`: 持ち帰りの帯と知らせの行だけを描く（作る段階）。作る段階は、板が投票中より高い分（候補の欄が投票中の行より高い）を脇の差で詰めてあり、
 * 開票の後の持ち出しの全部（一言・コピーのボタン・帯）を載せると、320〜640 で投票中より 60〜130px 高くなる。帯と知らせの行の分だけ載せると 48px 以内に収まる。
 * 既定は、開票の後の脇の末尾（一言と持ち出し）の全部（投票中の脇）。
 */
export function ExportSpace({ bandOnly = false }: { bandOnly?: boolean }) {
  if (bandOnly) {
    return (
      <div className="vote-export-space" aria-hidden="true" inert>
        <div className="ui-stack ui-stack--tight vote-export">
          <div className="vote-export-actions">
            <TakeawayPutButton port={PLACEHOLDER_PORT} slot={TAKEAWAY_SLOT} markdown="-" />
          </div>
          <p className="vote-export-status" />
        </div>
      </div>
    );
  }
  return (
    <div className="vote-export-space" aria-hidden="true" inert>
      <p className="vote-hint">{notVotedText(1)}</p>
      <div className="ui-stack ui-stack--tight vote-export">
        <div className="vote-export-actions">
          <button type="button" className="ui-button ui-button--secondary" tabIndex={-1}>
            {MD_COPY_BUTTON}
          </button>
          <TakeawayPutButton port={PLACEHOLDER_PORT} slot={TAKEAWAY_SLOT} markdown="-" />
        </div>
        <p className="vote-export-status" />
      </div>
    </div>
  );
}
