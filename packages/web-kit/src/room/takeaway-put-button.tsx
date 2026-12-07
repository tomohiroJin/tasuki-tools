import type { TakeawayPort, TakeawayPutStatus } from './takeaway-view.js';

/**
 * 部品の文言。書体の常用の層（base）に収める（`tests/takeaway-copy-fits-font-base.test.ts`）。
 * 道具の画面は玄関を「最初の画面」と呼ぶ（「玄関」の字は層に無い）。
 */
export const TAKEAWAY_PUT_TEXT = {
  button: '持ち帰りに入れる',
  sending: '入れています…',
  stored: '持ち帰りに入れました。最初の画面で見られます。',
  tooLarge: '大きすぎて入れられません。コピーで持ち帰ってください',
  full: '持ち帰りがいっぱいです。最初の画面で外してから入れてください',
  tooSoon: '少し待ってから押してください',
  failed: '入れられませんでした。もう一度押してください',
} as const;

function statusText(status: TakeawayPutStatus): string | null {
  switch (status) {
    case 'idle':
      return null;
    case 'sending':
      return TAKEAWAY_PUT_TEXT.sending;
    case 'stored':
      return TAKEAWAY_PUT_TEXT.stored;
    case 'too-large':
      return TAKEAWAY_PUT_TEXT.tooLarge;
    case 'full':
      return TAKEAWAY_PUT_TEXT.full;
    case 'too-soon':
      return TAKEAWAY_PUT_TEXT.tooSoon;
    case 'failed':
      return TAKEAWAY_PUT_TEXT.failed;
  }
}

export interface TakeawayPutButtonProps {
  /** 同期フックの `takeaway`。 */
  readonly port: TakeawayPort;
  /** 枠（道具の画面が選ぶ短い綴り。サーバーは意味を解釈しない）。 */
  readonly slot: string;
  /** 同じ画面の「Markdown でコピー」が `useCopyText` へ渡している文字列そのもの。作り直さない。 */
  readonly markdown: string;
  /** コピーのボタンが押せないとき（出す行が無いとき）は、こちらも押せなくする。 */
  readonly disabled?: boolean;
}

/**
 * 「持ち帰りに入れる」ボタンと、入れた結果の知らせ（`aria-live="polite"`）。
 *
 * 知らせは**役割 `status` を名乗らない**（画面ごとの既存の知らせ・検査が「読み上げの領域は 1 つ」を前提にしている）。
 * 空の間は見えない作り（`ui-visually-hidden`）で、行の高さ・折り返し・余白を変えない。
 *
 * コピーのボタンの隣に 1 行置く。見た目は部品層の `ui-button`・`ui-note`（新しい CSS を足さない）。
 * 送っている間は押せない（二重に送らない）。
 */
export function TakeawayPutButton({ port, slot, markdown, disabled = false }: TakeawayPutButtonProps) {
  const status = port.statusOf(slot);
  const text = statusText(status);
  return (
    <>
      <button
        type="button"
        className="ui-button ui-button--secondary"
        disabled={disabled || status === 'sending'}
        onClick={() => port.put(slot, markdown)}
      >
        {TAKEAWAY_PUT_TEXT.button}
      </button>
      <p className={text === null ? 'ui-note ui-visually-hidden' : 'ui-note'} aria-live="polite" aria-atomic="true">
        {text}
      </p>
    </>
  );
}
