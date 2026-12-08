/**
 * 横目で見る表示（ミニ表示・映す画面）の判断（#736）。
 *
 * 残り時間・いまのドライバー・次の人・状態を、セッション画面と同じ規則で 1 か所から導く。
 * 状態は色だけに頼らないよう、必ず文字の札（`stateLabel`）を持つ。
 *
 * @requirements #736
 */
import { describe, expect, it } from "vitest";
import type { ExtensionPolicy, Room } from "@tasuki/timer-core";
import { glanceOf, GLANCE_TEXT } from "../../src/ui/glance-view.js";
import { aRoomView } from "../support/room-view.js";

const NOW = 1_000_000;

interface Opts {
  running?: boolean;
  paused?: boolean;
  left?: number;
  /** 時間切れから過ぎた秒（走っている時計のアンカーを過去に置く） */
  overdue?: number;
  onBreak?: boolean;
  policy?: ExtensionPolicy["kind"];
  currentIndex?: number;
}

function roomWith(o: Opts = {}): Room {
  const running = o.running ?? !o.paused;
  const left = o.overdue !== undefined ? 0 : (o.left ?? 200);
  const anchor = o.overdue !== undefined ? NOW - o.overdue * 1000 : NOW;
  return aRoomView({
    config: { intervalMinutes: 5, extension: { kind: o.policy ?? "free", minutes: 1, perTurn: 1 } },
    memberNames: ["Alice", "Bob", "Carol"],
    session: {
      rotation: ["a", "b", "c"],
      currentIndex: o.currentIndex ?? 0,
      isPaused: o.paused === true,
      driverCounts: [0, 0, 0],
      ...(o.onBreak ? { break: { since: NOW - 30_000, suggestedAtElapsedMs: null } } : {}),
      extension: { usedThisTurn: 0, secondsThisTurn: 0, totalCount: 0, totalSeconds: 0 },
    } as Partial<Room["session"]>,
    clock: {
      running,
      intervalSeconds: 300,
      anchorServerTime: anchor,
      secondsLeftAtAnchor: left,
      ...(o.overdue !== undefined ? { overtimeSecondsAtAnchor: 0 } : {}),
    },
  });
}

describe("glanceOf: 時間切れと持ち時間の減り（#768）", () => {
  it("残りが 0 で走っていれば時間切れで、状態の札を「進行中」でなく「時間切れ」にする（急ぎの判定は変えない）", () => {
    const g = glanceOf(roomWith({ left: 0 }), NOW, 0);
    expect(g.timeUp).toBe(true);
    expect(g.urgent).toBe(true);
    expect(g.state).toBe("running");
    expect(g.stateLabel).toBe(GLANCE_TEXT.timeUp);
    expect(g.stateLabel).not.toBe(GLANCE_TEXT.running);
  });

  it("時間切れのときは補助の印（残りわずか）を出さない（状態の札が 1 つで、「進行中」「残りわずか」と並べて矛盾して見えない）", () => {
    const g = glanceOf(roomWith({ left: 0 }), NOW, 0);
    expect(g.urgentLabel).toBeNull();
    expect([g.stateLabel, g.urgentLabel].filter((l) => l !== null)).toEqual([GLANCE_TEXT.timeUp]);
  });

  it("残りが 1 秒なら時間切れではなく、状態の札は「進行中」で、補助の印は「残りわずか」", () => {
    const g = glanceOf(roomWith({ left: 1 }), NOW, 0);
    expect(g.timeUp).toBe(false);
    expect(g.stateLabel).toBe(GLANCE_TEXT.running);
    expect(g.urgentLabel).toBe(GLANCE_TEXT.urgent);
  });

  it("「交代を待つ」で時間が切れたら、時間切れの札は出さず交代待ちにする（過ぎた時間が主役）", () => {
    const g = glanceOf(roomWith({ policy: "wait", overdue: 30 }), NOW, 0);
    expect(g.state).toBe("waiting-switch");
    expect(g.timeUp).toBe(false);
    expect(g.urgentLabel).toBeNull();
  });

  it("一時停止中は、残りが 0 でも時間切れにしない", () => {
    const g = glanceOf(roomWith({ paused: true, left: 0 }), NOW, 0);
    expect(g.timeUp).toBe(false);
    expect(g.urgentLabel).toBeNull();
  });

  it("持ち時間の減りは、残りの割合（0〜1）で持つ（5 分のうち 3 分 45 秒残りなら 0.75）", () => {
    expect(glanceOf(roomWith({ left: 225 }), NOW, 0).remainingRatio).toBeCloseTo(0.75, 5);
    expect(glanceOf(roomWith({ left: 300 }), NOW, 0).remainingRatio).toBeCloseTo(1, 5);
  });

  it("持ち時間の減りは 0〜1 に収める（時間切れ・交代待ちは 0）", () => {
    expect(glanceOf(roomWith({ left: 0 }), NOW, 0).remainingRatio).toBe(0);
    expect(glanceOf(roomWith({ policy: "wait", overdue: 65 }), NOW, 0).remainingRatio).toBe(0);
  });

  it("一時停止中は、止めた残りの割合を出す", () => {
    expect(glanceOf(roomWith({ paused: true, left: 150 }), NOW + 60_000, 0).remainingRatio).toBeCloseTo(0.5, 5);
  });
});

describe("glanceOf", () => {
  it("走っている間は、残り時間・いまのドライバー・次の人・進行中を出す", () => {
    const g = glanceOf(roomWith({ left: 125 }), NOW, 0);
    expect(g.remainingText).toBe("02:05");
    expect(g.driver).toBe("Alice");
    expect(g.next).toBe("Bob");
    expect(g.state).toBe("running");
    expect(g.stateLabel).toBe(GLANCE_TEXT.running);
    expect(g.urgent).toBe(false);
  });

  it("時刻の差（clockOffset）を足して残りを引く", () => {
    const g = glanceOf(roomWith({ left: 125 }), NOW, 5_000);
    expect(g.remainingText).toBe("02:00");
  });

  it("次の人はサーバーが決めた nextIndex で引く（輪の隣ではない）", () => {
    const room = roomWith({ currentIndex: 0 });
    const g = glanceOf({ ...room, session: { ...room.session, nextIndex: 2 } }, NOW, 0);
    expect(g.next).toBe("Carol");
  });

  it("残りが 10 秒以下で走っていれば急ぎで、急ぎの札（文字）を持つ", () => {
    const g = glanceOf(roomWith({ left: 10 }), NOW, 0);
    expect(g.urgent).toBe(true);
    expect(g.urgentLabel).toBe(GLANCE_TEXT.urgent);
  });

  it("残りが 11 秒なら急ぎではなく、急ぎの札も無い", () => {
    const g = glanceOf(roomWith({ left: 11 }), NOW, 0);
    expect(g.urgent).toBe(false);
    expect(g.urgentLabel).toBeNull();
  });

  it("一時停止中は一時停止の札を出し、止めた残りを出す。急ぎにはしない", () => {
    const g = glanceOf(roomWith({ paused: true, left: 5 }), NOW + 60_000, 0);
    expect(g.state).toBe("paused");
    expect(g.stateLabel).toBe(GLANCE_TEXT.paused);
    expect(g.remainingText).toBe("00:05");
    expect(g.urgent).toBe(false);
  });

  it("休憩中は休憩の札を出す（一時停止より先に見る）", () => {
    const g = glanceOf(roomWith({ onBreak: true, paused: true }), NOW, 0);
    expect(g.state).toBe("break");
    expect(g.stateLabel).toBe(GLANCE_TEXT.onBreak);
  });

  it("「交代を待つ」で時間が切れたら、交代待ちの札と過ぎた時間を出す", () => {
    const g = glanceOf(roomWith({ policy: "wait", overdue: 65 }), NOW, 0);
    expect(g.state).toBe("waiting-switch");
    expect(g.stateLabel).toBe(GLANCE_TEXT.waitingSwitch);
    expect(g.overtimeText).toBe("+1:05");
    expect(g.remainingText).toBe("00:00");
  });

  it("交代待ちでないときは、過ぎた時間を持たない", () => {
    expect(glanceOf(roomWith({ left: 30 }), NOW, 0).overtimeText).toBeNull();
  });

  it("時計が止まっていて一時停止でも休憩でもないときは、止まっている札を出す", () => {
    const g = glanceOf(roomWith({ running: false }), NOW, 0);
    expect(g.state).toBe("stopped");
    expect(g.stateLabel).toBe(GLANCE_TEXT.stopped);
  });

  it("次に交代できる人がいなければ、次の人は「—」", () => {
    const room = roomWith();
    const g = glanceOf({ ...room, session: { ...room.session, nextIndex: null } }, NOW, 0);
    expect(g.next).toBe("—");
  });

  it("状態の札は、どれも空でなく、互いに違う", () => {
    const labels = [GLANCE_TEXT.running, GLANCE_TEXT.paused, GLANCE_TEXT.onBreak, GLANCE_TEXT.waitingSwitch, GLANCE_TEXT.stopped];
    expect(labels.every((l) => l.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
  });
});
