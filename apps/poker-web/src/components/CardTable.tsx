// 隠しモードのテーブル（#403・設計 §5.2）。ゲームの間、操作の面の手札・結果・帯をこれに置き換える。
// **`room-state.table` が届いたときにだけ `React.lazy` で読み込む**（設計 §5.5）。札の SVG・文言・見た目もこの塊に入る。
//
// 卓（フェルト）の上に、他の人の席（開くまでは裏向きの 5 枚と「チェンジ済み」）と、手前に自分の手を並べる。
// 配った札は山から滑って届き、開くと他の人の札が席順にめくれる（動きを減らす設定では止める）。
import { useState, type CSSProperties } from 'react';
import { HAND_SIZE, type ParticipantView, type PlayingCard, type TableView } from '@tasuki/poker-core';
import {
  AGAIN,
  BACK_TO_ESTIMATE,
  CATEGORY_LABELS,
  EXCHANGED,
  EXCHANGING,
  KEEP,
  PROMPT_CHOOSE,
  PROMPT_SHOWN,
  PROMPT_WAIT,
  TABLE_HEADING,
  WATCHING,
  YOU,
  YOUR_HAND,
  cardSpeech,
  exchangeLabel,
  handOf,
} from '../card-table-copy';
import { tableKeyAction } from '../card-table-keys';
import { TABLE_KEY_ROWS, pickSpeech } from '../card-table-key-copy';
import { useShortcutKeys } from '../hooks/use-shortcut-keys';
import type { ShortcutKey } from '../shortcut-keys';
import { KeyboardPanel } from './KeyboardPanel';
import { PlayingCardSvg } from './playing-card/PlayingCardSvg';
import './CardTable.css';

/** キーボードの近道（#743）。渡さなければ聞き手も一覧も番号も無い */
export interface TableKeyboard {
  enabled: boolean;
  onToggle: () => void;
  /** キーで操作した結果・拒んだ理由の読み上げ（見積もりの画面の role="status" へ出す） */
  announce: (text: string) => void;
}

interface Props {
  table: TableView;
  participants: readonly ParticipantView[];
  you: string;
  disabled: boolean;
  /**
   * いま出ているサーバーのエラー（`PokerSync['error']`。中身は見ず、変わったかだけを見る）。
   * 送った操作が拒まれたら状態は変わらないので、エラーが届いたことで送った後の封鎖を解く
   */
  error: object | null;
  onExchange: (discard: number[]) => void;
  onDealAgain: () => void;
  onClose: () => void;
  keyboard?: TableKeyboard;
}

const cardKey = (c: PlayingCard) => `${c.rank}${c.suit}`;
/**
 * 札の順番（配る・めくる動きの遅れ）と、扇の真ん中からの離れ（傾きと沈み）。
 * 離れは CSS の `abs()` で求めず値で渡す（`abs()` に対応しないブラウザで `transform` ごと無効になるため）
 */
const order = (i: number) => ({ '--i': i, '--d': Math.abs(i - (HAND_SIZE - 1) / 2) }) as CSSProperties;

/** 他の人の札。開いたら表へめくる（裏 → 表の 1 回だけ。表になったあとは描き直しても動かない） */
function SeatCard({ card, index }: { card: PlayingCard | null; index: number }) {
  if (card === null) {
    return (
      <li className="ct-card ct-card--dealt" style={order(index)}>
        <PlayingCardSvg card={null} />
      </li>
    );
  }
  return (
    <li className="ct-card ct-card--flip" style={order(index)}>
      <span className="ct-rotor">
        <PlayingCardSvg className="ct-rotor-face" card={card} />
        <PlayingCardSvg className="ct-rotor-back" card={null} decorative />
      </span>
    </li>
  );
}

export function CardTable({ table, participants, you, disabled, error, onExchange, onDealAgain, onClose, keyboard }: Props) {
  const nameOf = (id: string) => participants.find((p) => p.id === id)?.name ?? '?';
  const shown = table.status === 'shown';
  // 手はプレイヤーにしか届かない（サーバーが守る）ので、`yourHand` があることがプレイヤーであることを表す
  const myHand = table.yourHand;
  const me = table.players.find((p) => p.participantId === you);
  const canExchange = !shown && myHand !== null && me?.exchanged === false;

  // 選んだ位置。手が替わったら（配り直し・チェンジ）選びを捨てる
  const handKey = myHand?.map(cardKey).join(',') ?? '';
  const [selection, setSelection] = useState<{ handKey: string; picks: number[] }>({ handKey, picks: [] });
  const picks = selection.handKey === handKey ? selection.picks : [];
  // 並べ替えない（サーバーは捨てる位置を順不同で受ける）
  const toggle = (i: number) =>
    setSelection({ handKey, picks: picks.includes(i) ? picks.filter((p) => p !== i) : [...picks, i] });

  // 送った操作の返事（新しい状態）が届くまで、操作を押せなくする（二重送信で「1 回だけです」のエラーを見せない）。
  // 押せなくした（disabled の）ボタンにはクリックが届かないので、これだけで 2 回目は送られない。
  // 状態の鍵が変われば解ける（「見積もりに戻る」が通ればテーブルごと消える）。エラーと接続の切り替わりでも解く（下）
  const stateKey = `${table.status}|${handKey}|${table.players.map((p) => Number(p.exchanged)).join('')}`;
  const [sentFor, setSentFor] = useState<string | null>(null);
  // 返事が来ないまま状態が変わらないこともある: サーバーが拒んだ（エラーが届く）・接続が切れて送った操作が失われた
  // （disabled が切り替わる）。どちらでも封鎖を解く。解かないと、その人が最後の未チェンジ者なら誰かが
  // 「見積もりに戻る」を押すまでゲームが止まる（コードレビュー 2026-10-29）。前の描画と比べて描画中に直す（React の型）
  const [seen, setSeen] = useState({ disabled, error });
  if (seen.disabled !== disabled || seen.error !== error) {
    setSeen({ disabled, error });
    setSentFor(null);
  }
  const locked = disabled || sentFor === stateKey;
  const once = (send: () => void) => () => {
    setSentFor(stateKey);
    send();
  };

  // キーボードの近道（#743）。ボタンと同じ道（`toggle`・`once`）で行うので、返事を待つ間の 2 回目は送られない。
  // `Esc`（見積もりに戻る）は割り当てない。閉じるのはボタンだけ
  const keyHints = keyboard?.enabled === true;
  const onShortcut = (key: ShortcutKey): boolean => {
    const action = tableKeyAction(key, {
      shown,
      player: myHand !== null,
      canExchange,
      offline: disabled,
      waiting: sentFor === stateKey,
    });
    if (action === null) return false;
    const say = keyboard?.announce ?? (() => {});
    if (action.type === 'refuse') {
      say(action.reason);
    } else if (action.type === 'toggle') {
      const card = myHand?.[action.index];
      if (card !== undefined) {
        toggle(action.index);
        say(pickSpeech(card, !picks.includes(action.index)));
      }
    } else {
      say('');
      if (action.type === 'exchange') once(() => onExchange(picks))();
      else if (action.type === 'keep') once(() => onExchange([]))();
      else once(onDealAgain)();
    }
    return true;
  };
  useShortcutKeys({ enabled: keyHints, onKey: onShortcut });

  const prompt = shown ? PROMPT_SHOWN : myHand === null ? WATCHING : canExchange ? PROMPT_CHOOSE : PROMPT_WAIT;
  const handsById = new Map(table.hands.map((h) => [h.participantId, h]));
  const others = table.players.filter((p) => p.participantId !== you);

  return (
    <section className="card-table" aria-labelledby="card-table-heading" data-status={table.status}>
      <header className="ct-head">
        <h2 id="card-table-heading">{TABLE_HEADING}</h2>
        <p className="ct-prompt" role="status">
          {prompt}
        </p>
      </header>

      <div className="ct-felt">
        {/* 山（飾り）。配った札はここから滑って席へ届く */}
        <div className="ct-deck" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <PlayingCardSvg key={i} card={null} decorative />
          ))}
        </div>

        <ul className="ct-seats">
          {others.map((p) => {
            const opened = handsById.get(p.participantId);
            return (
              <li key={p.participantId} className="ct-seat" aria-label={handOf(nameOf(p.participantId))}>
                <div className="ct-seat-head">
                  <span className="ct-seat-name">{nameOf(p.participantId)}</span>
                  {opened ? (
                    <span className="ct-category">{CATEGORY_LABELS[opened.category]}</span>
                  ) : (
                    <span className={`badge ct-badge${p.exchanged ? ' ct-badge--done' : ''}`}>
                      {p.exchanged ? EXCHANGED : EXCHANGING}
                    </span>
                  )}
                </div>
                <ul className="ct-mini-hand">
                  {opened
                    ? opened.cards.map((c, i) => <SeatCard key={cardKey(c)} card={c} index={i} />)
                    : Array.from({ length: HAND_SIZE }, (_, i) => <SeatCard key={i} card={null} index={i} />)}
                </ul>
              </li>
            );
          })}
        </ul>

        {myHand !== null && (
          <div className="ct-mine">
            {shown ? (
              <ul className="ct-seats ct-seats--mine">
                <li className="ct-seat ct-seat--mine" aria-label={handOf(nameOf(you))}>
                  <div className="ct-seat-head">
                    <span className="ct-seat-name">{YOU}</span>
                    {handsById.get(you) && (
                      <span className="ct-category ct-category--mine">{CATEGORY_LABELS[handsById.get(you)!.category]}</span>
                    )}
                  </div>
                  <ul className="ct-hand">
                    {myHand.map((c, i) => (
                      <li key={cardKey(c)} className="ct-card" style={order(i)}>
                        <PlayingCardSvg card={c} />
                      </li>
                    ))}
                  </ul>
                </li>
              </ul>
            ) : canExchange ? (
              <div className="ct-hand" role="group" aria-label={YOUR_HAND}>
                {myHand.map((c, i) => (
                  // 外箱 `.ct-pick-slot` は動かない。持ち上げは外箱の `:hover` で決める（札そのものの `:hover` だと、持ち上げた札がポインタの下から外れて揺れ続ける。#766）
                  <span key={cardKey(c)} className="ct-pick-slot" style={order(i)}>
                    <button
                      type="button"
                      className="ct-card ct-card--dealt ct-pick"
                      aria-label={cardSpeech(c)}
                      aria-pressed={picks.includes(i)}
                      aria-keyshortcuts={keyHints ? String(i + 1) : undefined}
                      data-key={keyHints ? String(i + 1) : undefined}
                      disabled={locked}
                      onClick={() => toggle(i)}
                    >
                      <PlayingCardSvg card={c} decorative />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <ul className="ct-hand" aria-label={YOUR_HAND}>
                {myHand.map((c, i) => (
                  <li key={cardKey(c)} className="ct-card ct-card--dealt" style={order(i)}>
                    <PlayingCardSvg card={c} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="ui-actions ct-actions">
        <button type="button" className="ui-button ui-button--quiet" onClick={once(onClose)} disabled={locked}>
          {BACK_TO_ESTIMATE}
        </button>
        {canExchange && (
          <button
            type="button"
            className="ui-button ui-button--lg"
            aria-keyshortcuts={keyHints ? (picks.length === 0 ? 'Enter K' : 'Enter') : undefined}
            onClick={once(() => onExchange(picks))}
            disabled={locked}
          >
            {picks.length === 0 ? KEEP : exchangeLabel(picks.length)}
          </button>
        )}
        {shown && (
          <button
            type="button"
            className="ui-button ui-button--lg"
            aria-keyshortcuts={keyHints ? 'A' : undefined}
            onClick={once(onDealAgain)}
            disabled={locked}
          >
            {AGAIN}
          </button>
        )}
      </div>
      {keyboard && <KeyboardPanel rows={TABLE_KEY_ROWS} enabled={keyboard.enabled} onToggle={keyboard.onToggle} />}
    </section>
  );
}

export default CardTable;
