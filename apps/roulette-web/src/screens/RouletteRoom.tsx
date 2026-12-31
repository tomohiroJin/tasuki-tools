/**
 * ルーレットのルームの画面（#94・spec §5.6）。1 画面で完結させる。
 *
 * **ここで名前は聞かない**（名乗りは玄関に 1 つだけ・`docs/adr/0018`）。端末に同一性が無い・
 * 合言葉を求められたら、玄関のそのルームへ送り返す（コードは落とさない）。
 *
 * 舞台（円盤・札・一言・回す）は `Stage` が持つ（PR 3）。
 */
import { useCallback, useEffect, useState } from 'react';
import { ROOM_HEADER_TEXT, RoomHeader } from '@tasuki/invite-ui';
import { ConnectionBanner, usePrefersReducedMotion, RoomCallNotice, useRoomGate } from '@tasuki/web-kit/room';
import { GroupsStage } from '../components/GroupsStage';
import { ModePanel } from '../components/ModePanel';
import { PeoplePanel } from '../components/PeoplePanel';
import { RecentSection } from '../components/RecentSection';
import { RegularsSection } from '../components/RegularsSection';
import { ResultCopy } from '../components/ResultCopy';
import { Stage } from '../components/Stage';
import { PAGE_HEADING } from '../copy';
import { groupsStageOf } from '../groups-view';
import { useRouletteSync } from '../hooks/use-roulette-sync';
import { hubPathFor, redirectTo } from '../router';
import {
  canOperate,
  captionOf,
  isServerSpinning,
  membersOf,
  modeOf,
  orderButtonOf,
  orderCaptionOf,
  orderProgressOf,
  orderStageOf,
  peopleOf,
  phaseOf,
  pickCountOf,
  picksOf,
  poolOfView,
  resultOf,
  revealedCountOf,
  spinButtonOf,
  stageViewOf,
} from '../roulette-view';
import { motionNamesOf, pickStopsMs } from '@tasuki/roulette-core';
import { batchNoticeText, planBatch, restoreOf } from '../regulars-view';
import type { RegularGroup } from '../storage/regulars';
import type { RecentGroup } from '../storage/recent';
import { useRecent, useRememberSpin } from '../hooks/use-recent';
import { useResultStamps } from '../hooks/use-result-stamps';
import { modeKeptText, restoreSettingsOf } from '../recent-view';
import { recordableOf } from '../result-record';
import { usePressMotion } from '../hooks/use-press-motion';
import { pressButtonOf, pressCaptionOf, pressStopOfView, withPressStop } from '../press-view';

/**
 * 画面が使う「いま」。回転の終わりと、2 人以上なら**各人が止まる時刻**（`wakeAts`・`performance.now()` の時刻）に描き直す。
 * **止まったかの判定（`phaseOf`）の時計はこれ 1 つ**。円盤（`Stage`）も局面を受けて止まる。
 *
 * **`receivedAt` を下限にする**: 状態を受け取った直後の描画で、古い「いま」を使うと経過が
 * 受け取った値より小さく見え、終わっている回転が一瞬「回っている」になる。
 * 終わりは rAF に頼らない（裏のタブでは止まる）。残り時間の後に必ず描き直す。
 */
function useNowMs(receivedAt: number, wakeAts: readonly number[]): number {
  const [tick, setTick] = useState(() => performance.now());
  const key = wakeAts.join(',');
  useEffect(() => {
    // まだ来ていない時刻すべてに timer を置く（#401: 1 人ずつ止まる）。1 つずつ待ち直す形にすると、
    // 裏のタブで timer が遅れて一度に起きたとき、次の時刻を「もう過ぎた」と見て待たずに止まったままになる
    const now = performance.now();
    const timers = wakeAts.filter((at) => at > now).map((at) => setTimeout(() => setTick(performance.now()), at - now + 30));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 時刻の列は key（中身）で比べる（描くたびに新しい配列になる）
  }, [key]);
  return Math.max(tick, receivedAt);
}

export function RouletteRoom({ roomCode }: { roomCode: string }) {
  const sync = useRouletteSync(roomCode);
  const recent = useRecent();
  // 新しい回転が始まったのを見たら、その場の名前・決め方・選ぶ人数を残す（操作した端末に限らず、その場にいた各端末が残す）
  const startedSeqs = useRememberSpin(sync.roulette, recent.remember);
  const reducedMotion = usePrefersReducedMotion();
  // 結果ごとの日時と記録済みかは、決め方を行き来してコピーの部品を作り直しても保つ
  const stampOf = useResultStamps();

  // 入室の門（玄関への送り返しを含む）。順と理由は `useRoomGate` が持つ
  const gate = useRoomGate({
    sync,
    hasView: sync.roulette !== null,
    roomCode,
    returnTo: 'roulette',
    backLabel: ROOM_HEADER_TEXT.back,
    bannerPlacement: 'before-main',
    hubPathFor,
    redirectTo,
  });

  const view = sync.roulette;
  const spin = view?.spin ?? null;
  const groupsResult = view?.grouping?.result ?? null;
  // 組に分けた直後の、次を引けない間が終わる時刻（#940。`performance.now()` の時刻）
  const holdUntil = groupsResult === null ? 0 : sync.groupsAt + groupsResult.durationMs - groupsResult.elapsedMs;
  const wakeAts = [
    ...(spin === null
      ? []
      : [...pickStopsMs(picksOf(spin).length, spin.stopStyle, motionNamesOf(spin)), spin.durationMs].map((at) => sync.receivedAt + at - spin.elapsedMs)),
    ...(groupsResult === null ? [] : [holdUntil]),
  ];
  // 組の結果を受け取った直後も、古い「いま」を使わない（下限は新しい方の受け取った時刻）
  const nowMs = useNowMs(Math.max(sync.receivedAt, sync.groupsAt), wakeAts);

  // 押して止める（#401）。位置と「止まって寄せ終わったか」は画面の時計で動くので、早い return より前で持つ
  const pressSpin = view !== null && modeOf(view) === 'press' ? stageViewOf(view).spin : null;
  const motion = usePressMotion({ spin: pressSpin, receivedAt: sync.receivedAt, nowMs });
  const { press: pressMotion } = motion;
  const { stopPress } = sync;
  const doStop = useCallback(() => {
    const sent = pressMotion();
    if (sent !== null) stopPress(sent.seq, sent.index, sent.settle);
  }, [pressMotion, stopPress]);
  // 回っている間は、文字の欄に居なければ Space でも止められる（spec P9。フォーカスを勝手に動かさない）
  const canStopByKey = pressSpin !== null && motion.stop === null && !motion.pressedHere && canOperate(sync.status, sync.joined);
  useEffect(() => {
    if (!canStopByKey) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== ' ' || event.repeat) return;
      const target = event.target as HTMLElement | null;
      // 文字の欄では空白を打つ。ボタンの上の Space はそのボタンが押す
      if (target?.closest('input, textarea, select, button, [contenteditable="true"]')) return;
      event.preventDefault();
      doStop();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canStopByKey, doStop]);

  const banner = <ConnectionBanner kind={sync.notice} />;

  if (gate !== null) return gate;

  // 参加はしたが、最初のルーレットの状態がまだ（返事の順で入れ替わりうる）。空の状態で描く。
  const received = view ?? { excluded: [], guests: [], drawn: [], spin: null };
  // 回せるかはサーバーの回転で決める（決め方に合わない回転でも、回っている間はサーバーが拒む）
  const operable = canOperate(sync.status, sync.joined);
  // 押して止める回転は、止まるまで（押されるか 30 秒たつまで）サーバーが回っているとみなす
  // 組に分ける間は盤を使わない（残っている回転は見ない）
  const serverSpinning =
    modeOf(received) === 'groups'
      ? false
      : received.spin?.press !== undefined
      ? pressStopOfView(received.spin, sync.receivedAt, nowMs) === null
      : isServerSpinning(received, sync.receivedAt, nowMs);
  // 舞台と一覧は、決め方に合う回転だけを読む（#401 順番に回す）
  const mode = modeOf(received);
  const pressing = mode === 'press';
  // 押して止めるときは、30 秒の自動の停止も止まった位置として書き込む（サーバーは配り直さない）
  const current = pressing ? withPressStop(stageViewOf(received), motion.stop) : stageViewOf(received);
  // 押して止めるときの局面は、止まって寄せ終わったか（動きを減らす設定でも回す・spec P8）
  const phase = pressing
    ? current.spin === null
      ? 'idle'
      : motion.landed
        ? 'settled'
        : 'spinning'
    : phaseOf({ view: current, receivedAt: sync.receivedAt, nowMs, reducedMotion });
  const revealed = pressing
    ? phase === 'settled'
      ? 1
      : 0
    : revealedCountOf({ view: current, receivedAt: sync.receivedAt, nowMs, reducedMotion });
  // 入る人は 1 回だけ組み、一覧と円盤へ渡す
  const members = membersOf(sync.roster);
  const pool = poolOfView(members, current);
  const order = mode === 'order' ? orderStageOf({ view: current, pool, phase, revealed }) : null;
  // 押して止めるときは番の印を出さない（番を使わない・spec P6）
  const turns = order?.turns ?? (pressing ? new Map<string, number>() : undefined);
  const people = peopleOf({ members, view: current, selfId: sync.selfId, pool, turns });
  const pressButton = pressing
    ? pressButtonOf({
        hasSpin: current.spin !== null,
        stopped: motion.stop !== null,
        landed: motion.landed,
        pressedHere: motion.pressedHere,
        poolCount: people.poolCount,
        operable,
      })
    : null;
  const button =
    pressButton !== null
      ? pressButton
      : order === null
        ? spinButtonOf({ view: current, poolCount: people.poolCount, operable, serverSpinning })
        : orderButtonOf({ order, poolCount: people.poolCount, operable, serverSpinning });
  const winnerName = motion.stop === null ? null : (current.spin?.wheel[motion.stop.index]?.name ?? null);
  const pressCaption = pressing ? pressCaptionOf({ phase, stop: motion.stop, winnerName, poolCount: people.poolCount }) : null;
  const caption =
    pressCaption !== null
      ? pressCaption.text
      : order === null
        ? captionOf({ view: current, phase, poolCount: people.poolCount })
        : orderCaptionOf({ view: current, phase, poolCount: people.poolCount, order });
  const topicTitle = sync.topic?.topic?.title ?? null;
  const locked = !operable || serverSpinning;
  // 組に分ける（#940）の舞台。盤の舞台の代わりに置く
  const groups = mode === 'groups' ? groupsStageOf({ view: current, poolCount: people.poolCount, operable, holding: nowMs < holdUntil }) : null;
  // 結果のコピー（#676）。結果の札が出ているときだけ。札と同じ局面・人数の値から作る
  const result = resultOf({ view: current, phase, revealed, order });
  // いつものメンツを入れる（#458）。知らせは押した時点の状態から、サーバーと同じ関数で組む（通信に返事は無い）
  const insertNames = (names: readonly string[]): string => {
    // 外れている名簿・ゲストの行はサーバーの addMany がとばすだけなので、同じ名前の行は入れ直す（#469）
    const restore = restoreOf(people.rows, names);
    const text = batchNoticeText(planBatch({ view: received, members, names }), {
      restored: restore.ids.length,
      blocked: restore.blocked,
    });
    sync.addGuests(names);
    for (const id of restore.ids) sync.setIncluded(id, true);
    return text;
  };
  const insertRegular = (group: RegularGroup): string => insertNames(group.members);
  // 最近のメンツ（#672）。名前はいつものメンツと同じ道で入れ、決め方・選ぶ人数はいまと違うものだけ直す（新しい通信は作らない）
  const restoreRecent = (group: RecentGroup): string => {
    const text = insertNames(group.names);
    const settings = restoreSettingsOf(group, received, order?.inRound === true);
    if (settings.mode !== null) sync.setMode(settings.mode);
    if (settings.pickCount !== null) sync.setPickCount(settings.pickCount);
    // 順番に回す回の途中は決め方を戻せない（サーバーも拒む）ので、知らせの末尾でそう伝える
    return modeKeptText(text, group, received, order?.inRound === true);
  };

  return (
    <>
      {banner}
      {sync.call !== null && <RoomCallNotice call={sync.call} roomCode={roomCode} onDismiss={sync.dismissCall} />}
      <main className="ui-page ui-page--wide">
        {/* 見出し・戻る・ルームコード・招待 URL は共通の部品が描く（#447 段 1）。下の段組みとの余白はこのアプリの index.css の `.ui-room-header` が持つ */}
        <RoomHeader title={PAGE_HEADING} backHref={hubPathFor(roomCode)} roomCode={roomCode} inviteUrl={sync.inviteUrl} />
        {sync.retryNotice && (
          <p className="roulette-notice ui-note" role="status">
            {sync.retryNotice}
          </p>
        )}
        {sync.error && (
          <p className="roulette-notice ui-note ui-note--error" role="alert">
            {sync.error}
          </p>
        )}
        {/* 段組み（ADR 0025）。操作の面が主役、脇は右。DOM は狭い幅で見せたい順:
            お題 → 結果の一言 → 回す → 決め方 → 入る人 → 名前を追加 */}
        <div className="ui-workspace ui-workspace--side-end">
          {groups !== null ? (
            <GroupsStage stage={groups} topicTitle={topicTitle} onDraw={sync.spin} />
          ) : (
            <Stage
              pool={pool}
              view={current}
              phase={phase}
              revealed={revealed}
              receivedAt={sync.receivedAt}
              reducedMotion={reducedMotion}
              topicTitle={topicTitle}
              caption={caption}
              button={button}
              onSpin={pressButton?.stop === true ? doStop : sync.spin}
              order={order}
              pressPosition={pressing ? motion.position : null}
              captionHidden={pressCaption?.hidden ?? ''}
            />
          )}
          <div className="ui-workspace-side roulette-side">
            {result !== null && (
              <ResultCopy
                key={`${result.mode}-${result.seq}-${result.names.length}`}
                stamp={stampOf(`${result.mode}-${result.seq}-${result.names.length}`)}
                result={result}
                roomCode={roomCode}
                takeaway={sync.takeaway}
                // 端末の記録に残すのは、この端末が回転の始まりを見ていた回で、決まりきったときだけ（複数人は全員が開いたとき・順番に回すは一巡が開き終わったとき）
                recordable={(result.mode === 'groups' ? startedSeqs.groups : startedSeqs.spins).has(result.seq) && recordableOf({ view: current, order, result })}
              />
            )}
            {/* 脇は 決め方 → 入る人（#401 順番に回す T9）。決め方ごとの設定と進み具合は決め方の面だけが持つ */}
            <ModePanel
              mode={mode}
              locked={locked}
              inRound={order?.inRound === true}
              onMode={sync.setMode}
              pickCount={pickCountOf(current)}
              onPickCount={sync.setPickCount}
              orderProgress={order === null ? '' : orderProgressOf(order)}
              canResetOrder={(current.order ?? null) !== null}
              onResetOrder={sync.resetOrder}
              grouping={current.grouping ?? null}
              poolCount={people.poolCount}
              onGrouping={sync.setGrouping}
            />
            <PeoplePanel
              people={people}
              locked={locked}
              onInclude={sync.setIncluded}
              onRemoveGuest={sync.removeGuest}
              onAddGuest={sync.addGuest}
              regulars={
                <>
                  <RegularsSection
                    locked={locked}
                    people={people.rows}
                    onInsert={insertRegular}
                  />
                  <RecentSection
                    groups={recent.groups}
                    unavailable={recent.unavailable}
                    locked={locked}
                    onRestore={restoreRecent}
                    onRemove={recent.remove}
                    onRemoveAll={recent.removeAll}
                  />
                </>
              }
            />
          </div>
        </div>
      </main>
    </>
  );
}
