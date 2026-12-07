import { useEffect, useState, type CSSProperties } from 'react';
import type { TakeawayPort, TakeawayPutStatus } from './takeaway-view.js';

/**
 * 読み上げの文（隠した領域へ流す。詳しい案内はこちらにある）。書体の常用の層（base）に収める
 * （`tests/takeaway-copy-fits-font-base.test.ts`）。道具の画面は玄関を「最初の画面」と呼ぶ（「玄関」の字は層に無い）。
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

/**
 * ボタンの見える字。結果はボタンの字そのもので見せる（流れの中に知らせの要素を出さない。周りのボタンや本文が動かない）。
 * 書体の常用の層（base）に収める。
 */
export const TAKEAWAY_PUT_LABEL: Readonly<Record<TakeawayPutStatus, string>> = {
  idle: '持ち帰りに入れる',
  sending: '入れています…',
  stored: '持ち帰りに入れました',
  'too-large': '大きすぎます',
  full: 'いっぱいです',
  'too-soon': '少し待ってください',
  failed: '入れられませんでした',
};

/** 結果の字をボタンに見せておく時間（ms）。過ぎたら元の字へ戻る（読み上げの領域も空にする）。 */
export const TAKEAWAY_PUT_SETTLE_MS = 4_000;
/** 押した直後に「入れています…」を見せる最短の時間（ms）。続けて失敗しても、目に反応が出る。 */
export const TAKEAWAY_PUT_FLASH_MS = 400;

const STATUSES = Object.keys(TAKEAWAY_PUT_LABEL) as readonly TakeawayPutStatus[];

function detailText(status: TakeawayPutStatus): string {
  switch (status) {
    case 'idle':
      return '';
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

/** 全部の字を同じセルに重ねる（いちばん長い字で幅を取り、状態で幅も高さも変えない）。 */
const stackStyle: CSSProperties = { display: 'grid', justifyItems: 'center' };
const cellStyle = (visible: boolean): CSSProperties => ({
  gridArea: '1 / 1',
  visibility: visible ? 'visible' : 'hidden',
});

/**
 * 「持ち帰りに入れる」ボタン。
 *
 * - **結果はボタンの字で見せる**（押す前・送信中・結果で字が替わる。数秒後か次の変化で元へ戻る）。
 *   流れの中に新しい要素を出さないので、周りのボタン・本文は動かない
 * - すべての字を同じ grid のセルに重ね、見せる 1 つ以外は `visibility: hidden`・`aria-hidden`。幅と高さは状態で変わらず、
 *   読み上げ名は見えている字と一致する
 * - 詳しい案内の文は、**常に目に見えない**読み上げの領域（`aria-live="polite"`・役割は名乗らない）へ流す。
 *   同じ文が続いても読まれるよう、押すたびに中身を付け直す
 * - 送っている間は押しても送らない（二重に送らない）。**`disabled` にしない**（`aria-disabled="true"`）。`disabled` にすると、
 *   Enter で押した人のフォーカスが `body` へ落ち、続けて Enter を押せなくなる（#741 の 4 回目・V2）。見た目は部品が無効と同じにする
 */
export function TakeawayPutButton({ port, slot, markdown, disabled = false }: TakeawayPutButtonProps) {
  const status = port.statusOf(slot);
  const [presses, setPresses] = useState(0);
  const [flashing, setFlashing] = useState(false);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  /** 押した回数と状態の組。どちらかが変われば別の出来事として扱う（失敗が続いても付け直す）。 */
  const key = `${presses}:${status}`;

  useEffect(() => {
    if (!flashing) return;
    const id = setTimeout(() => setFlashing(false), TAKEAWAY_PUT_FLASH_MS);
    return () => clearTimeout(id);
  }, [flashing, presses]);

  useEffect(() => {
    if (status === 'idle' || status === 'sending') return;
    const id = setTimeout(() => setSettledKey(key), TAKEAWAY_PUT_SETTLE_MS);
    return () => clearTimeout(id);
  }, [key, status]);

  const settled = settledKey === key;
  const shown: TakeawayPutStatus = flashing ? 'sending' : settled ? 'idle' : status;
  const detail = settled ? '' : detailText(status);

  return (
    <>
      <button
        type="button"
        className="ui-button ui-button--secondary"
        disabled={disabled}
        aria-disabled={status === 'sending' ? true : undefined}
        onClick={() => {
          if (status === 'sending') return;
          setPresses((n) => n + 1);
          // すでに結果の字が出ているときだけ、一度「入れています…」を経る（同じ結果が続いても、目に反応が出る）。
          // 元の字のときは、返事が来るまでの間に字が替わるので要らない（早い返事を遅らせない）。
          if (shown !== 'idle') setFlashing(true);
          port.put(slot, markdown);
        }}
      >
        <span style={stackStyle}>
          {STATUSES.map((s) => (
            <span key={s} style={cellStyle(s === shown)} aria-hidden={s === shown ? undefined : true}>
              {TAKEAWAY_PUT_LABEL[s]}
            </span>
          ))}
        </span>
      </button>
      <p className="ui-visually-hidden" aria-live="polite" aria-atomic="true">
        {detail === '' ? null : <span key={key}>{detail}</span>}
      </p>
    </>
  );
}
