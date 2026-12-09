import { OFF_HAND_TOOLS, TOOLS } from '../tools.js';
import { ROOM_IDLE_MINUTES } from './room-lifetime.js';
import { SitePage } from './SitePage.js';
import { SiteMark, StepIllustration } from './SiteArt.js';
import { TOOL_GUIDE } from './tool-guide.js';
import { ToolIllustration } from './ToolIllustration.js';

const STEPS = [
  { title: 'ルームを作る', body: '玄関でルームの名前とあなたの名前を入れ、「ルームを作る」を押します。' },
  {
    title: '参加用 URL を送る',
    body: 'ルームの画面の「仲間を招く」から URL をコピーするか、QR コードを見せます。URL を開いた人は、名前を入れて入ります。',
  },
  { title: '札を選ぶ', body: '使いたい道具の札を押すと、同じルームのまま道具が開きます。ほかの人を同じ道具へ呼ぶこともできます。' },
] as const;

/**
 * 「使い方」（#738・#767）。本文は設計 §3.2。道具ごとの文は `TOOL_GUIDE`（ID で引く）。
 * 「ルームを作る」「仲間を招く」は玄関のボタン・見出しの今の字（`CreateRoom.tsx`・`invite-ui` の `room-header-copy.ts`）に合わせてある。
 *
 * 見せ方（#767）: 手順 3 つに小さな絵、道具ごとに画面の絵図（`ToolIllustration`・飾り）。札の 9 つは同じ大きさで並べ、
 * 札に無いダイスは最後に横長の 1 枚で締める（絵が左・名前と文が右。狭い幅は縦に積む。片側に大きな空きを作らない）。各節は `t-<道具の ID>` で引ける（「Tasuki について」の札のリンク先）。
 */
export function GuidePage() {
  return (
    <SitePage id="guide">
      <section className="site-block">
        <h2>3 つの手順</h2>
        <ol className="site-steps">
          {STEPS.map((step, i) => (
            <li key={step.title} className="site-step">
              <StepIllustration step={i as 0 | 1 | 2} />
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="site-block">
        <h2>道具ごとの使い方</h2>
        <ul className="site-guide">
          {[...TOOLS, ...OFF_HAND_TOOLS].map((tool) => (
            <li
              key={tool.id}
              id={`t-${tool.id}`}
              className={tool.id === 'dice' ? 'site-guide-item site-guide-item--wide' : 'site-guide-item'}
            >
              <div className="site-guide-card">
                <ToolIllustration id={tool.id} />
                <h3 className="site-guide-name">
                  <SiteMark kind={'mark' in tool ? tool.mark : 'dice'} />
                  {tool.name}
                </h3>
                <p>{TOOL_GUIDE[tool.id]}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="site-block">
        <h2>よくある質問</h2>
        <div className="site-faq">
          <div>
            <h3>ルームはいつ消えますか。</h3>
            <p>
              全員の接続が切れてから約 {ROOM_IDLE_MINUTES}{' '}
              分で消えます。最後の 1 人が退出したときは、すぐに消えます。同期サーバーを止めたときや、新しくしたときも消えます。
            </p>
          </div>
          <div>
            <h3>あとから結果を見られますか。</h3>
            <p>
              道具によっては、その場の結果を Markdown でコピーできます。TDD Mob Pro Timer・Agenda Timer・Facilitator Roulette・Check-in
              Cards は、結果をその端末に残し、玄関の「記録を見る」から見られます。Uchiwake は「この端末に残す」を押したときに残します。どれもサーバーには残りません。
            </p>
          </div>
          <div>
            <h3>知らない人が入ってきませんか。</h3>
            <p>
              参加用 URL（ルームのコード）を知っている人なら、入れます。気になるときは、ルームの画面で合言葉を付けてください。合言葉を知らない人は入れません。
            </p>
          </div>
          <div>
            <h3>名前はどこまで見えますか。</h3>
            <p>同じルームにいる人に、あなたの名前と、いまどの道具を開いているかが見えます。</p>
          </div>
          <div>
            <h3>スマートフォンでも使えますか。</h3>
            <p>使えます。320px の画面でもはみ出さないことを、検査で確かめています。</p>
          </div>
          <div>
            <h3>料金はかかりますか。</h3>
            <p>いいえ。料金はかかりません。</p>
          </div>
        </div>
      </section>
    </SitePage>
  );
}
