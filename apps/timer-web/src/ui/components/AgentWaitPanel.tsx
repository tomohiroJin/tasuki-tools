/**
 * エージェント待ちの区画（#938）。時計の区画の中に出し、全画面の覆いにはしない（輪・お題・共有メモは読めるまま）。
 *
 * 長い待ちの読み上げは、ここではなく画面の共通の読み上げ（`announce.ts`）が 1 回だけ行う。
 */
import React from "react";
import { formatElapsed } from "../format-time.js";
import { AGENT_WAIT_LONG_MS, AGENT_WAIT_TEXT } from "../agent-wait-view.js";
import "../../styles/agent-wait.css";

/** 時計を止める操作の説明の要素の id（押せないボタンが指す） */
export const AGENT_WAIT_FROZEN_ID = "agent-wait-frozen";

export function AgentWaitPanel({ elapsedMs }: { elapsedMs: number }) {
  const long = elapsedMs >= AGENT_WAIT_LONG_MS;
  return (
    <section className="agent-wait" aria-label={AGENT_WAIT_TEXT.label} data-long={long ? "" : undefined}>
      <p className="agent-wait-elapsed">
        <span>{AGENT_WAIT_TEXT.elapsed}</span>
        <span className="tabular agent-wait-time" role="timer" aria-live="off">
          {formatElapsed(elapsedMs)}
        </span>
      </p>
      {long && <p className="agent-wait-long">{AGENT_WAIT_TEXT.longNotice}</p>}
      <p id={AGENT_WAIT_FROZEN_ID} className="agent-wait-note">{AGENT_WAIT_TEXT.frozen}</p>
      <p className="agent-wait-note">{AGENT_WAIT_TEXT.tasksHeading}</p>
      <ul className="agent-wait-tasks">
        {AGENT_WAIT_TEXT.tasks.map((task) => (
          <li key={task} className="agent-wait-task">{task}</li>
        ))}
      </ul>
    </section>
  );
}
