import { OFF_HAND_TOOLS, TOOLS } from '../tools.js';
import { ROOM_IDLE_MINUTES } from './room-lifetime.js';
import { SitePage } from './SitePage.js';
import { TOOL_GUIDE } from './tool-guide.js';

/**
 * 「使い方」（#738）。本文は設計 §3.2。道具ごとの文は `TOOL_GUIDE`（ID で引く）。
 * 「ルームを作る」「仲間を招く」は玄関のボタン・見出しの今の字（`CreateRoom.tsx`・`invite-ui` の `room-header-copy.ts`）に合わせてある。
 */
export function GuidePage() {
  return (
    <SitePage id="guide">
      <section className="ui-stack">
        <h2>3 つの手順</h2>
        <ol className="site-steps">
          <li>
            <h3>ルームを作る</h3>
            <p>トップの画面でルームの名前とあなたの名前を入れ、「ルームを作る」を押します。</p>
          </li>
          <li>
            <h3>参加用 URL を知らせる</h3>
            <p>
              ルームの画面の「仲間を招く」から URL をコピーするか、QR コードを見せます。URL を開いた人は、名前を入れて入ります。
            </p>
          </li>
          <li>
            <h3>札を選ぶ</h3>
            <p>使いたい道具の札を押すと、同じルームのまま道具が開きます。ほかの人を同じ道具へ呼ぶこともできます。</p>
          </li>
        </ol>
      </section>

      <section className="ui-stack">
        <h2>道具ごとの使い方</h2>
        {[...TOOLS, ...OFF_HAND_TOOLS].map((tool) => (
          <div key={tool.id} className="ui-stack ui-stack--tight">
            <h3>{tool.name}</h3>
            <p>{TOOL_GUIDE[tool.id]}</p>
          </div>
        ))}
      </section>

      <section className="ui-stack">
        <h2>よくある質問</h2>
        <h3>ルームはいつ消えますか。</h3>
        <p>
          全員の接続が切れてから約 {ROOM_IDLE_MINUTES}{' '}
          分で消えます。最後の 1 人が退出したときは、すぐに消えます。同期サーバーを止めたときや、新しくしたときも消えます。
        </p>
        <h3>あとから結果を見られますか。</h3>
        <p>
          道具によっては、その場の結果を Markdown でコピーできます。TDD Mob Pro Timer・Agenda Timer・Facilitator Roulette・Check-in
          Cards は、結果をその端末に残し、トップの画面の「記録を見る」から見られます。Uchiwake は「この端末に残す」を押したときに残します。どれもサーバーには残りません。
        </p>
        <h3>知らない人が入ってきませんか。</h3>
        <p>
          参加用 URL（ルームのコード）を知っている人なら、入れます。気になるときは、ルームの画面で合言葉を付けてください。合言葉を知らない人は入れません。
        </p>
        <h3>名前はどこまで見えますか。</h3>
        <p>同じルームにいる人に、あなたの名前と、いまどの道具を開いているかが見えます。</p>
        <h3>スマートフォンでも使えますか。</h3>
        <p>使えます。320px の画面でもはみ出さないことを、テストで見ています。</p>
        <h3>ただで使えますか。</h3>
        <p>はい。ただで使えます。</p>
      </section>
    </SitePage>
  );
}
