import { MAX_ROOM_NOTE_LENGTH, participantLabel, type RoomCall, type RosterRoom } from '@tasuki/room-core';
import { useId, useState } from 'react';
import { useCopyText, useInviteQr } from '@tasuki/invite-ui';
import { RoomCallNotice, useRoomNotePanel, type RoomNotePort } from '@tasuki/web-kit/room';
import { presenceCounts } from '../table/presence.js';
import { tableLayout } from '../table/table-layout.js';
import { TableZones } from '../table/TableZones.js';
import { OFF_HAND_TOOLS, TOOLS, toolNameOf } from '../tools.js';
import { HistoryLink } from './HistoryLink.js';
import { RoomCallPanel } from './RoomCallPanel.js';
import { RoomPassphrase } from './RoomPassphrase.js';
import { TakeawayTray } from './TakeawayTray.js';
import type { TakeawaySectionView } from '../hub/takeaway-markdown.js';

/**
 * 選択画面（#95 S5a・R1）。ルーム名を見出しに置き、道具・参加者・仲間を招く・合言葉の 4 つを
 * 見出しつきの領域に分けて並べる（#270・合言葉は #638）。
 *
 * **札の中身（絵・名前・一行説明・左上の一語）は変えない**（設計正本 §5.7 と、並び方を見直した §11）。既存の {@link TOOLS} をそのまま使い、
 * `href` に `?room=CODE` を付けるだけである。新しいツールを足すときに触るのは、
 * 今と同じく `src/tools.ts` の 1 ファイルになる。
 *
 * 道具は会の場面の区画に分けて並べる（`table/`・#739）。区画の割り当ては `tools.ts` の `zone` で、区画の並べ方（段・列）は CSS が
 * 幅で決める（`table/table.css`）。枚数ごとの決め打ちは置かない。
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
  /** 持ち帰りのページを開く（#766。履歴へ積んで画面を替える）。 */
  onOpenTakeaway?(): void;
  /** 「いまどこ」の一行メモ（#941）の口。省略は「まだ分からない」で何も描かない。 */
  readonly roomNote?: RoomNotePort;
}

const noop = (): void => undefined;

const NO_ROOM_NOTE: RoomNotePort = { note: null, remoteChange: null, status: 'idle', save: noop, clearStatus: noop };

export function RoomChoice({ code, inviteUrl, roster, connection, topicTitle, passphraseProtected, passphraseError = null, settingPassphrase = false, onSetPassphrase, roomCall = null, onDismissRoomCall = noop, calling = false, callError = null, onCall = noop, takeaway = null, onOpenTakeaway = noop, roomNote = NO_ROOM_NOTE }: RoomChoiceProps) {
  // 途中から入った人に最初に見せる（#941）。本文は見出しのすぐ下・道具の札より前、書くボタンは見出しの行の中。
  const note = useRoomNotePanel(roomNote, { maxLength: MAX_ROOM_NOTE_LENGTH });
  const participants = roster?.participants ?? [];
  const copy = useCopyText(inviteUrl);
  const [showQr, setShowQr] = useState(false);
  const qr = useInviteQr(inviteUrl, showQr);
  const qrId = useId();
  const layout = tableLayout(TOOLS, OFF_HAND_TOOLS);
  const presence = presenceCounts(roster);

  return (
    <main className="ui-page landing landing-choice">
      {/* 呼びかけの知らせ（#677）。自動では移さない。「移る」「閉じる」は部品が持つ */}
      {roomCall !== null && <RoomCallNotice call={roomCall} roomCode={code} onDismiss={onDismissRoomCall} />}
      <header className="landing-hero">
        <h1 className="wordmark">Tasuki</h1>
        <div className="hub-room-summary">
          <span className="hub-label">ルーム</span>
          <p className="hub-room-code">{code}</p>
          {note.starter}
        </div>
        {connection === 'reconnecting' && (
          <p className="hub-notice ui-note" role="status">
            接続が切れました。再接続しています…
          </p>
        )}
      </header>
      {note.body}
      {note.announcer}

      <div className="hub-workspace">
        <section className="hub-tools felt-table" aria-labelledby="hub-tools-heading">
          <h2 className="hub-section-title" id="hub-tools-heading">道具を選ぶ</h2>
          <TableZones
            code={code}
            zones={layout.zones}
            presence={presence}
            foot={takeaway === null ? null : { zone: 'record', node: <TakeawayTray code={code} count={takeaway.length} onOpen={onOpenTakeaway} /> }}
          />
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
          <div className="hub-room-side">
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
          </div>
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
