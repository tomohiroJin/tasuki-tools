import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_ROOM_NOTE_LENGTH } from '@tasuki/room-core';
import { choicePathFor, isTakeawayView, takeawayPathFor, useRoomNotePanel } from '@tasuki/web-kit/room';
import { useHubSync } from './hub/use-hub-sync.js';
import { readDepartureNotice } from './hub/departure.js';
import { screenFor } from './hub/hub-state.js';
import { CreateRoom } from './screens/CreateRoom.js';
import { JoinRoom } from './screens/JoinRoom.js';
import { RoomChoice } from './screens/RoomChoice.js';
import { Resuming } from './screens/Resuming.js';
import { RoomGone } from './screens/RoomGone.js';
import { TakeawayPage } from './screens/TakeawayPage.js';

/** 入口が `pushState` で履歴へ積んだ項目の印（`history.state` の鍵）。 */
const TAKEAWAY_PUSHED = 'tasukiTakeawayPushed';
function isPushedTakeaway(state: unknown): boolean {
  return typeof state === 'object' && state !== null && (state as Record<string, unknown>)[TAKEAWAY_PUSHED] === true;
}

/**
 * Tasuki の玄関（#95 S5a でハブになった）。
 *
 * **分岐だけを持つ。** 同期は `useHubSync`（LP の同期フックはこの 1 本だけ）、
 * どの画面かの判定は `screenFor`（純粋関数）に置いてある（`docs/adr/0015`・`docs/adr/0019`）。
 *
 * ツール選択そのものを**卓**にしている意匠は変えていない。並ぶのは @tasuki/ui と同じ
 * 象牙の札で、会の場面（始める・決める・進める・記録する）の区画に分けて卓に配ってある（#739）。
 */
export function App() {
  const hub = useHubSync();
  // 「いまどこ」の書きかけ（#941）は、持ち帰りのページへ行って戻っても残るようここで持つ
  const note = useRoomNotePanel(hub.roomNote, { maxLength: MAX_ROOM_NOTE_LENGTH });

  // 退出したことの告知（#95 S5c・I-1）。ツールから送り返されるときだけ URL に印が載る。
  //
  // **読み取りと印の始末を分ける。** 読み取りは初期化子（副作用を持たない純粋な読み）、
  // 印を落とすのは effect に置く。理由は「壊れるから」ではなく「**初期化子に副作用を
  // 混ぜない**」である —— `replaceState` を初期化子の中で済ませても、いまの React は
  // 壊れない。`StrictMode` は初期化子を 2 度走らせるが、**採られるのは 1 度目の戻り値で
  // 2 度目は捨てられる**ので、2 度目が印の落ちた URL を読んでも表示には影響しない
  // （実測済み。`tests/App.test.tsx` の `StrictMode` のテストは、この理由で
  // 「壊れても赤くならない」と明記してある）。
  //
  // それでも分けるのは、純粋な読みに副作用が混ざっていると、**同じ関数をもう一度
  // 呼ぶことが安全でなくなる**ためである。その性質は
  // `tests/hub/departure.test.ts` の「読みは副作用を持たない」が見張る。
  // `replaceState` は何度呼んでも同じ結果なので、effect が 2 度走っても害は無い。
  const [departure] = useState(() => readDepartureNotice(window.location.href));

  useEffect(() => {
    if (departure.notice === null) return;
    // 印を残すと、再読込のたびに同じ告知が出て「いま外された」と誤って伝わる。
    window.history.replaceState(null, '', departure.cleanedHref);
  }, [departure]);

  // 持ち帰りのページ（#766）。玄関の中の画面で、行き来は `pushState`（ページを読み込み直さないので接続は切れず、合言葉を聞き直さない）。
  // 戻る・進むのボタンは `popstate` で画面を合わせる。URL（`?view=takeaway`）が正本で、直接開く・読み込み直すと同じページへ着く。
  const [takeawayView, setTakeawayView] = useState(() => isTakeawayView(window.location.href));
  useEffect(() => {
    const sync = (): void => setTakeawayView(isTakeawayView(window.location.href));
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  const code = hub.code;
  // この文書で入口が積んだか。**文書の中だけで持つ**（`history.state` の印は読み込み直しでも残るが、その前の項目は読み込み直す前の文書のもので、
  // 戻ると別の文書への遷移になり、ハブの接続が張り直されて復帰と合言葉の流れが走り直す・#766 の 8 回目）
  const pushedHere = useRef(false);
  const openTakeaway = useCallback((): void => {
    if (code === null) return;
    // 履歴の項目にも印を付けるが、戻るリンクの判断は、この文書で積んだこと（`pushedHere`）と合わせて決める
    window.history.pushState({ [TAKEAWAY_PUSHED]: true }, '', takeawayPathFor(code));
    pushedHere.current = true;
    setTakeawayView(true);
  }, [code]);
  const closeTakeaway = useCallback((): void => {
    if (code === null) return;
    if (pushedHere.current && isPushedTakeaway(window.history.state)) {
      // 入口で積んだ 1 つを戻る（履歴を増やさない）。画面は `popstate`（上）が URL に合わせて替える
      window.history.back();
      return;
    }
    // 直接開いた・読み込み直したページ（この文書では積んでいない）は、置き換える（戻るで持ち帰りへ戻る行き来を作らない）
    window.history.replaceState(null, '', choicePathFor(code));
    setTakeawayView(false);
  }, [code]);
  // 持ち帰った節の印。玄関と持ち帰りのページを行き来しても数えが消えないよう、ここで持つ（端末には残さない）
  const [taken, setTaken] = useState<ReadonlySet<string>>(() => new Set());
  const take = useCallback((marks: Iterable<string>): void => setTaken((prev) => new Set([...prev, ...marks])), []);
  // 題も同じ（選択画面へ戻ると持ち帰りのページは外れるので、ここで持つ。#766 の 12 回目）
  const [takeawayTitle, setTakeawayTitle] = useState('');

  switch (
    screenFor({
      code: hub.code,
      joined: hub.joined,
      resuming: hub.resuming,
      gone: hub.gone,
      departed: departure.notice !== null,
      takeawayView,
    })
  ) {
    case 'create':
      return (
        <CreateRoom
          departure={departure.notice}
          defaultDisplayName={hub.defaultDisplayName}
          recentRoomNames={hub.recentRoomNames}
          error={hub.error}
          connection={hub.connection}
          creating={hub.creating}
          onCreate={hub.createRoom}
          onForgetRoomName={hub.forgetRoomName}
        />
      );
    case 'join':
      return (
        <JoinRoom
          departure={departure.notice}
          code={hub.code ?? ''}
          defaultDisplayName={hub.defaultDisplayName}
          error={hub.error}
          needsPassphrase={hub.needsPassphrase}
          connection={hub.connection}
          onJoin={hub.joinRoom}
        />
      );
    case 'resuming':
      // 復帰の返事待ち。**名乗らせない**（#95 S5c 追補）。
      // 待ちは選択画面・参加画面・不在の知らせ・作成画面のいずれかへ落ちる。
      // 告知（`departure`）はここでは出さない —— 選択画面・参加画面・作成画面へ落ちた
      // 場合は落ちた先で出せば一度だけ読ませられる。**不在の知らせ（`gone`）は告知を
      // 出さない**（退出の告知と不在の告知を並べない・#274）が、告知を持つ人は
      // `screenFor` が `gone` ではなく `create` へ落とすので（#290・D4）、
      // その経路では告知が読まれないまま消えることはもう無い。
      return <Resuming code={hub.code ?? ''} connection={hub.connection} />;
    case 'choice':
      return (
        <RoomChoice
          code={hub.code ?? ''}
          inviteUrl={hub.inviteUrl ?? ''}
          roster={hub.roster}
          connection={hub.connection}
          topicTitle={hub.topicTitle}
          passphraseProtected={hub.passphraseProtected}
          passphraseError={hub.passphraseError}
          settingPassphrase={hub.settingPassphrase}
          onSetPassphrase={hub.setPassphrase}
          roomCall={hub.roomCall}
          onDismissRoomCall={hub.dismissRoomCall}
          calling={hub.calling}
          callError={hub.callError}
          onCall={hub.callRoom}
          takeaway={hub.takeaway}
          onOpenTakeaway={openTakeaway}
          note={note}
        />
      );
    case 'takeaway':
      return (
        <TakeawayPage
          code={hub.code ?? ''}
          sections={hub.takeaway}
          connection={hub.connection}
          onRemove={hub.removeTakeaway}
          serverError={hub.takeawayError}
          onBack={closeTakeaway}
          taken={taken}
          onTake={take}
          title={takeawayTitle}
          onTitleChange={setTakeawayTitle}
        />
      );
    case 'gone':
      // 見つからないルームの参加用 URL（#274）。**名乗らせない。**
      // 告知（`departure`）はここでは出さない —— 退出の告知と不在の告知を
      // 並べると冗長になる（`Resuming` と同じ扱い）。
      //
      // **`?left=` を持つ人はここへ来ない。** #274 はここへ来る全員に不在の知らせだけを
      // 見せる判断だったが、それは「死んだ招待 URL で来た人」を想定したものだった。
      // 退出の告知を持つ人は「たったいま自分が抜けて、その結果この部屋が消えた」人で、
      // 不在だけを見せると自分の操作の結果なのに何かが壊れたように読める。そこで
      // #290（D4）で判断を狭め、告知を持つ人は `screenFor` が `create` へ落とすように
      // した —— 作成画面で告知を読ませる。ここへ来るのは告知を持たない人だけである。
      return <RoomGone code={hub.code ?? ''} />;
  }
}
