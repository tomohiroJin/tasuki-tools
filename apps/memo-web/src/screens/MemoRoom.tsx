/**
 * メモのルームの画面（#956・設計 §5）。
 *
 * 上から、共通の見出し・面・入力欄。面の中は**一覧と受け皿の 2 つだけ**で、知らせはすべて受け皿に入れる。
 * 受け皿は面の半分までで、超えたら中で送る（`index.css`）。**知らせで入力欄の位置を動かさず、一覧も消さない。**
 *
 * ここで名前は聞かない（名乗りは玄関に 1 つだけ・`docs/adr/0018`）。
 */
import { useLayoutEffect, useRef, useState } from 'react';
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
import { shown, type Unsent } from '../unsent';

const EMPTY_DRAFT: Draft = { keyword: '', body: '' };

export function MemoRoom({ roomCode }: { roomCode: string }) {
  const sync = useMemoSync(roomCode);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  /** 送る前の判定で断った理由（断るたびに作り直し、同じ文でも新しい理由として扱う） */
  const [problem, setProblem] = useState<{ readonly text: string } | null>(null);
  const keywordRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);

  // 新しい理由は受け皿の先頭に出る。下へ送ってあっても見えるように戻す（フォーカスは動かさない）
  useLayoutEffect(() => {
    if (problem !== null && trayRef.current !== null) trayRef.current.scrollTop = 0;
  }, [problem]);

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
  const writing = draft.keyword !== '' || draft.body !== '';

  const change = (next: Draft): void => {
    setDraft(next);
    setProblem(null);
  };

  const submit = (): boolean => {
    // 切れている間は送らない（字は欄に残る）。理由は接続の告知か、入り直しの知らせが出している
    if (!sync.joined) return false;
    const checked = checkMemo(items.length, draft.keyword, draft.body);
    if (checked.isErr()) {
      setProblem({ text: memoErrorMessageFor(checked.error.code) });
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
    <main className="ui-page memo-page">
      <RoomHeader title={PAGE_HEADING} backHref={hubPathFor(roomCode)} roomCode={roomCode} inviteUrl={sync.inviteUrl} />
      <div className="memo-stage">
        <MemoList items={items} />
        {/* 中身が無ければ出さない（`:empty`）。順は、送る前の理由 → 接続 → 失敗 → 呼びかけ → 残った 1 件 */}
        <div className="memo-tray" ref={trayRef}>
          {problem !== null && (
            <p className="ui-note ui-note--error memo-note memo-problem" role="alert">
              {problem.text}
            </p>
          )}
          <ConnectionBanner kind={sync.notice} />
          {sync.retryNotice && (
            <p className="ui-note memo-note memo-retry" role="status">
              {sync.retryNotice}
            </p>
          )}
          {sync.error && (
            <p className="ui-note ui-note--error memo-note memo-failure" role="alert">
              {sync.error}
              <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={sync.clearError}>
                {CLOSE_BUTTON}
              </button>
            </p>
          )}
          {sync.call !== null && <RoomCallNotice call={sync.call} roomCode={roomCode} onDismiss={sync.dismissCall} />}
          <UnsentList
            items={shown(sync.unsent)}
            blocked={writing}
            onRestore={restore}
            onDiscard={sync.discard}
            onNoNext={() => keywordRef.current?.focus()}
          />
        </div>
      </div>
      <Composer draft={draft} onChange={change} onSubmit={submit} canSend={sync.joined} keywordRef={keywordRef} bodyRef={bodyRef} />
      <Announcer items={sync.items} ownIds={sync.ownIds} />
    </main>
  );
}
