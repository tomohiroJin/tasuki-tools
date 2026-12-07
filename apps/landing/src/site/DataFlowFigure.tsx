import { ROOM_IDLE_MINUTES } from './room-lifetime.js';

/**
 * 「データの行方」の図 1 枚（#738・設計 §2.5）。HTML と CSS の図（SVG にしない）。
 * 字が本物の字のまま、読み上げ・拡大・320px の折り返しに乗る。40rem 以上は 3 つを横に並べ、未満は縦に積む（`site.css`）。
 * ページの h2 が見出しを持つので、`figcaption` は読み上げ専用にする。
 */
export function DataFlowFigure() {
  return (
    <figure className="site-flow" aria-labelledby="site-flow-title">
      <figcaption id="site-flow-title" className="ui-visually-hidden">
        どこに何が置かれ、いつ消えるか
      </figcaption>
      <ol className="site-flow-nodes">
        <li className="site-flow-node ui-panel">
          <h3>あなたの端末</h3>
          <p>名前・前に作ったルームの名前・設定・記録</p>
          <p className="site-flow-when">あなたが消すまで残る</p>
        </li>
        <li className="site-flow-node ui-panel">
          <h3>Tasuki のサーバー</h3>
          <p>ルームの名前・参加者の名前・道具の中身</p>
          <p className="site-flow-when">ルームの中身はメモリだけ。全員が離れて約 {ROOM_IDLE_MINUTES} 分で消える</p>
        </li>
        <li className="site-flow-node ui-panel">
          <h3>Anthropic の API</h3>
          <p>AI でお題を作るときだけ</p>
          <p>言語・むずかしさ・お題の種類から作る決まった指示。ほかに、サーバーの OS・日付などと、使われ方の情報</p>
        </li>
      </ol>
    </figure>
  );
}
