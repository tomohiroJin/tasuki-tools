import { participantLabel, type RoomCall, type RosterRoom } from '@tasuki/room-core';
import { useId, useState, type CSSProperties } from 'react';
import { useCopyText, useInviteQr } from '@tasuki/invite-ui';
import { RoomCallNotice } from '@tasuki/web-kit/room';
import { handPlacements, type HandPlacement } from '../hand-rows.js';
import { DiceProp } from '../DiceProp.js';
import { OFF_HAND_TOOLS, TOOLS, toolNameOf } from '../tools.js';
import { ToolMark } from '../ToolMark.js';
import { HistoryLink } from './HistoryLink.js';
import { RoomCallPanel } from './RoomCallPanel.js';
import { RoomPassphrase } from './RoomPassphrase.js';
import { TakeawayPanel } from './TakeawayPanel.js';
import type { TakeawaySectionView } from '../hub/takeaway-markdown.js';

/**
 * 選択画面（#95 S5a・R1）。ルーム名を見出しに置き、道具・参加者・仲間を招く・合言葉の 4 つを
 * 見出しつきの領域に分けて並べる（#270・合言葉は #638）。
 *
 * **札の中身（絵・名前・一行説明・左上の一語）は変えない**（設計正本 §5.7 と、並び方を見直した §11）。既存の {@link TOOLS} をそのまま使い、
 * `href` に `?room=CODE` を付けるだけである。新しいツールを足すときに触るのは、
 * 今と同じく `src/tools.ts` の 1 ファイルになる。
 *
 * 札の並び（段の割り方）は枚数から決める（`hand-rows.ts`・#684）。札ごとの置き場所を CSS 変数と
 * 段の端の印で渡し、どの並びを使うかは幅で CSS が選ぶ。枚数ごとの決め打ちは置かない。
 */
export interface RoomChoiceProps {
  readonly code: string;
  /** 参加用 URL（組み立ては同期フックが持つ。画面は受け取って描くだけ）。 */
  readonly inviteUrl: string;
  readonly roster: RosterRoom | null;
  readonly connection: 'online' | 'reconnecting';
  /**
   * 場のお題のタイトル（無ければ null）。**説明は受け取らない**
   * （玄関はタイトルだけを出す・spec §5.5）。
   */
  readonly topicTitle: string | null;
  /** そのルームに合言葉が付いているか（名簿の印。同期フックが持つ・#638）。 */
  readonly passphraseProtected: boolean | null;
  /** 合言葉の設定の失敗の文言（無ければ null）。 */
  readonly passphraseError?: string | null;
  /** 合言葉の設定の応答を待っているか（待つ間は呼んで移るを押せない・#677）。 */
  readonly settingPassphrase?: boolean;
  /** 合言葉の設定・変更・解除（空文字で解除）。ルームに居る誰でも実行できる（#638）。 */
  onSetPassphrase(passphrase: string): void;
  /** 受け取った呼びかけ（最新の 1 つ。無ければ null・#677）。 */
  readonly roomCall?: RoomCall | null;
  /** 呼びかけの知らせを閉じる（#677）。 */
  onDismissRoomCall?(): void;
  /** 呼びかけを送って受け付けを待っているか（#677）。 */
  readonly calling?: boolean;
  /** 呼びかけの失敗の文言（無ければ null・#677）。 */
  readonly callError?: string | null;
  /** 「みんなを呼ぶ」。道具の ID を渡す（#677）。受け付けを受けて移るのは同期フックの仕事。 */
  onCall?(tool: string): void;
  /** 持ち帰りの箱（#741）。null は「まだ受け取っていない」で、区画を描かない。 */
  readonly takeaway?: readonly TakeawaySectionView[] | null;
  /** 持ち帰りの節を外す（#741）。その場で送れたら true。 */
  onRemoveTakeaway?(tool: string, slot: string): boolean;
  /** 持ち帰りの「外す」へのサーバーのエラー（区画の中で知らせる・#741）。 */
  readonly takeawayError?: { readonly message: string; readonly seq: number } | null;
}

const noop = (): void => undefined;

export function RoomChoice({ code, inviteUrl, roster, connection, topicTitle, passphraseProtected, passphraseError = null, settingPassphrase = false, onSetPassphrase, roomCall = null, onDismissRoomCall = noop, calling = false, callError = null, onCall = noop, takeaway = null, onRemoveTakeaway = () => false, takeawayError = null }: RoomChoiceProps) {
  const participants = roster?.participants ?? [];
  const copy = useCopyText(inviteUrl);
  const [showQr, setShowQr] = useState(false);
  const qr = useInviteQr(inviteUrl, showQr);
  const qrId = useId();
  const placements = handPlacements(TOOLS.length);

  return (
    <main className="ui-page landing landing-choice">
      {/* 呼びかけの知らせ（#677）。自動では移さない。「移る」「閉じる」は部品が持つ */}
      {roomCall !== null && <RoomCallNotice call={roomCall} roomCode={code} onDismiss={onDismissRoomCall} />}
      <header className="landing-hero">
        <h1 className="wordmark">Tasuki</h1>
        <div className="hub-room-summary">
          <span className="hub-label">ルーム</span>
          <p className="hub-room-code">{code}</p>
        </div>
        {connection === 'reconnecting' && (
          <p className="hub-notice ui-note" role="status">
            接続が切れました。再接続しています…
          </p>
        )}
      </header>

      <div className="hub-workspace">
        <section className="hub-tools" aria-labelledby="hub-tools-heading">
          <h2 className="hub-section-title" id="hub-tools-heading">道具を選ぶ</h2>
          <ul className="hand" aria-label="ツール">
            {TOOLS.map((tool, index) => (
              <li key={tool.href} style={placementStyle(placements[index], index)} data-row-edge={placements[index]?.edge4 ?? undefined}>
                <a
                  className="card tool-card"
                  href={`${tool.href}?room=${encodeURIComponent(code)}`}
                  data-label={tool.pip}
                >
                  <ToolMark kind={tool.mark} />
                  <span className="tool-name">{tool.name}</span>
                  <span className="tool-summary">{tool.summary}</span>
                </a>
              </li>
            ))}
          </ul>
          {/* 札に載せない道具（#725）。札の一覧（`.hand`）の外に置く。行き先は渡されたルームコードから作る（URL の値は使わない） */}
          {OFF_HAND_TOOLS.map((tool) => (
            <a key={tool.id} className="hub-prop" href={`${tool.href}?room=${encodeURIComponent(code)}`}>
              <DiceProp />
              <span className="hub-prop-text">
                <span className="hub-prop-name">{tool.name}</span>
                <span className="hub-prop-summary">{tool.summary}</span>
              </span>
            </a>
          ))}
          {topicTitle !== null && (
            <p className="hub-topic">
              <span className="hub-label">場のお題</span>
              <span className="hub-topic-title">{topicTitle}</span>
            </p>
          )}
        </section>
        <div className="hub-room">
          <section className="hub-panel ui-panel" aria-labelledby="hub-roster-heading">
            <h2 className="hub-heading" id="hub-roster-heading">参加者</h2>
            <ul className="hub-roster" aria-label="参加者">
              {participants.map((p) => (
                <li key={p.participantId} className="hub-participant" data-presence={p.presence}>
                  <span className="hub-participant-name">{participantLabel(p.displayName, p.participantId, participants)}</span>
                  {p.presence === 'offline' && <span className="hub-presence">切断中</span>}
                  {p.tools.length > 0 && (
                    <span className="hub-participant-where">{whereLabel(p.tools)}</span>
                  )}
                </li>
              ))}
            </ul>
            <RoomCallPanel connection={connection} calling={calling || settingPassphrase} error={callError} onCall={onCall} />
          </section>
          <section className="hub-panel ui-panel" aria-labelledby="hub-invite-heading">
            <h2 className="hub-heading" id="hub-invite-heading">仲間を招く</h2>
            <input className="ui-input hub-invite" readOnly value={inviteUrl} aria-label="参加用 URL" />
            <div className="hub-invite-actions ui-actions">
              {/* よく使うコピーを並びの末尾（主の位置・40rem 以上は右端）に置き、QR は左へ離す */}
              <div className="ui-actions-start">
                <button type="button" className="ui-button ui-button--secondary" aria-expanded={showQr} aria-controls={qrId} onClick={() => setShowQr(!showQr)}>
                  {showQr ? 'QR コードを閉じる' : 'QR コードを表示'}
                </button>
              </div>
              <button type="button" className="ui-button ui-button--secondary" onClick={copy.copy}>参加用 URL をコピー</button>
            </div>
            <p className="hub-invite-status ui-note" role="status">
              {copy.state === 'done' && 'コピーしました。'}
              {copy.state === 'failed' && 'コピーできません。URL を選んでコピーしてください。'}
            </p>
            <div id={qrId} hidden={!showQr} className="hub-invite-qr">
              {qr.dataUrl && <img src={qr.dataUrl} width={200} height={200} alt="参加用 URL の QR コード" />}
              {showQr && !qr.dataUrl && (
                <p className="ui-note" role="status">{qr.failed ? 'QR コードを表示できません。URL を選んでコピーしてください。' : 'QR コードを準備しています…'}</p>
              )}
            </div>
          </section>
          <RoomPassphrase protectedNow={passphraseProtected} error={passphraseError} connection={connection} busy={calling || settingPassphrase} onSet={onSetPassphrase} />
          <TakeawayPanel sections={takeaway} connection={connection} onRemove={onRemoveTakeaway} serverError={takeawayError} />
        </div>
        {/* ルームに入ったままでも端末の記録は見られる（撤去した旧入口（timer の `Setup`）の性質を保つ）。
            戻り先を持たせて、見終わったら同じルームの選択画面へ戻れるようにする。
            作業領域の末尾に置き、パネルの右端に揃える（画面の下に 1 つだけ浮かせない・#673）。 */}
        <div className="hub-foot">
          <HistoryLink roomCode={code} />
        </div>
      </div>
    </main>
  );
}

/**
 * 札 1 枚の置き場所を CSS 変数にする。段の頭でない札は変数を持たない（CSS 側の既定の `auto` で前の札の隣に置かれる）。
 * `--hand-index` は配る順（演出の遅れ）に使う。
 */
function placementStyle(placement: HandPlacement | undefined, index: number): CSSProperties {
  const style: Record<string, string> = { '--hand-index': String(index) };
  if (placement?.start2 != null) style['--hand-start-2'] = String(placement.start2);
  if (placement?.start3 != null) style['--hand-start-3'] = String(placement.start3);
  if (placement?.start4 != null) style['--hand-start-4'] = String(placement.start4);
  return style as CSSProperties;
}

/**
 * その人がいまどのツールに居るかの表示。
 *
 * **綴りの正本はサーバー**（`apps/tasuki-sync/src/application/tool-id.ts`）で、
 * 見せ方の正本は `src/tools.ts` である（設計正本 §7 の既知の地雷 4）。
 * **名前はツール ID で引く**（並び順で引くと、札を足したときにずれる・#91 PR 2）。札に載せない道具（ダイス）の名前も引く（#725）。
 * 知らない綴りはそのまま出す —— 隠すと、増えたツールが黙って消える。
 */
function whereLabel(tools: readonly string[]): string {
  const names = tools.map((id) => toolNameOf(id) ?? id);
  return `${names.join(' / ')} にいます`;
}
