import type { ReactElement } from 'react';
import type { ConnectionNoticeKind } from '@tasuki/sync-client';
import { LoadingView } from './loading-view.js';
import { RoomGoneView } from './room-gone-view.js';
import { RoomJoiningView, type RoomJoiningViewProps } from './room-joining-view.js';
import { useHubRedirect, type HubRedirectOptions } from './use-hub-redirect.js';

/** 門の判定に使う項目（道具の同期フックの戻りをそのまま渡す）。 */
export interface RoomGateStatus<Departure extends string> {
  readonly gone: boolean;
  readonly needsHub: boolean;
  readonly departed: Departure | null;
  readonly joined: boolean;
  readonly retryNotice: string | null;
  readonly error: string | null;
  readonly notice: ConnectionNoticeKind;
}

export interface RoomGateOptions<Departure extends string> extends Pick<HubRedirectOptions<Departure>, 'roomCode' | 'hubPathFor' | 'redirectTo'> {
  readonly sync: RoomGateStatus<Departure>;
  /** 道具の状態を一度でも受け取ったか。受け取っていれば、再接続の間も本体を保つ。 */
  readonly hasView: boolean;
  /** いま居る道具の ID（名乗った後に玄関が戻す先・#638）。 */
  readonly returnTo: string;
  readonly backLabel: RoomJoiningViewProps['backLabel'];
  readonly bannerPlacement: RoomJoiningViewProps['bannerPlacement'];
}

/**
 * 入室の門（#856）。本体へ進めないあいだに出す画面を返し、進めるなら null を返す。玄関への送り返しもここが行う。
 *
 * 順は「消えた → 玄関へ送る → 参加中 → 本体」。**消えたを先に見る** —— 消えたルームの選択画面へ送ると、
 * そこで名乗っても必ず失敗する。優先するのは出す画面だけで、送り返しの側（`useHubRedirect`）は `gone` を見ない
 * （同期フックは、消えたと分かった時点で接続を畳むので、その後に名乗りを求められることは無い）。
 *
 * 部品で本体を包まず、画面が `if (gate !== null) return gate;` と返す（本体は進めるときだけ組み立てる）。
 */
export function useRoomGate<Departure extends string>({
  sync,
  hasView,
  roomCode,
  returnTo,
  backLabel,
  bannerPlacement,
  hubPathFor,
  redirectTo,
}: RoomGateOptions<Departure>): ReactElement | null {
  const { gone, needsHub, departed, joined } = sync;
  useHubRedirect({ departed, needsHub, roomCode, returnTo, hubPathFor, redirectTo });

  if (gone) return <RoomGoneView />;
  if (needsHub || departed !== null) return <LoadingView />;
  // 最初の入室が成立するまで。再接続の間は本体を保つ（操作を止めるのは画面の側）
  if (!joined && !hasView) {
    return (
      <RoomJoiningView
        backHref={hubPathFor(roomCode)}
        backLabel={backLabel}
        retryNotice={sync.retryNotice}
        error={sync.error}
        notice={sync.notice}
        bannerPlacement={bannerPlacement}
      />
    );
  }
  return null;
}
