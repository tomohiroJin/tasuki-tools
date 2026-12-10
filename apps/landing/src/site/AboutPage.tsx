import { OFF_HAND_TOOLS, TOOLS } from '../tools.js';
import { REPO_URL } from './site-links.js';
import { SiteLink } from './SiteLink.js';
import { SitePage } from './SitePage.js';

/**
 * 「Tasuki について」（#738）。本文は設計 §3.1。道具の一覧は `tools.ts` から作る（写しを作らない）。
 * まだ main に無い機能（持ち帰り・キーボードの近道・時間を足すルール・玄関の区画）は書かない。
 */
export function AboutPage() {
  return (
    <SitePage id="about">
      <p>
        Tasuki は、チームで集まって進める作業のための、ブラウザで使う道具の集まりです。ルームを作って参加用 URL
        を送れば、その場の全員が同じ画面を見ながら進められます。
      </p>

      <section className="ui-stack">
        <h2>3 つの性質</h2>
        <h3>登録は要りません</h3>
        <p>アカウントもログインもありません。名前を入れれば、すぐに使えます。</p>
        <h3>その場の全員が同時に見られます</h3>
        <p>タイマーの残り時間・開いた見積もりの札・ルーレットの結果は、サーバーから全員の画面へ同時に出ます。</p>
        <h3>ルームの中身は消えます</h3>
        <p>
          ルームの中身（名前・票・記録）は、サーバーのデータベースにもファイルにも書かず、ふだんはメモリにだけ置きます。全員が離れてしばらくすると消えます。サーバーのログにも、名前や書いた文字は残しません。
          詳しくは<SiteLink page="privacy">データの扱い</SiteLink>に書いています。
        </p>
      </section>

      <section className="ui-stack">
        <h2>道具の一覧</h2>
        <dl className="site-tool-list">
          {[...TOOLS, ...OFF_HAND_TOOLS].map((tool) => (
            <div key={tool.id} className="site-tool-item">
              <dt>{tool.name}</dt>
              <dd>{tool.summary}</dd>
            </div>
          ))}
        </dl>
        <p>ダイスは札の一覧には並びません。ルームの画面から開きます。</p>
      </section>

      <section className="ui-stack">
        <h2>こんな場で使われています</h2>
        <ul>
          <li>ペアやモブで書くときの交代の計時</li>
          <li>お題を決めて、みんなで取り組む会</li>
          <li>スクラムのリファインメントの見積もり</li>
          <li>朝会などの進行役の順番決め</li>
          <li>会の進行</li>
        </ul>
        <p>
          書いて並べて残す作業（ふりかえりのボードなど）は、ホワイトボード型の道具に任せています。Tasuki
          は、その場で使って、終われば消える道具です。
        </p>
      </section>

      <section className="ui-stack">
        <h2>作っている人と作り方</h2>
        <p>Tasuki は個人が作り、動かしています。料金はかかりません。</p>
        <p>
          作ることそのものも、試しの場にしています。いくつもの AI
          エージェントと共に、テストを先に書く・決めたことを記録に残す・テストをわざと失敗させて効いているかを見る、という進め方で作っています。
        </p>
        <p>
          ソースコードと、決めたことの記録は GitHub で公開しています。
          <a href={REPO_URL}>GitHub のリポジトリ</a>
        </p>
      </section>

      <section className="ui-stack">
        <h2>キーボードと読み上げ</h2>
        <p>
          キーボードだけで使え、読み上げでもボタンの名前が分かるように作っています。文字の読みやすさ（文字と後ろの色の明るさ）・押せる大きさ（44px
          以上）・320px の画面ではみ出さないことを、自動の検査で確かめています。足りないところがあれば、
          <SiteLink page="contact">お問い合わせ</SiteLink>から知らせてください。
        </p>
      </section>
    </SitePage>
  );
}
