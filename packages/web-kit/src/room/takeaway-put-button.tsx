import { Fragment, useEffect, useId, useState, type CSSProperties } from 'react';
import { takeawayPathFor } from './takeaway-path.js';
import type { TakeawayPort, TakeawayPutStatus } from './takeaway-view.js';

/**
 * 読み上げの文（隠した領域へ流す。詳しい案内はこちらにある）。書体の常用の層（base）に収める
 * （`tests/takeaway-copy-fits-font-base.test.ts`）。道具の画面の戻るリンクと同じく、玄関は「選択画面」と呼ぶ（#766）（「玄関」の字はいまは層にある。2026-12-08 に足した。言葉はそのまま）。
 */
export const TAKEAWAY_PUT_TEXT = {
  button: '持ち帰りに入れる',
  sending: '入れています…',
  stored: '持ち帰りに入れました。選択画面の「持ち帰り」で見られます。',
  tooLarge: '大きすぎて入れられません。コピーで持ち帰ってください',
  full: '持ち帰りがいっぱいです。選択画面の「持ち帰り」で外してから入れてください',
  tooSoon: '少し待ってから押してください',
  failed: '入れられませんでした。もう一度押してください',
} as const;

/**
 * 押す前から見える添え書き（どこへ入り、どこで見られるか・#766）。ボタンの `aria-describedby` で結ぶ。
 * 書体の常用の層（base）に収める。ルームが消えると箱も消える（`docs/adr/0040`）ことを、押す前に言い切る。
 */
export const TAKEAWAY_PUT_NOTE = 'ルームの「持ち帰り」に入れます。ほかの道具の結果とまとめてコピー・保存できます。ルームが消えると、持ち帰りも消えます。';

/**
 * 語の切れ目（折り返してよい所）。狭い置き場（文字 200% の 320〜390px）で「入れま／した」「新しいタ／ブ）」と語の途中で折れないよう、
 * 切れ目の前に `<wbr>` を置き、字を `word-break: keep-all` で描く（#766 の 3 回目のレビュー）。`<wbr>` は字を足さないので、読み上げの名前・`textContent` は変わらない。
 * ボタンの字の表は `TAKEAWAY_PUT_LABEL` と同じ字になること（`tests/takeaway-put-button.test.tsx` が突き合わせる）。
 */
export const TAKEAWAY_PUT_LABEL_PHRASES: Readonly<Record<TakeawayPutStatus, readonly string[]>> = {
  idle: ['持ち', '帰りに', '入れる'],
  sending: ['入れて', 'います…'],
  stored: ['持ち', '帰りに', '入れ', 'ました'],
  'too-large': ['コピーで', '持ち帰って'],
  full: ['先に', '外して', 'ください'],
  'too-soon': ['少し', '待って', 'ください'],
  failed: ['押し直して', 'ください'],
};
/**
 * 一言とリンクの語の切れ目。**どの語も、文字 200% の最も狭い置き場（320px で字の列が 100px 前後）に 1 行で入る長さ**にする
 * （4 回目のレビュー: 「持ち帰りに」5 字・「（新しいタブ）」7 字は置き場より長く、検査の免除で通って、「持ち帰／りに」「（新しいタブ」の後に「）」だけ、と語の途中で折れていた）。
 * 閉じ括弧は前の語に付ける（`タブ）`。行頭に来ない）。
 */
const STORED_NOTE_PHRASES = ['持ち', '帰りに', '入れ', 'ました'] as const;
const OPEN_LINK_PHRASES = ['持ち', '帰りを', '開く', '（新しい', 'タブ）'] as const;

/**
 * 入れた後、帯の中（添え書きの場所）に出す一言。チェックの印とともに、ボタンの字（数秒で元へ戻る）と同じ言葉を、帯に残す（#766 の 3 回目のレビュー）。
 * 前は「持ち帰りへ送りました。」で、ボタンの「持ち帰りに入れました」と言葉が揃わず、同じことが 2 つ重なって見えた。
 * ボタンの字と同じ字になったので、テストは字でなく `data-put-stored` の要素で引き当てる。
 */
export const TAKEAWAY_PUT_STORED_NOTE = STORED_NOTE_PHRASES.join('');

/** 入れた後に出す、持ち帰りのページへのリンクの字。新しいタブで開く（同じタブで離れると道具の接続が切れて席を外れる）。 */
export const TAKEAWAY_PUT_OPEN_LINK = OPEN_LINK_PHRASES.join('');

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
 * 根（ボタン・添え書き・読み上げの領域）。コピー・保存（その場で手元へ）の並びとは別の、真鍮の破線の縁の帯にする（#766）。
 * 横に並べる行（flex）に置かれても 1 行を丸ごと取って、コピー・保存は下の行へ回る。縦に積む枠・格子・ふつうの流れでは、そのまま 1 つの帯になる。
 *
 * - 縁は真鍮の破線（`--gold-deep`）。象牙の札の上でも暗い卓の上でも線として見える（`currentColor` に任せると白い破線で強すぎる）
 * - 字は左揃えを言い切る（置き場の `text-align: center` を受けない）。字の色は添え書き（`.ui-note`）が面ごとに持つ
 * - ボタンは `flex` の子で、伸びない（格子の子のように横いっぱいにならない。どの道具でも字の幅のまま左に寄る）
 */
const rootStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 'var(--space-2) var(--space-4)',
  flex: '1 1 100%',
  boxSizing: 'border-box',
  minWidth: 0,
  // 左右は狭い置き場（320px の agenda・vote・amida の帯は 238px）でもボタン（217px）が縮まない幅まで詰める。広ければ var(--space-3)
  padding: 'var(--space-3) clamp(var(--space-2), 2vw, var(--space-3))',
  textAlign: 'start',
  border: '1px dashed var(--gold-deep)',
  borderRadius: 'var(--radius-lg)',
  // 帯の地は、卓より一段沈んだ敷き（`--felt-sink`＝半透明の黒 22%。試作と同じ）。ただし象牙の札の上（poker・topic）では添え書きの字が 3.38:1 になって AA を割るので、
  // その置き場の CSS が `--put-band-ground: transparent` で敷かない（真鍮の膜や字の色の混ぜは、真鍮のボタンの字を 3.76:1 に落とすので使わない）
  background: 'var(--put-band-ground, var(--felt-sink))',
};
/** ボタンは縮めない（狭い置き場でも字を折らず、どの道具でも同じ大きさで出る・#763）。帯の幅が足りなければ、帯のほうが行を替えて収める。 */
const buttonStyle: CSSProperties = { flex: 'none', maxInlineSize: '100%' };
/**
 * ボタンの束の絵（飾り）を包む箱。字の前に置く（ボタンは `inline-flex` の中央揃えなので、字との間は絵の右の余白で足す）。
 * **狭いときは字より先に縮んで消える**（`flex-shrink` を字の 1000 倍・最小は 0・はみ出しは切る）。置き場が細い（文字 200% の 320〜390px）と、
 * 絵と間が字の列を奪い、字が 1 字ずつ縦に並んだ（agenda 390 の文字 200% で 1 字 × 8 行）。絵は飾りなので、字を先に守る。
 */
const markWrapStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  flex: '0 1000 auto',
  minInlineSize: 0,
  overflow: 'hidden',
};
const markStyle: CSSProperties = {
  inlineSize: '1.5rem',
  blockSize: '1.5rem',
  flex: 'none',
  marginInlineEnd: 'var(--space-2)',
  stroke: 'currentColor',
  fill: 'none',
};
/**
 * 入れた後の一言とリンクを並べる行（添え書きと同じセルに入る。入れ替わるだけで、帯の高さを変えない）。
 * 狭くて折り返すときは、2 行を詰めて上に寄せる（`align-content: flex-start`・間は `--space-1`）。既定の `normal`（引き伸ばし）だと、
 * セルが添え書きの高さまで高い文字 200% の狭い幅で、一言とリンクが数百 px 離れた（vote 320 で帯 1338px）。
 */
const storedStyle: CSSProperties = {
  gridArea: '1 / 1',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  alignContent: 'flex-start',
  columnGap: 'var(--space-3)',
  rowGap: 'var(--space-1)',
};
/** 一言（チェックの印＋字）。印は飾り。字は語の切れ目でだけ折り返す。 */
const saidStyle: CSSProperties = {
  display: 'inline-flex',
  // 印と字が横に並ばない狭さ（文字 200% の 320〜390px）では、印を上の行・字を下の行へ回し、字に全幅を渡す
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 'var(--space-2)',
  minWidth: 0,
  fontWeight: 700,
};
const checkStyle: CSSProperties = { inlineSize: '1.25rem', blockSize: '1.25rem', flex: 'none', stroke: 'currentColor', fill: 'none' };
/**
 * 語の途中で折れない（切れ目は `<wbr>`）。ひと続きの語が行より長いときだけ、最後の手段としてどこでも折る。
 * `overflow-wrap` は `anywhere`（`break-word` でなく）: 最小の幅の計算にも効くので、置き場が狭いとき（vote・amida の 320・文字 200%）に
 * 字の箱が語の長さで広がらず、置き場の幅で折れる（`break-word` だと語の長さまで広がり、字が帯の破線の外へ出た）。
 */
const phraseStyle: CSSProperties = { wordBreak: 'keep-all', overflowWrap: 'anywhere' };
/** リンクの補足「（新しいタブ）」は一回り小さい字にして、別の行へ回りやすくする。 */
const linkHintStyle: CSSProperties = { fontSize: 'var(--font-size-sm)', fontWeight: 400 };

/** 字を語の切れ目（`<wbr>`）つきで描く。 */
function Phrases({ parts }: { readonly parts: readonly string[] }) {
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={part}>
          {i > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </>
  );
}
/** 添え書き（段落）。添え書きと入れた後のリンクを同じセルに重ねる格子。幅は置き場が許す限り取り、足りなければ下の行へ回る。 */
const noteStyle: CSSProperties = { display: 'grid', flex: '1 1 16rem', margin: 0, minWidth: 0 };
/** 添え書きの字。入れた後はリンクに場所を譲る（字は隠すが、場所は残す。帯の高さを変えない）。 */
const noteTextStyle = (visible: boolean): CSSProperties => ({ gridArea: '1 / 1', visibility: visible ? 'visible' : 'hidden' });
/** リンクは左端を一言の印に揃える（余白を横に持たず、折り返した字も左揃え）。高さは部品の 44px のまま。 */
const linkStyle: CSSProperties = { justifySelf: 'start', paddingInline: 0, textAlign: 'start' };

/** 全部の字を同じセルに重ねる（いちばん長い字で幅を取り、状態で幅も高さも変えない）。 */
const stackStyle: CSSProperties = { display: 'grid', justifyItems: 'center' };
const cellStyle = (visible: boolean): CSSProperties => ({
  gridArea: '1 / 1',
  visibility: visible ? 'visible' : 'hidden',
  ...phraseStyle,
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
  /**
   * 入れた中身と、いまの中身が違う（入れた後に結果が変わった）。**入れた中身は枠ごとに口が 1 か所で持つ**（`port.putContentOf`）ので、
   * 押していない部品（ポーカーのシート・足）・作り直された部品（ルーレットの回し直し・checkin の次の回）でも同じ答えになる（#766 の 4 回目）。
   * 入れた中身を持たない口（試験の偽物）では、この部品で押した中身だけで比べる（押していなければ分からないので、違わないものとして扱う）。
   */
  const putContent = port.putContentOf?.(slot);
  const contentChanged = putContent !== undefined ? markdown !== putContent : presses > 0 && markdown !== pressedMarkdown;
  const settled = settledKey === key || (failure && markdown !== (putContent ?? pressedMarkdown)) || (status === 'stored' && contentChanged);
  const shown: TakeawayPutStatus = flashing ? 'sending' : settled ? 'idle' : status;
  const detail = settled ? '' : detailText(status);
  /** 入れた後の行き先のリンクを出す（口がルームのコードを持つときだけ）。 */
  const roomCode = port.roomCode;
  const linkShown = status === 'stored' && roomCode !== undefined;

  return (
    <div style={rootStyle}>
      <button
        type="button"
        className="ui-button ui-button--secondary"
        data-takeaway-put=""
        aria-describedby={noteId}
        style={buttonStyle}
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
        <span style={markWrapStyle} aria-hidden="true">
          <svg viewBox="0 0 48 48" style={markStyle} focusable="false">
            <rect x="10" y="12" width="26" height="30" rx="2" strokeWidth="2.4" />
            <rect x="14" y="8" width="26" height="30" rx="2" strokeWidth="2.4" />
            <path d="M19 17h16M19 23h16M19 29h10" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M27 3v9" strokeWidth="3.2" strokeLinecap="round" />
          </svg>
        </span>
        <span style={stackStyle}>
          {STATUSES.map((s) => (
            <span key={s} style={cellStyle(s === shown)} aria-hidden={s === shown ? undefined : true}>
              <Phrases parts={TAKEAWAY_PUT_LABEL_PHRASES[s]} />
            </span>
          ))}
        </span>
      </button>
      {/* 添え書き。入れた後は、同じ場所に行き先のリンクが入れ替わる（新しいタブで開く。同じタブで離れると、道具の接続が切れて席を外れる）。
          リンクは入れた後だけ描く（前から隠して幅を取らない）。添え書きは場所だけ残して隠すので、帯の高さは変わらない。
          隠した添え書きも `aria-describedby` の説明には使える。件数は出さない（道具の接続は箱の中身を受け取らない・`docs/adr/0040`） */}
      <p className="ui-note" style={noteStyle}>
        <span id={noteId} style={noteTextStyle(!linkShown)}>
          {TAKEAWAY_PUT_NOTE}
        </span>
        {linkShown && (
          <span style={storedStyle}>
            {/* 入れた中身と今の結果が違うようになったら（ダイスの振り直しなど）、一言は消す。入れていない結果を入れたとは言わない。リンクは残す */}
            {!contentChanged && (
              <span data-put-stored="" style={{ ...saidStyle, ...phraseStyle }}>
                <svg viewBox="0 0 24 24" style={checkStyle} aria-hidden="true" focusable="false">
                  <circle cx="12" cy="12" r="10" strokeWidth="1.8" />
                  <path d="M7.5 12.5l3 3 6-6.5" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>
                  <Phrases parts={STORED_NOTE_PHRASES} />
                </span>
              </span>
            )}
            <a className="ui-button ui-button--quiet" style={{ ...linkStyle, ...phraseStyle }} href={takeawayPathFor(roomCode)} target="_blank" rel="noopener">
              {/* 中身は 1 つの span に包む（リンクは inline-flex。子を直に並べると、読み上げの名前に空白が入って「持ち帰りを開く （新しいタブ）」になる） */}
              <span>
                <Phrases parts={OPEN_LINK_PHRASES.slice(0, 3)} />
                <wbr />
                <span style={linkHintStyle}>
                  <Phrases parts={OPEN_LINK_PHRASES.slice(3)} />
                </span>
              </span>
            </a>
          </span>
        )}
      </p>
      <p className="ui-visually-hidden" aria-live="polite" aria-atomic="true">
        {detail === '' ? null : <span key={key}>{detail}</span>}
      </p>
    </div>
  );
}
