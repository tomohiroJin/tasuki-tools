import { ROOM_IDLE_MINUTES } from './room-lifetime.js';

/**
 * 「データの扱い」の置き場の寿命の図 1 枚（#738・設計 §2.5・#767 で作り直し）。HTML と CSS の図（SVG にしない）。
 * 字が本物の字のまま、読み上げ・拡大・320px の折り返しに乗る。置き場ごとに、中身・帯・いつ消えるか、を縦に並べる。
 *
 * 帯は飾り（`aria-hidden`）。長さは量でなく**形の違い**（端末は続く破線・サーバーは短い実線）で、意味は隣の字（いつ消えるか）が持つ。
 * ページの h2 が見出しを持つので、`figcaption` は読み上げ専用にする。
 */
export function DataFlowFigure() {
  return (
    <figure className="site-life-figure" aria-labelledby="site-flow-title">
      <figcaption id="site-flow-title" className="ui-visually-hidden">
        どこに何が置かれ、いつ消えるか
      </figcaption>
      <ul className="site-life">
        <li>
          <h3>あなたの端末</h3>
          <p>名前・前に作ったルームの名前・設定・記録</p>
          <div className="site-life-bar site-life-bar--device" aria-hidden="true">
            <span />
          </div>
          <p className="site-life-when">あなたが消すまで残る</p>
        </li>
        <li>
          <h3>Tasuki のサーバー</h3>
          <p>ルームの名前・参加者の名前・道具の中身</p>
          <div className="site-life-bar site-life-bar--server" aria-hidden="true">
            <span />
          </div>
          <p className="site-life-when">ふだんはルームの中身はメモリだけ。全員が離れて約 {ROOM_IDLE_MINUTES} 分で消える</p>
        </li>
      </ul>
    </figure>
  );
}
