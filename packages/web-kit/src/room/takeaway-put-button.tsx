import { useEffect, useId, useState, type CSSProperties } from 'react';
import { takeawayPathFor } from './takeaway-path.js';
import type { TakeawayPort, TakeawayPutStatus } from './takeaway-view.js';

/**
 * 読み上げの文（隠した領域へ流す。詳しい案内はこちらにある）。書体の常用の層（base）に収める
 * （`tests/takeaway-copy-fits-font-base.test.ts`）。道具の画面は玄関を「最初の画面」と呼ぶ（「玄関」の字はいまは層にある。2026-12-08 に足した。言葉はそのまま）。
 */
export const TAKEAWAY_PUT_TEXT = {
  button: '持ち帰りに入れる',
  sending: '入れています…',
  stored: '持ち帰りに入れました。選択画面の「持ち帰り」で見られます。',
  tooLarge: '大きすぎて入れられません。コピーで持ち帰ってください',
  full: '持ち帰りがいっぱいです。最初の画面で外してから入れてください',
  tooSoon: '少し待ってから押してください',
  failed: '入れられませんでした。もう一度押してください',
} as const;

/**
 * 押す前から見える添え書き（どこへ入り、どこで見られるか・#766）。ボタンの `aria-describedby` で結ぶ。
 * 書体の常用の層（base）に収める。ルームが消えると箱も消える（`docs/adr/0040`）ことを、押す前に言い切る。
 */
export const TAKEAWAY_PUT_NOTE = 'ルームの「持ち帰り」に入れます。ほかの道具の結果とまとめてコピー・保存できます。ルームが消えると、持ち帰りも消えます。';

/** 入れた後に出す、持ち帰りのページへのリンクの字。新しいタブで開く（同じタブで離れると道具の接続が切れて席を外れる）。 */
export const TAKEAWAY_PUT_OPEN_LINK = '持ち帰りを開く（新しいタブ）';

/**
 * ボタンの見える字。結果はボタンの字そのもので見せる（流れの中に知らせの要素を出さない。周りのボタンや本文が動かない）。
 * 書体の常用の層（base）に収める。
 *
 * **失敗の字は「次の一手」が分かる短い字**（10 字以内）。失敗は読む前に消えないよう、次に押すか中身が変わるまで残す
 * （成功だけ {@link TAKEAWAY_PUT_SETTLE_MS} で元へ戻る）。詳しい文は読み上げの領域（{@link TAKEAWAY_PUT_TEXT}）にある。
 */
export const TAKEAWAY_PUT_LABEL: Readonly<Record<TakeawayPutStatus, string>> = {
  idle: '持ち帰りに入れる',
  sending: '入れています…',
  stored: '持ち帰りに入れました',
  'too-large': 'コピーで持ち帰って',
  full: '先に外してください',
  'too-soon': '少し待ってください',
  failed: '押し直してください',
};

/** 成功の字をボタンに見せておく時間（ms）。過ぎたら元の字へ戻る（読み上げの領域も空にする）。失敗の字は戻らない。 */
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

/**
 * 根（ボタン・行き先のリンク・添え書き）。コピー・保存（その場で手元へ）の並びとは別の、破線の縁の帯にする（#766）。
 * 横に並べる行（flex）に置かれても 1 行を取って、コピー・保存は下の行へ回る。縦に積む枠・ふつうの流れでは、そのまま 1 つの帯になる。
 */
const rootStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 'var(--space-2) var(--space-3)',
  flex: '1 1 100%',
  boxSizing: 'border-box',
  minWidth: 0,
  padding: 'var(--space-3)',
  // 置かれた面（象牙の札・暗い卓）の字の色に従う。面ごとに色を決め打つと、どちらかでコントラストが足りない
  border: '1px dashed currentColor',
  borderRadius: 'var(--radius-lg)',
};
const noteStyle: CSSProperties = { flex: '1 1 16rem', margin: 0, color: 'inherit' };

/** 全部の字を同じセルに重ねる（いちばん長い字で幅を取り、状態で幅も高さも変えない）。 */
const stackStyle: CSSProperties = { display: 'grid', justifyItems: 'center' };
const cellStyle = (visible: boolean): CSSProperties => ({
  gridArea: '1 / 1',
  visibility: visible ? 'visible' : 'hidden',
});

/**
 * 「持ち帰りに入れる」ボタン。
 *
 * - **結果はボタンの字で見せる**（押す前・送信中・結果で字が替わる）。成功は数秒で元へ戻り、**失敗は次に押すか中身が変わるまで残る**。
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
  const noteId = useId();
  const [presses, setPresses] = useState(0);
  const [flashing, setFlashing] = useState(false);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  /** 最後に押したときの中身（失敗の字は、中身が変わったら元へ戻す）。押す前は、いまの中身。 */
  const [pressedMarkdown, setPressedMarkdown] = useState(markdown);
  /** 押した回数と状態の組。どちらかが変われば別の出来事として扱う（失敗が続いても付け直す）。 */
  const key = `${presses}:${status}`;

  useEffect(() => {
    if (!flashing) return;
    const id = setTimeout(() => setFlashing(false), TAKEAWAY_PUT_FLASH_MS);
    return () => clearTimeout(id);
  }, [flashing, presses]);

  // 元へ戻る時計は成功だけ。失敗の字は、読む前に消えないよう、次に押すか中身が変わるまで残す
  useEffect(() => {
    if (status !== 'stored') return;
    const id = setTimeout(() => setSettledKey(key), TAKEAWAY_PUT_SETTLE_MS);
    return () => clearTimeout(id);
  }, [key, status]);

  const failure = status === 'too-large' || status === 'full' || status === 'too-soon' || status === 'failed';
  const settled = settledKey === key || (failure && markdown !== pressedMarkdown);
  const shown: TakeawayPutStatus = flashing ? 'sending' : settled ? 'idle' : status;
  const detail = settled ? '' : detailText(status);

  return (
    <div style={rootStyle} data-takeaway-put-root="">
      <button
        type="button"
        className="ui-button ui-button--secondary"
        data-takeaway-put=""
        aria-describedby={noteId}
        disabled={disabled}
        aria-disabled={status === 'sending' ? true : undefined}
        onClick={() => {
          if (status === 'sending') return;
          setPresses((n) => n + 1);
          setPressedMarkdown(markdown);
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
      {/* 入れた後の行き先。新しいタブで開く（同じタブで離れると、道具の接続が切れて席を外れる）。入れる前は幅だけを取って隠す
          （`visibility: hidden` は読み上げ・Tab の順からも外れる）。件数は出さない（道具の接続は箱の中身を受け取らない・`docs/adr/0040`） */}
      {port.roomCode !== undefined && (
        <a
          className="ui-button ui-button--quiet"
          style={{ visibility: status === 'stored' ? 'visible' : 'hidden' }}
          href={takeawayPathFor(port.roomCode)}
          target="_blank"
          rel="noopener"
        >
          {TAKEAWAY_PUT_OPEN_LINK}
        </a>
      )}
      <p id={noteId} className="ui-note" style={noteStyle}>
        {TAKEAWAY_PUT_NOTE}
      </p>
      <p className="ui-visually-hidden" aria-live="polite" aria-atomic="true">
        {detail === '' ? null : <span key={key}>{detail}</span>}
      </p>
    </div>
  );
}
