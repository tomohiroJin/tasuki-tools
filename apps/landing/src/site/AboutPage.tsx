import { OFF_HAND_TOOLS, TOOLS } from '../tools.js';
import { tableLayout } from '../table/table-layout.js';
import { REPO_URL, THIRD_PARTY_LICENSES_PATH } from './site-links.js';
import { SitePage, sitePath, siteHref } from './SitePage.js';
import { Glyph, SiteHeroArt, SiteMark, type GlyphName } from './SiteArt.js';

/** こんな場で使われています。札の意匠は、その場で使う道具のもの。 */
const SCENES = [
  { mark: 'ring', text: 'ペアやモブで書くときの交代の計時' },
  { mark: 'flag', text: 'お題を決めて、みんなで取り組む会' },
  { mark: 'spade', text: 'スクラムのリファインメントの見積もり' },
  { mark: 'wheel', text: '朝会などの進行役の順番決め' },
  { mark: 'watch', text: '会の進行' },
] as const;

const TRAITS: readonly { readonly glyph: GlyphName; readonly title: string; readonly body: string }[] = [
  { glyph: 'tag', title: '登録は要りません', body: 'アカウントもログインもありません。名前を入れれば、すぐに使えます。' },
  {
    glyph: 'sync',
    title: 'その場の全員が同時に見られます',
    body: 'タイマーの残り時間・開いた見積もりの札・ルーレットの結果は、サーバーから全員の画面へ同時に出ます。',
  },
];

/**
 * 「Tasuki について」（#738・#767）。本文は設計 §3.1。道具の一覧は `tools.ts` から作る（写しを作らない）。
 * まだ main に無い機能（持ち帰り・キーボードの近道・時間を足すルール）は書かない。
 *
 * 見せ方（#767）: 冒頭は絵（1 つのルームを全員の画面が同じに映す）、道具の一覧は玄関と同じ 4 つの区画に象牙の札を並べ、
 * 札は「使い方」の同じ道具の節へのリンク。絵は飾りで、意味は文が持つ。
 */
export function AboutPage() {
  const { zones } = tableLayout(TOOLS, OFF_HAND_TOOLS);
  return (
    <SitePage id="about">
      <section className="site-hero" aria-labelledby="site-about-what">
        <figure className="site-hero-fig">
          <SiteHeroArt />
          <figcaption>1 つのルームを、その場の全員の画面が同じに映します</figcaption>
        </figure>
        <div className="site-block">
          <h2 id="site-about-what" className="ui-visually-hidden">
            どんな道具か
          </h2>
          <p className="site-lead">
            Tasuki は、チームで集まって進める作業のための、ブラウザで使う道具の集まりです。ルームを作って参加用 URL
            を送れば、その場の全員が同じ画面を見ながら進められます。
          </p>
          <ul className="site-traits">
            {TRAITS.map((trait) => (
              <li key={trait.title} className="site-trait">
                <Glyph name={trait.glyph} />
                <h3>{trait.title}</h3>
                <p>{trait.body}</p>
              </li>
            ))}
            <li className="site-trait">
              <Glyph name="fade" />
              <h3>ルームの中身は消えます</h3>
              <p>
                ルームの中身（名前・票・記録）は、サーバーのデータベースにもファイルにも書かず、ふだんはメモリにだけ置きます。全員が離れてしばらくすると消えます。サーバーのログにも、名前や書いた文字は残しません。
                詳しくは<a href={siteHref(sitePath('privacy'))}>データの扱い</a>に書いています。
              </p>
            </li>
          </ul>
        </div>
      </section>

      <section className="site-block">
        <h2>道具の一覧</h2>
        <div className="site-zones">
          {zones.map(({ zone, cards, props }) => (
            <section key={zone.id} className="site-zone" aria-labelledby={`site-zone-${zone.id}`}>
              <h3 id={`site-zone-${zone.id}`}>{zone.title}</h3>
              <ul className="site-zone-list">
                {cards.map((tool) => (
                  <li key={tool.id}>
                    <a className="site-tool-card" href={siteHref(sitePath('guide'), `t-${tool.id}`)}>
                      <SiteMark kind={tool.mark} />
                      <span className="site-tool-name">{tool.name}</span>
                      <span className="site-tool-sum">{tool.summary}</span>
                    </a>
                  </li>
                ))}
                {props.map((tool) => (
                  <li key={tool.id}>
                    <a className="site-tool-card site-tool-card--loose" href={siteHref(sitePath('guide'), `t-${tool.id}`)}>
                      <SiteMark kind="dice" />
                      <span className="site-tool-name">{tool.name}</span>
                      <span className="site-tool-sum">{tool.summary}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <p className="site-note">ダイスは札の一覧には並びません。ルームの画面から開きます。</p>
      </section>

      <section className="site-block">
        <h2>こんな場で使われています</h2>
        <ul className="site-scenes">
          {SCENES.map((scene) => (
            <li key={scene.text} className="site-scene">
              <SiteMark kind={scene.mark} />
              <span>{scene.text}</span>
            </li>
          ))}
        </ul>
        <p className="site-note">
          書いて並べて残す作業（ふりかえりのボードなど）は、ホワイトボード型の道具に任せています。Tasuki
          は、その場で使って、終われば消える道具です。
        </p>
      </section>

      <div className="site-cols">
        <section className="site-block">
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
          <p>
            Tasuki は MIT ライセンスです。<a href={THIRD_PARTY_LICENSES_PATH}>使っているソフトウェアと書体のライセンス</a>
          </p>
        </section>

        <section className="site-block">
          <h2>キーボードと読み上げ</h2>
          <p>
            キーボードだけで使え、読み上げでもボタンの名前が分かるように作っています。文字の読みやすさ（文字と後ろの色の明るさ）・押せる大きさ（44px
            以上）・320px の画面ではみ出さないことを、自動の検査で確かめています。足りないところがあれば、
            <a href={siteHref(sitePath('contact'))}>お問い合わせ</a>から知らせてください。
          </p>
        </section>
      </div>
    </SitePage>
  );
}
