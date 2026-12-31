/**
 * エージェント待ち（#938）の、横目で見る表示・記録・書体。
 */

import { describe, it, expect } from "vitest";
import { baseFaces } from "@tasuki/test-css/font-base";
import type { CompletionRecord } from "@tasuki/timer-core";
import { glanceOf, GLANCE_TEXT } from "../../src/ui/glance-view.js";
import { AGENT_WAIT_TEXT } from "../../src/ui/agent-wait-view.js";
import { DISPLAY_TEXT } from "../../src/ui/display-text.js";
import { agentWaitLine, formatRecordMarkdown } from "../../src/records/record-markdown.js";
import { normalizeStoredRecord } from "../../src/records/stored-record.js";
import { aRoomView } from "../support/room-view.js";

const NOW = 1_000_000_000;

const waitingRoom = aRoomView({
  phase: "session",
  session: { agentWait: { since: NOW - 75_000, count: 0, totalMs: 0 } },
  clock: { running: false, secondsLeftAtAnchor: 5 },
});

const record: CompletionRecord = {
  id: "r1",
  topicTitle: null,
  elapsedSeconds: 300,
  members: ["A"],
  totalSwitches: 0,
  completedAt: 1,
  agentWait: { count: 2, totalSeconds: 200 },
};

describe("横目で見る表示", () => {
  it("待ちの間は「エージェント待ち」と経過を出し、残りわずかは出さない", () => {
    const g = glanceOf(waitingRoom, NOW, 0);
    expect(g.state).toBe("agent-wait");
    expect(g.stateLabel).toBe(GLANCE_TEXT.agentWait);
    expect(g.agentWaitText).toBe("01:15");
    expect(g.urgentLabel).toBeNull();
  });

  it("経過は端末の時計のずれを直して数える", () => {
    expect(glanceOf(waitingRoom, NOW - 10_000, 10_000).agentWaitText).toBe("01:15");
  });
});

describe("記録", () => {
  it("回数と合計の 1 行を Markdown に載せる", () => {
    expect(agentWaitLine(record)).toBe("エージェント待ち：2回（合計3分20秒）");
    expect(formatRecordMarkdown(record)).toContain("- エージェント待ち：2回（合計3分20秒）\n");
  });

  it("項目の無い記録には行を足さない", () => {
    const { agentWait: _, ...old } = record;
    expect(agentWaitLine(old)).toBeNull();
    expect(formatRecordMarkdown(old)).not.toContain("エージェント待ち");
  });

  it("端末に保存した記録から読み戻し、形の合わない項目だけを落とす", () => {
    expect(normalizeStoredRecord(record)?.agentWait).toEqual({ count: 2, totalSeconds: 200 });
    for (const agentWait of [{ count: -1, totalSeconds: 1 }, { count: 1 }, "x", { count: 0, totalSeconds: 0 }]) {
      const read = normalizeStoredRecord({ ...record, agentWait });
      expect(read).not.toBeNull();
      expect(read).not.toHaveProperty("agentWait");
    }
  });
});

describe("エージェント待ちの文言は書体の常用の層に収まる", () => {
  it("外れる字が無い", () => {
    const texts = [
      ...Object.values(AGENT_WAIT_TEXT).flatMap((v) => (typeof v === "function" ? [v("Alice")] : v)),
      GLANCE_TEXT.agentWait,
      DISPLAY_TEXT.agentWait,
      agentWaitLine(record)!,
    ];
    const faces = [...baseFaces()];
    expect(faces.length).toBe(3);
    const outside = new Set<string>();
    for (const [, ranges] of faces) {
      for (const ch of texts.join("")) {
        const cp = ch.codePointAt(0) ?? 0;
        if (cp > 0x7e && !ranges.some(([a, b]) => cp >= a && cp <= b)) outside.add(ch);
      }
    }
    expect([...outside]).toEqual([]);
  });
});
