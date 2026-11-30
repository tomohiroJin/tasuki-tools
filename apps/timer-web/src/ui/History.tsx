/**
 * 履歴ビュー（端末ローカル記録の可視化）
 * v2.3 #5: 完了記録は IndexedDB に保存されているが閲覧画面が無かった。
 * loadRecords で端末ローカルの完成記録を読み込み、一覧表示・コピー・個別削除を提供する。
 * 記録は端末ローカル（IndexedDB）に閉じるので、誰でも自分の端末の記録を見られる。
 */

import React, { useEffect, useRef, useState } from "react";
import { History as HistoryIcon, Trash2, ArrowLeft } from "lucide-react";
import type { CompletionRecord } from "@tasuki/timer-core";
import { Card, SectionHeader } from "./primitives.js";
import { EmptyHint } from "./components/EmptyHint.js";
import { ConfirmDialog } from "./components/ConfirmDialog.js";
import { RecordMarkdownCopy } from "./components/RecordMarkdownCopy.js";
import { loadRecords, deleteRecord, clearRecords } from "../records/indexeddb.js";
import { formatDuration, NO_TOPIC_LABEL } from "../records/record-markdown.js";

interface HistoryProps {
  /**
   * 一覧から戻る。呼び出し元が行き先を決めて渡す（#95 S5c）。
   *
   * **行き先は URL が運ぶ。** 玄関から開いたなら `/`、選択画面から開いたなら
   * `/?room=CODE` へ戻す（`ui/entry.ts` の `backTo`）。旧入口（`Setup`）から
   * 内部の mode 切り替えで開く経路は R9 で撤去した。
   */
  onBack: () => void;
}

/** 完了日時（epoch ms）を日本語ロケールで整形する。 */
function formatCompletedAt(epochMs: number): string {
  return new Date(epochMs).toLocaleString("ja-JP");
}

export function History({ onBack }: HistoryProps) {
  const [records, setRecords] = useState<CompletionRecord[]>([]);
  // 初回読み込み中は簡易表示を出す（空状態と読み込み中を取り違えないため）。
  const [loading, setLoading] = useState(true);
  // 「すべて消す」の確かめ（押してすぐ消さない）と、消すのに失敗したときの知らせ（#671）。
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearFailed, setClearFailed] = useState(false);
  // 消したことを読み上げで知らせ、消えた「すべて消す」の代わりにフォーカスを見出しへ移す。
  const [cleared, setCleared] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    // indexeddb は副作用の境界。テストでは vi.mock で差し替えられる（実 DB に触れない）。
    loadRecords()
      .then((loaded) => {
        if (!active) return;
        // 新しい順（completedAt 降順）に並べる。loadRecords は completedAt 昇順で返すため反転する。
        setRecords([...loaded].sort((a, b) => b.completedAt - a.completedAt));
      })
      .catch((e) => {
        console.error("記録の読み込みに失敗しました:", e); // log-hygiene:allow ブラウザの devtools 向け
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  /** 記録を削除する。永続削除後に一覧から楽観的に取り除く。 */
  const handleDelete = (id: string) => {
    deleteRecord(id)
      .then(() => {
        setRecords((prev) => prev.filter((r) => r.id !== id));
      })
      .catch((e) => {
        console.error("記録の削除に失敗しました:", e); // log-hygiene:allow ブラウザの devtools 向け
      });
  };

  /** この端末の記録をすべて消す。永続削除に成功してから一覧を空にする（失敗したら一覧は残す）。 */
  const handleClearAll = () => {
    clearRecords()
      .then(() => {
        setRecords([]);
        setConfirmingClear(false);
        setClearFailed(false);
        setCleared(true);
      })
      .catch((e) => {
        console.error("記録の全削除に失敗しました:", e); // log-hygiene:allow ブラウザの devtools 向け
        setConfirmingClear(false);
        setClearFailed(true);
      });
  };

  // 押した元のボタンが消えるので、フォーカスを見出しへ移す（body に落とさない）
  useEffect(() => {
    if (!cleared) return;
    const heading = rootRef.current?.querySelector("h2");
    if (heading instanceof HTMLElement) {
      heading.tabIndex = -1;
      heading.focus();
    }
  }, [cleared]);

  return (
    <div className="history" ref={rootRef}>
      <Card className="ui-stack meter-panel-stack">
        <SectionHeader
          icon={HistoryIcon}
          title="完了記録の履歴"
          right={
            <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={onBack}>
              <span className="history-back">
                <ArrowLeft className="history-icon" aria-hidden="true" />
                戻る
              </span>
            </button>
          }
        />

        {cleared && (
          <p className="ui-note" role="status">
            記録をすべて消しました。
          </p>
        )}
        {loading ? (
          <p className="history-loading">読み込み中...</p>
        ) : records.length === 0 ? (
          <EmptyHint>
            まだ記録がありません。セッションを完了すると、この端末に記録が残ります。
          </EmptyHint>
        ) : (
          <>
          <div className="ui-actions history-clear">
            <button
              type="button"
              className="ui-button ui-button--danger ui-button--sm"
              onClick={() => {
                setClearFailed(false);
                setConfirmingClear(true);
              }}
            >
              すべて消す
            </button>
          </div>
          <ConfirmDialog
            open={confirmingClear}
            title="この端末の記録をすべて消しますか"
            description="元に戻せません。"
            confirmLabel="はい、すべて消す"
            cancelLabel="やめる"
            onConfirm={handleClearAll}
            onCancel={() => setConfirmingClear(false)}
          />
          {clearFailed && (
            <p className="ui-note ui-note--error" role="alert">
              記録を消せませんでした。もう一度お試しください。
            </p>
          )}
          <ul className="history-list" aria-label="完了記録の一覧">
            {records.map((record) => (
              <li key={record.id}>
                <Card>
                  <div className="history-record-head">
                    <div className="history-record-main">
                      <p className="history-record-title">
                        {record.topicTitle ?? NO_TOPIC_LABEL}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(record.id)}
                      // **完了日時を名前に入れる**（E23）。タイトルだけだと、お題なしの記録や同じお題の記録が
                      // 並んだとき、支援技術から削除ボタンを区別できない。
                      aria-label={`${formatCompletedAt(record.completedAt)} に完了した「${record.topicTitle ?? NO_TOPIC_LABEL}」の記録を削除`}
                      className="ui-button ui-button--danger ui-button--sm history-delete"
                    >
                      <span className="history-delete-label">
                        <Trash2 className="history-icon" aria-hidden="true" />
                        削除
                      </span>
                    </button>
                  </div>

                  <dl className="history-facts">
                    <div>
                      <dt className="instrument-label">所要時間</dt>
                      <dd className="tabular">
                        {formatDuration(record.elapsedSeconds)}
                      </dd>
                    </div>
                    <div>
                      <dt className="instrument-label">交代回数</dt>
                      <dd className="tabular">{record.totalSwitches}回</dd>
                    </div>
                    <div>
                      <dt className="instrument-label">メンバー</dt>
                      <dd className="tabular">{record.members.length}人</dd>
                    </div>
                    {record.rounds !== undefined && (
                      <div>
                        <dt className="instrument-label">周回数</dt>
                        <dd className="tabular">{record.rounds}周</dd>
                      </div>
                    )}
                    {record.members.length > 0 && (
                      <div className="history-fact-wide">
                        <dt className="instrument-label">{record.driverCounts?.length === record.members.length ? "ドライバー別の回数" : "メンバー名"}</dt>
                        <dd className="tabular">
                          {record.members
                            .map((name, index) => {
                              // 両方の長さが等しいときだけ回数を付ける（短い記録に回数の無い名前を混ぜない）
                              const count = record.driverCounts?.length === record.members.length ? record.driverCounts[index] : undefined;
                              return count === undefined ? name : `${name} ${count}回`;
                            })
                            .join("・")}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt className="instrument-label">日時</dt>
                      <dd className="history-fact-muted">
                        {formatCompletedAt(record.completedAt)}
                      </dd>
                    </div>
                  </dl>
                  <div className="ui-actions history-record-actions">
                    <RecordMarkdownCopy
                      record={record}
                      recordLabel={`${formatCompletedAt(record.completedAt)} に完了した「${record.topicTitle ?? NO_TOPIC_LABEL}」の記録`}
                    />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          </>
        )}
      </Card>
    </div>
  );
}
