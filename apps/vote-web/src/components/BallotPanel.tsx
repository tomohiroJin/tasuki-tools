/**
 * 投票中の画面（#573・設計 §4.2・§4.3・#765 の得票板）。
 *
 * - 板: 問い（空なら見出しを作る）・候補の行（1 つ選ぶはラジオ、いくつでも選ぶはチェック。fieldset と legend で組む）・下の操作の帯
 * - 行は横長の象牙の札。選んだ＝金の太い縁＋塗った印＋「選んだ」の字、入れた＝封の印＋「あなたの票」、未選択＝空の印。色だけに頼らない
 * - 入れた後は押せない灰色の「入れ直す」を残さず、「入れました」の札にする。選び直したときだけ「入れ直す」を出す
 * - 手元の選びが票になっていない間（まだ入れていない・入れた後に変えた）は、帯の一言でそう知らせる（#974。サーバーへは送らない）
 * - 脇: 進み具合（N 人中 M 人）・在席の人の名前と入れ終えたかの印・「開票する」（誰でも押せる。入れていない人がいれば、その場で確かめる＝`CloseControl`）
 * - 送ってから返事が来るまで（`sending`）と切断中は押させない（二重に送らない）
 *
 * 選びは手元だけの状態。最初は自分の票で埋める。投票が替わったら作り直す（呼ぶ側が `key={seq}` を付ける）。
 * 他人の票の中身は受けていない（サーバーが送らない）ので、ここには無い。
 */
import { ExportSpace } from './ExportSpace';
import { useEffect, useId, useRef, useState, type Ref } from 'react';
import type { PollView } from '@tasuki/vote-core';
import {
  ALL_VOTED,
  BALLOT_LEGEND,
  BALLOT_LEGEND_SHORT,
  CAST_BUTTON,
  CLOSE_POLL_NOTE,
  DONE_BADGE,
  DOTS_EMPTY_RECAST,
  DOTS_ALL_HERE,
  DOTS_FULL,
  DOTS_PICK,
  DOTS_SHORT_OK,
  dotsLeft,
  dotsLegend,
  dotsLegendShort,
  HINT_CAST,
  HINT_CHANGED,
  HINT_NOT_SENT,
  HINT_PICK,
  HINT_READY,
  RECAST_BUTTON,
  ROW_CAST,
  ROW_SELECTED,
  SIDE_VOTED_HEADING,
  progressText,
  remainingText,
} from '../copy';
import { MAX_OPTIONS } from '@tasuki/vote-core';
import { DotRows } from './DotRows';
import { allVoted, castStatus, rowState, uncastSelection } from '../vote-view';
import { Headcount, Meter, OptionText, PollHead, indexLetter } from './board-parts';
import { CheckMark, SelectMark, Seal } from './marks';
import { VoterList } from './VoterList';
import { CloseControl } from './CloseControl';

interface Props {
  poll: PollView;
  you: string;
  canOperate: boolean;
  sending: boolean;
  onCast: (choices: number[]) => void;
  onClose: () => void;
  headingRef?: Ref<HTMLHeadingElement> | undefined;
}

export function BallotPanel({ poll, you, canOperate, sending, onCast, onClose, headingRef }: Props) {
  const id = useId();
  const [selected, setSelected] = useState<readonly number[]>(() => poll.yourChoices ?? []);
  const disabled = !canOperate || sending;
  const kind = poll.multiple ? 'multiple' : 'single';
  const status = castStatus(selected, poll.yourChoices);
  const { dots } = poll;
  const left = dots === undefined ? 0 : dots - selected.length;
  // 残り 0 で [+] を押した（戻し方を一言で伝える。次に票を動かしたら下ろす）
  const [full, setFull] = useState<string | null>(null);

  // 「入れる」を押した後、ボタンが札に替わっても、フォーカスが body に落ちないよう札へ移す（読み上げが現在位置を伝える）
  const moveFocusToDone = useRef(false);
  const doneRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (status === 'cast' && moveFocusToDone.current) {
      moveFocusToDone.current = false;
      const badge = doneRef.current;
      if (badge === null) return;
      // 見えている札へは送らない（下端に留めた帯の札へ素の focus を送ると、scroll-padding の分だけ画面が勝手に動く）。
      // 外れているときだけ送る（ラジオで Enter を押して入れた形）
      const { top, bottom } = badge.getBoundingClientRect();
      badge.focus({ preventScroll: top >= 0 && bottom <= window.innerHeight });
    }
  }, [status]);

  const toggle = (index: number, checked: boolean): void => {
    // 選び直したら、入れた後の移動は要らない
    moveFocusToDone.current = false;
    if (!poll.multiple) {
      setSelected([index]);
      return;
    }
    // 添字は昇順・重複なしで持つ（サーバーが持つ形と同じ）
    setSelected((prev) => [...prev.filter((i) => i !== index), ...(checked ? [index] : [])].sort((a, b) => a - b));
  };

  const changeDots = (next: readonly number[]): void => {
    moveFocusToDone.current = false;
    setFull(null);
    setSelected(next);
  };

  // まだ票になっていない選びがあるか。帯の一言をこの知らせに替える（#974）
  const uncast = uncastSelection(selected, poll.yourChoices);
  const uncastHint = uncast === 'first' ? HINT_READY : uncast === 'changed' ? HINT_CHANGED : null;
  // 知らせが無く選びがあるのは入れた票と同じ(cast)、選びが無いのは未選択(pick)か、入れた後に全部外した
  const hint = uncastHint ?? (status === 'pick' ? HINT_PICK : status === 'cast' ? HINT_CAST : HINT_NOT_SENT);
  // 入れた後に全部戻すと「入れ直す」が押せない。前の票が残っていることと、理由を言う
  const emptyRecast = status === 'changed' && selected.length === 0;
  // 使い切った [+] を押したら、入れ終えた後でも戻し方を言う（押しても無反応にしない。一言は「入れる」を押した時に下ろす）
  const dotsHint =
    emptyRecast ? DOTS_EMPTY_RECAST
    : uncast === 'first' && left > 0 ? DOTS_SHORT_OK
    : uncast !== null ? hint
    : full !== null ? full
    : status === 'pick' ? DOTS_PICK
    : hint;
  // 知らせを出している間に [+] の一言が要るときは、残りの行に出す（知らせは消さない。残り 0 は一言が言っている）
  const dotsHead = uncast !== null && full !== null ? full : null;
  // 持ち票の行は高く、候補が少なくてもスマホでは「残り」と「入れる」が画面の外へ出る。帯を画面の下端に留める
  const sticky = dots !== undefined;
  // 候補が多いときは、狭い板の帯も詰める（字と間を小さくする）
  const long = sticky && poll.options.length > MAX_OPTIONS;

  return (
    <div className="vote-stage" data-stage="open" data-sticky={sticky ? 'true' : undefined} data-long={long ? 'true' : undefined}>
      <section className="vote-board vote-ballot" aria-labelledby={`${id}-question`}>
        <PollHead poll={poll} live headingId={`${id}-question`} headingRef={headingRef} />

        <form
          className="vote-board-body"
          onSubmit={(e) => {
            e.preventDefault();
            if (disabled || selected.length === 0 || status === 'cast') return;
            // 押した「入れる」は返事が来ると「入れました」の札に替わって消える。フォーカスを札へ移すため覚えておく
            moveFocusToDone.current = true;
            setFull(null);
            onCast([...selected]);
          }}
        >
          {/* legend は grid の子にならず下の間を持てない（隣り合う箱の間 8px 以上の検査）。`role="group"` の箱と見出しの字で組む。
              読み上げの群の名前は案内の全文（aria-label）、見える見出しは短い字（飾り。持ち票のほかは、どの幅でも 1 行） */}
          <div role="group" aria-label={dots === undefined ? BALLOT_LEGEND[kind] : dotsLegend(dots)} className="vote-pick">
            <span className="vote-legend" data-dots={dots === undefined ? undefined : 'true'} aria-hidden="true">
              {dots === undefined ? BALLOT_LEGEND_SHORT[kind] : dotsLegendShort(dots)}
            </span>
            {dots !== undefined ? (
              <DotRows poll={poll} dots={dots} selected={selected} status={status} onChange={changeDots} onFull={(allHere) => setFull(allHere ? DOTS_ALL_HERE : DOTS_FULL)} />
            ) : (
              <div className="vote-rows" data-many={poll.options.length > 6 ? 'true' : 'false'}>
                {poll.options.map((option, index) => {
                  const state = rowState(index, selected, poll.yourChoices);
                  return (
                    <label key={option} className="vote-row" data-on={state === 'none' ? 'false' : 'true'} data-cast={state === 'cast' ? 'true' : 'false'}>
                      <input
                        className="vote-native"
                        type={poll.multiple ? 'checkbox' : 'radio'}
                        name={`${id}-choice`}
                        value={String(index)}
                        checked={selected.includes(index)}
                        aria-labelledby={`${id}-t${String(index)}`}
                        aria-describedby={state === 'none' ? undefined : `${id}-s${String(index)}`}
                        onChange={(e) => toggle(index, e.target.checked)}
                      />
                      <SelectMark on={state !== 'none'} multiple={poll.multiple} />
                      <span className="vote-idx" aria-hidden="true">
                        {indexLetter(index)}
                      </span>
                      <span id={`${id}-t${String(index)}`} className="vote-text">
                        <OptionText poll={poll} index={index} />
                      </span>
                      <span id={`${id}-s${String(index)}`} className="vote-state" aria-hidden="true">
                        {state === 'cast' ? ROW_CAST : state === 'selected' ? ROW_SELECTED : ''}
                        {state === 'cast' && <Seal />}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="vote-foot" data-dots={dots === undefined ? undefined : 'true'}>
            {/* いちばん長い知らせの写し（data-reserve。CSS が見えない形で同じ場所に重ねる）で高さを先に取り、出し入れで「入れる」を動かさない */}
            <p role="status" className="vote-foot-note" data-uncast={uncast === null ? undefined : 'true'} data-reserve={dots === undefined ? HINT_READY : `${dotsLeft(0, dots)}\n${HINT_READY}`}>
              <span className="vote-foot-text">
                {dots === undefined ? (
                  hint
                ) : (
                  <>
                    <span className="vote-left">{dotsHead ?? dotsLeft(left, dots)}</span>
                    <span className="vote-left-hint">{dotsHint}</span>
                  </>
                )}
              </span>
            </p>
            {status === 'cast' ? (
              // 札は「入れる」と同じ高さの場所に置く（知らせが 2 行の板で、入れた後に帯が縮んで板の高さが動かない。#974）
              <span className="vote-done-slot">
                <span className="vote-done" ref={doneRef} tabIndex={-1}>
                  <CheckMark />
                  {DONE_BADGE}
                </span>
              </span>
            ) : (
              <button type="submit" className="ui-button ui-button--lg" disabled={disabled || selected.length === 0}>
                {poll.yourChoices === null ? CAST_BUTTON : RECAST_BUTTON}
              </button>
            )}
          </div>
        </form>
      </section>

      <aside className="vote-side" aria-labelledby={`${id}-side`}>
        <h2 id={`${id}-side`}>{SIDE_VOTED_HEADING}</h2>
        <Headcount
          voted={poll.votedCount}
          total={poll.voterCount}
          sentence={progressText(poll.voterCount, poll.votedCount)}
          sentenceClass="vote-progress"
          note={allVoted(poll) ? undefined : remainingText(poll.voterCount - poll.votedCount)}
        />
        <Meter total={poll.voterCount} voted={poll.votedCount} />
        {allVoted(poll) && <p className="vote-all">{ALL_VOTED}</p>}
        {/* 末尾（開票ボタンと席の一覧）。開票の後の持ち出しと同じ高さの見えない場所を同じ格子の同じ場所に重ねる（#766 の 9 回目） */}
        <div className="vote-side-tail">
          <div className="vote-side-tail-main">
            <div className="ui-stack ui-stack--tight">
              <CloseControl poll={poll} you={you} uncast={uncast !== null} disabled={disabled} onClose={onClose} />
              <p className="vote-hint">{CLOSE_POLL_NOTE}</p>
            </div>
            <VoterList voters={poll.voters} you={you} />
          </div>
          <ExportSpace />
        </div>
      </aside>
    </div>
  );
}
