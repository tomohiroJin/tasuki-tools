import type { ReactNode } from 'react';
import { DataFlowFigure } from './DataFlowFigure.js';
import { DEVICE_STORAGE, STORAGE_SCREENS } from './device-storage.js';
import { Glyph, type GlyphName } from './SiteArt.js';
import { RECLAIM_SWEEP_MINUTES, ROOM_IDLE_MINUTES } from './room-lifetime.js';
import { SitePage } from './SitePage.js';

/**
 * 「データの扱い」（#738）。本文は設計 §3.3。**コードと設定で確かめたことだけを書く。** 法令の義務には触れない（透明性のために書く）。
 * 数えられる事実は、データのファイル（`device-storage.ts`・`room-lifetime.ts`）に置き、テストでコードと突き合わせる。
 * 持ち帰り（#741）が main に入ったら「消えるとき」の隣に書き足す。
 *
 * 見せ方（#767）: **事実の中身は変えず**、見せ方だけを変えた。まとめは記号つきの 6 つ、置き場の寿命は 2 本の帯、節は 2 段、
 * 端末に残るものは表（列は 中身・いつ残すか・置き場・保存の名前）。箇条書きの印は CSS の菱形（`.site-list`。字の印は書体の拡張の層を呼ぶ）。
 * 表は幅が狭いと縦に積むので、`display` を変えても読み上げで表のままになるよう役割（role）を明示している。
 */
const SUMMARY: readonly { readonly glyph: GlyphName; readonly text: ReactNode; readonly id?: string }[] = [
  {
    glyph: 'mem',
    text: 'サーバーは、ルームの中身（名前・票・お題・記録）をふだんはメモリにだけ置き、データベースにもファイルにも書きません。',
  },
  {
    glyph: 'clock',
    text: (
      <>
        ルームは、全員の接続が切れてから約 {ROOM_IDLE_MINUTES}{' '}
        分で消えます。最後の 1 人が退出したとき、同期サーバーを止めたとき・新しくしたときも消えます。
      </>
    ),
  },
  { glyph: 'log', text: 'サーバーのログには、名前・ルームのコード・書いた文字・IP アドレスを残しません。アクセスログも出していません。' },
  { glyph: 'device', text: 'あなたの端末（ブラウザ）には、名前や設定、道具によっては結果の記録が残ります。あなたが消すまで残ります。' },
  {
    glyph: 'out',
    id: 'site-privacy-ai',
    text: '一部の限られた場面では、外部の AI サービス（Anthropic）を使うことがあります。そのとき、選んだ言語などから作った指示と、サーバーの OS・日付や使われ方の情報が送られ、記録がサーバーのディスクに残ることがありますが、名前・ルームのコード・あなたが書いた文字は送りません。',
  },
  { glyph: 'none', text: 'Cookie もアクセスを数える道具も使っていません。画面に出すものは、どれもこのサイトから出しています。' },
];

/** ページ内の節へのリンク。AI の文字は「AI は 1 行だけ」の検査が数えるので、リンクの字には入れない（文字を大きくして長くなったときの目印）。行き先は節の見出し（`tabIndex={-1}` でフォーカスが移る）。 */
const JUMPS = [
  { id: 'site-privacy-server', label: 'サーバーに置くもの' },
  { id: 'site-privacy-device', label: '端末に残るもの' },
  { id: 'site-privacy-ai', label: '外部のサービスへ送るもの' },
] as const;

/** 表の見出しの行（列の見出し 4 つ）。 */
const COLUMNS = ['中身', 'いつ残すか', '置き場', '保存の名前'] as const;

export function PrivacyPage() {
  const screens = STORAGE_SCREENS.filter((screen) => DEVICE_STORAGE.some((entry) => entry.screen === screen));
  return (
    <SitePage id="privacy">
      <p className="site-lead">Tasuki がどこに何を置き、いつ消えるかをまとめました。コードと設定で確かめたことだけを書いています。</p>

      <nav className="site-jump" aria-label="このページの内容">
        <ul className="site-jump-list">
          {JUMPS.map((jump) => (
            <li key={jump.id}>
              <a className="ui-button ui-button--secondary" href={`#${jump.id}`}>
                {jump.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <section className="site-block">
        <h2>まとめ</h2>
        <ul className="site-facts">
          {SUMMARY.map((fact) => (
            <li key={fact.glyph} id={fact.id} tabIndex={fact.id === undefined ? undefined : -1} className="site-fact">
              <Glyph name={fact.glyph} />
              <span>{fact.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="site-block">
        <h2>どこに何が置かれ、いつ消えるか</h2>
        <DataFlowFigure />
      </section>

      <div className="site-cols">
        <section className="site-block">
          <h2 id="site-privacy-server" tabIndex={-1}>
            サーバーに置くもの
          </h2>
          <ul className="site-list">
            <li>ルームのコードと名前、合言葉（付けたとき）</li>
            <li>参加者の名前と、どの道具を開いているか</li>
            <li>ルームの「いまどこ」の一行メモ</li>
            <li>道具の中身（お題・見積もりの題・ステップの名前・作業の名前・ダイスの出目の記録と、振ったパターンの名前、進行タイマーの「あとで話す」に置いた字、メモのキーワードと内容と書いた人の名前など）</li>
            <li>「持ち帰りに入れる」で入れた、道具の結果（玄関の「持ち帰り」に並ぶもの）</li>
          </ul>
          <p>これらは同じルームの人の画面に出します。サーバーの記録（ログ）には残しません。</p>
        </section>

        <section className="site-block">
          <h2>消えるとき</h2>
          <ul className="site-list">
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

        <section className="site-block">
          <h2>IP アドレス</h2>
          <p>
            IP
            アドレスそのものは残しません。同じ所から何度も失敗する入り方を止めるために、元に戻せない形にした値を、接続している間と数えている間だけメモリに持ちます。その形にするための値はサーバーを動かすたびに作り直し、止めると消えます。
          </p>
        </section>

        <section className="site-block">
          <h2>ログ</h2>
          <p>
            サーバーのログには、動き始め・止まり・失敗の種類など、決まった言葉だけを書きます。ルームを見分ける値は、サーバーを動かすたびに作り直す、ルームのコードから戻せない値です。
          </p>
        </section>
      </div>

      <section className="site-block">
        <h2 id="site-privacy-device" tabIndex={-1}>
          端末に残るもの
        </h2>
        <p>下に並べたのは、この端末の localStorage と IndexedDB に置くもの全部です。保存そのものはサーバーへ送りません。</p>
        <table className="site-table" role="table">
          <caption className="ui-visually-hidden">端末に残るもの（使う画面ごと）</caption>
          <thead role="rowgroup">
            <tr role="row">
              {COLUMNS.map((column) => (
                <th key={column} scope="col" role="columnheader">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          {screens.map((screen) => (
            <tbody key={screen} role="rowgroup">
              <tr role="row" className="site-table-group">
                <th scope="rowgroup" role="rowheader" colSpan={4}>
                  {screen}
                </th>
              </tr>
              {DEVICE_STORAGE.filter((entry) => entry.screen === screen).map((entry) => (
                <tr key={entry.key} role="row">
                  <td role="cell" data-label={COLUMNS[0]}>
                    {entry.what}
                  </td>
                  <td role="cell" data-label={COLUMNS[1]}>
                    {entry.when}
                  </td>
                  <td role="cell" data-label={COLUMNS[2]}>
                    <span className="site-place">{entry.place}</span>
                  </td>
                  <td role="cell" data-label={COLUMNS[3]}>
                    <code>{entry.key}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
        <p>記録は、それぞれの道具の記録の画面から 1 件ずつ・すべて消せます。どれも、ブラウザのサイトの設定からまとめて消せます。</p>
      </section>

      <section className="site-block">
        <h2>使っていないもの</h2>
        <p>
          Cookie は使いません。アクセスを数える道具は入れていません。書体・スクリプトなど画面に出すものは、どれもこのサイトから出しています。
        </p>
      </section>
    </SitePage>
  );
}
