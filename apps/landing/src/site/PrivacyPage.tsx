import { DataFlowFigure } from './DataFlowFigure.js';
import { DEVICE_STORAGE, STORAGE_SCREENS } from './device-storage.js';
import { RECLAIM_SWEEP_MINUTES, ROOM_IDLE_MINUTES } from './room-lifetime.js';
import { SitePage } from './SitePage.js';

/**
 * 「データの扱い」（#738）。本文は設計 §3.3。**コードと設定で確かめたことだけを書く。** 法令の義務には触れない（透明性のために書く）。
 * 数えられる事実は、データのファイル（`device-storage.ts`・`room-lifetime.ts`）に置き、テストでコードと突き合わせる。
 * 持ち帰り（#741）が main に入ったら「消えるとき」の隣に書き足す。
 */
export function PrivacyPage() {
  return (
    <SitePage id="privacy">
      <p>Tasuki がどこに何を置き、いつ消えるかをまとめました。コードと設定で確かめたことだけを書いています。</p>

      <section className="ui-stack">
        <h2>まとめ</h2>
        <ul>
          <li>
            サーバーは、ルームの中身（名前・票・お題・記録）をメモリにだけ置き、データベースにもファイルにも書きません。ただし、AI
            で作ったお題だけは別です。作るのに使う道具が、サーバーのディスクに記録を残すことがあります（下の「AI でお題を作るとき」）。
          </li>
          <li>
            ルームは、全員の接続が切れてから約 {ROOM_IDLE_MINUTES}{' '}
            分で消えます。最後の 1 人が退出したとき、同期サーバーを止めたとき・新しくしたときも消えます。
          </li>
          <li>サーバーのログには、名前・ルームのコード・書いた文字・IP アドレスを残しません。アクセスログも出していません。</li>
          <li>あなたの端末（ブラウザ）には、名前や設定、道具によっては結果の記録が残ります。あなたが消すまで残ります。</li>
          <li>
            AI でお題を作るときだけ、サーバーの中で Anthropic の道具（Claude の CLI）を動かします。その道具が、決まった指示を Anthropic の API へ送って、お題をもらいます。指示に、あなたが書いた文字・名前・ルームのコードは入りません。その道具は、動かした記録をサーバーのディスクに残すことがあります（下の「AI
            でお題を作るとき」）。
          </li>
          <li>Cookie もアクセスを数える道具も使っていません。画面に出すものは、どれもこのサイトから出しています。</li>
        </ul>
      </section>

      <section className="ui-stack">
        <h2>どこに何が置かれ、いつ消えるか</h2>
        <DataFlowFigure />
      </section>

      <section className="ui-stack">
        <h2>サーバーに置くもの</h2>
        <ul>
          <li>ルームのコードと名前、合言葉（付けたとき）</li>
          <li>参加者の名前と、どの道具を開いているか</li>
          <li>道具の中身（お題・見積もりの題・ステップの名前・作業の名前・ダイスの出目の記録など）</li>
          <li>「持ち帰りに入れる」で入れた、道具の結果（最初の画面の「持ち帰り」に並ぶもの）</li>
        </ul>
        <p>これらは同じルームの人の画面に出します。ログには残しません。</p>
      </section>

      <section className="ui-stack">
        <h2>消えるとき</h2>
        <ul>
          <li>
            全員の接続が切れてから {ROOM_IDLE_MINUTES} 分。{RECLAIM_SWEEP_MINUTES} 分おきに見ているので、長くて約{' '}
            {ROOM_IDLE_MINUTES + RECLAIM_SWEEP_MINUTES} 分です。
          </li>
          <li>最後の 1 人が退出したとき。</li>
          <li>同期サーバーを止めたとき・新しくしたとき。</li>
        </ul>
        <p>
          コピーは持ちません。消えたルームは戻せません。残したいものは、消える前に Markdown
          でコピーするか、端末に残してください。
        </p>
      </section>

      <section className="ui-stack">
        <h2>IP アドレス</h2>
        <p>
          IP
          アドレスそのものは残しません。同じ所から何度も失敗する入り方を止めるために、元に戻せない形にした値を、接続している間と数えている間だけメモリに持ちます。その形にするための値はサーバーを動かすたびに作り直し、止めると消えます。
        </p>
      </section>

      <section className="ui-stack">
        <h2>ログ</h2>
        <p>
          サーバーのログには、動き始め・止まり・失敗の種類など、決まった言葉だけを書きます。ルームを見分ける値は、サーバーを動かすたびに作り直す、ルームのコードから戻せない値です。
        </p>
      </section>

      <section className="ui-stack">
        <h2>端末に残るもの</h2>
        <p>下に並べたのは、この端末の localStorage と IndexedDB に置くもの全部です。どれもサーバーへは送りません。</p>
        {STORAGE_SCREENS.map((screen) => (
          <div key={screen} className="ui-stack ui-stack--tight">
            <h3>{screen}</h3>
            <ul className="site-storage">
              {DEVICE_STORAGE.filter((entry) => entry.screen === screen).map((entry) => (
                <li key={entry.key}>
                  <dl className="site-storage-entry">
                    <dt>保存の名前</dt>
                    <dd>
                      <code>{entry.key}</code>
                    </dd>
                    <dt>置き場</dt>
                    <dd>{entry.place}</dd>
                    <dt>中身</dt>
                    <dd>{entry.what}</dd>
                    <dt>いつ残すか</dt>
                    <dd>{entry.when}</dd>
                  </dl>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p>記録は、それぞれの道具の記録の画面から 1 件ずつ・すべて消せます。どれも、ブラウザのサイトの設定からまとめて消せます。</p>
      </section>

      <section className="ui-stack">
        <h2>AI でお題を作るとき</h2>
        <p>
          Topic Board の「AI で作る」は、合言葉でルームの AI を使えるようにしたときだけ使えます。押すと、サーバーの中で Anthropic
          の道具（Claude の CLI）を動かします。その道具が、決まった指示を Anthropic の API へ送って、お題をもらいます。
        </p>
        <ul>
          <li>
            道具に送る指示は、選んだ言語・むずかしさ・お題の種類から作る、決まったものです。あなたが書いた文字・名前・ルームのコードは入りません。
          </li>
          <li>
            その道具は、動かした記録（指示と作ったお題）を、サーバーのディスクに残すことがあります。あなたが書いた文字・名前・ルームのコードは、そこにも入りません。
          </li>
          <li>その道具は、サーバーの OS・日付などと、使われ方の情報も、Anthropic へ送ります。</li>
        </ul>
        <p>送った先でどう使われるかは、Anthropic の定めによります。</p>
      </section>

      <section className="ui-stack">
        <h2>使っていないもの</h2>
        <p>
          Cookie は使いません。アクセスを数える道具は入れていません。書体・スクリプトなど画面に出すものは、どれもこのサイトから出しています。
        </p>
      </section>
    </SitePage>
  );
}
