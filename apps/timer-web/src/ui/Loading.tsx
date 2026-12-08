/**
 * ルームの画面が決まるまでの受け皿（#95 S5c 追補 → #292 で行き止まりを足した）。
 *
 * **旧入口を撤去した副作用を埋める。** `AppMode` から `setup` / `join` が消えたので、
 * 復帰の `room.join` に対する snapshot が届くまで `mode` は `null` のままになり、
 * `App.tsx` は何も描かなかった（`StatusStrip` も `mode === null` では出ない）。
 * 撤去前はここに `Setup` が居た —— 選択画面から timer を開いた人には、
 * その間ずっと白い画面しか見えない（dev で実測して約 300ms、実ブラウザの
 * 初回読み込みではさらに延びる）。
 *
 * ## #292 で足したもの
 *
 * 受け皿を置いただけでは、**繋がっているのにサーバーが答えない場合**が覆えていなかった。
 * WS が切れればバナーが出るが、無応答は「読み込んでいます…」のまま永久に続く。
 * そこで 2 つを足した。
 *
 * - **接続状態を常に出す。** `StatusStrip` は `mode !== null` のときしか描かれないので、
 *   ここが出ている間は接続状態を読む場所がどこにも無かった（#292 EARS 2）。
 *   文言は `StatusStrip` と揃える（`Loading.test.tsx` が両方を描いて突き合わせる）
 * - **行き止まりを出す。** 期限（`sync/use-timer-sync.ts` が測る）が切れたら、
 *   読み込めていないことと**次にできること**を示す（#292 EARS 1 / EARS 3）。
 *   ⚠ **「読み込んでいます…」を残したまま足さない** —— 待ち続けていると誤解させる
 *
 * 待っている間の意匠は既にある「お題を準備中です…」の待ち表示（`Lobby.tsx`）に合わせてある。
 * 凝ったものは要らない —— **いま何も出ていないのではなく待っている**と分かればよい。
 *
 * ⚠ **文言は自己ホスト書体の base 層に収まる字だけで書く**（`packages/ui/README.md`）。
 * 「応答」「受」「届」はどれも base 層外で（「玄関」の字は 2026-12-08 に層へ足した）、1 字足すと ext 層（約 210 KB）を
 * 追加取得する（2026-09-22 に `fonts.css` の unicode-range を実測して確かめた）。
 */
import React from "react";
import { CloudOff, RotateCcw, ArrowLeft } from "lucide-react";
import { Card } from "./primitives.js";
import type { StatusStripState } from "./components/StatusStrip.js";

/**
 * 接続状態の日本語。**`StatusStrip` の `CONNECTION_CONFIG` と同じ言葉を使う。**
 *
 * 同じ状態を別の言葉で呼ぶと、ルームの画面が決まった瞬間（この受け皿から
 * `StatusStrip` へ切り替わる瞬間）に、**利用者には状態が変わったように見える**。
 * 写しを禁じるのではなく、**両方を実際に描いて突き合わせる検査**で縛ってある
 * （`test/ui/Loading.test.tsx`）。英語の添え字を持たないのは、ここは帯ではなく
 * 待ち表示の添え書きだからである。
 *
 * `lost` はこの部品からは出ない（`App.tsx` が先に `SessionLost` へ分岐する）。
 * それでも表に載せるのは、`Record<StatusStripState, string>` が**状態の増減を
 * 型検査に拾わせる**からで、抜けを作ると「新しい状態だけ名前が無い」が素通りする。
 */
const CONNECTION_TEXT: Record<StatusStripState, string> = {
  // **ここが `connecting` を実際に出す唯一の場所である**（#292 のレビュー）。
  // 確立前は `StatusStrip` がまだ描かれていないので、ソケットが `CONNECTING` の
  // まま滞留していることを読めるのはこの受け皿だけになる。
  connecting: "つないでいます…",
  online: "接続中",
  reconnecting: "再接続中…",
  lost: "セッション喪失",
  stale: "同期できていません",
};

// 値は色（tone）だけでなく、基準の `loading-connection`（配置・字の大きさ）も含む。監査が className のテンプレートの置換を許さないため、表 1 つで完結させた
const CONNECTION_TONE_CLASS = {
  connecting: "loading-connection loading-connection-caution",
  online: "loading-connection loading-connection-ok",
  reconnecting: "loading-connection loading-connection-caution",
  lost: "loading-connection loading-connection-urgent",
  stale: "loading-connection loading-connection-caution",
} as const satisfies Record<StatusStripState, string>;

interface LoadingProps {
  /** いまの接続状態（#292 EARS 2）。ルームの画面が決まる前はここだけが出す。 */
  connectionStatus: StatusStripState;
  /**
   * `room.join` の答えを待つ期限が切れたか（#292 EARS 1）。
   *
   * 測るのは同期フックである。**ここで測らない** —— 期限を畳むべき局面
   * （入室できた・退出が成立した・混雑で入り直している）はどれも WS の
   * 出来事で、画面からは見えない。
   */
  timedOut: boolean;
  /** いまの URL を開き直す（#292 EARS 3）。 */
  onReload: () => void;
  /** 玄関へ戻る（#292 EARS 3）。 */
  onLeave: () => void;
}

/** 接続状態の一行。色だけに頼らずテキストを併記する（FR-032）。 */
function ConnectionLine({ status }: { status: StatusStripState }) {
  return (
    <span
      className={CONNECTION_TONE_CLASS[status]}
      aria-label="接続状態"
    >
      <span aria-hidden="true">●</span>
      <span>{CONNECTION_TEXT[status]}</span>
    </span>
  );
}

export function Loading({ connectionStatus, timedOut, onReload, onLeave }: LoadingProps) {
  if (timedOut) {
    // 待ち表示とは**別の要素**として描く。同じ要素の role を差し替えるだけだと、
    // 読み上げが「新しく現れたもの」として扱わず、気づけないことがある。
    return (
      <div
        className="loading-timed-out"
        role="alert"
        aria-live="assertive"
      >
        <header className="loading-header">
          <p className="instrument-label loading-label">Timed Out</p>
          <h1 className="brand-title loading-title">
            ルームの情報を読み込めませんでした
          </h1>
        </header>

        <Card>
          <p className="loading-notice">
            <CloudOff
              className="loading-notice-icon"
              aria-hidden="true"
            />
            <span>
              しばらく待ちましたが、ルームの状態を読み込めていません。
              いまの接続の状態は次のとおりです。
            </span>
          </p>

          <p className="loading-connection-row">
            <ConnectionLine status={connectionStatus} />
          </p>

          <p className="loading-next-hint">次にできること</p>
          {/* 並びは戻る → 再読み込み（主は最後） */}
          <div className="ui-actions loading-actions">
            <button type="button" onClick={onLeave} className="ui-button ui-button--quiet">
              <span className="loading-button-label">
                <ArrowLeft className="loading-button-icon" aria-hidden="true" />
                最初の画面へ戻る
              </span>
            </button>
            <button type="button" onClick={onReload} className="ui-button">
              <span className="loading-button-label">
                <RotateCcw className="loading-button-icon" aria-hidden="true" />
                この画面を再読み込みする
              </span>
            </button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="loading-waiting" role="status" aria-live="polite">
      {/* 点滅する点は装飾。読み上げは下の文言だけで足りる */}
      <span
        className="loading-waiting-dot"
        aria-hidden="true"
      />
      <p>読み込んでいます…</p>
      <p className="loading-waiting-connection">
        <ConnectionLine status={connectionStatus} />
      </p>
    </div>
  );
}
