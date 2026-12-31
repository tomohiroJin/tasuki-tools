/**
 * メモのルームの画面（#956・設計 §5）。
 *
 * 上から、共通の見出し・一覧の面（告知・失敗・一覧・残った 1 件）・入力欄。**ほかの人の操作と知らせで入力欄の位置を動かさない**
 * ように、告知や残った 1 件は一覧の面の中に出し、一覧のほうが縮む（`index.css`）。
 *
 * ここで名前は聞かない（名乗りは玄関に 1 つだけ・`docs/adr/0018`）。
 */
import { useRef, useState } from 'react';
import { ROOM_HEADER_TEXT, RoomHeader } from '@tasuki/invite-ui';
import { ConnectionBanner, RoomCallNotice, useRoomGate } from '@tasuki/web-kit/room';
import { checkMemo, memoErrorMessageFor } from '@tasuki/memo-core';
import { Announcer } from '../components/Announcer';
import { Composer, type Draft } from '../components/Composer';
import { MemoList } from '../components/MemoList';
import { UnsentList } from '../components/UnsentList';
import { CLOSE_BUTTON, PAGE_HEADING } from '../copy';
import { useMemoSync } from '../hooks/use-memo-sync';
import { hubPathFor, redirectTo } from '../router';
import type { Unsent } from '../unsent';

const EMPTY_DRAFT: Draft = { keyword: '', body: '' };

export function MemoRoom({ roomCode }: { roomCode: string }) {
  const sync = useMemoSync(roomCode);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  /** 送る前の判定で断った理由 */
  const [problem, setProblem] = useState<string | null>(null);
  const keywordRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const gate = useRoomGate({
    sync,
    hasView: sync.items !== null,
    roomCode,
    returnTo: 'memo',
    backLabel: ROOM_HEADER_TEXT.back,
    bannerPlacement: 'after-header',
    hubPathFor,
    redirectTo,
  });

  if (gate !== null) return gate;

  const items = sync.items ?? [];
  const failed = sync.unsent.filter((u) => u.failure !== null);
  const writing = draft.keyword !== '' || draft.body !== '';

  const change = (next: Draft): void => {
    setDraft(next);
    setProblem(null);
  };

  const submit = (): boolean => {
    // 切れている間は送らない（字は欄に残る）。理由は接続の告知が出している
    if (!sync.joined) return false;
    const checked = checkMemo(items.length, draft.keyword, draft.body);
    if (checked.isErr()) {
      setProblem(memoErrorMessageFor(checked.error.code));
      return false;
    }
    sync.add(checked.value.keyword, checked.value.body);
    change(EMPTY_DRAFT);
    return true;
  };

  const restore = (item: Unsent): void => {
    change({ keyword: item.keyword, body: item.body });
    sync.discard(item.seq);
    keywordRef.current?.focus();
  };

  return (
    <main className="ui-page ui-page--prose memo-page">
      <RoomHeader title={PAGE_HEADING} backHref={hubPathFor(roomCode)} roomCode={roomCode} inviteUrl={sync.inviteUrl} />
      <div className="memo-stage">
        <ConnectionBanner kind={sync.notice} />
        {sync.call !== null && <RoomCallNotice call={sync.call} roomCode={roomCode} onDismiss={sync.dismissCall} />}
        {sync.error && (
          <p className="ui-note ui-note--error" role="alert">
            {sync.error}
            <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={sync.clearError}>
              {CLOSE_BUTTON}
            </button>
          </p>
        )}
        <MemoList items={items} />
        <UnsentList items={failed} blocked={writing} onRestore={restore} onDiscard={sync.discard} />
        {problem !== null && (
          <p className="ui-note ui-note--error" role="alert">
            {problem}
          </p>
        )}
      </div>
      <Composer draft={draft} onChange={change} onSubmit={submit} canSend={sync.joined} keywordRef={keywordRef} bodyRef={bodyRef} />
      <Announcer items={sync.items} myName={sync.myName} />
    </main>
  );
}
