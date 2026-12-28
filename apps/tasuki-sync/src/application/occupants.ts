/**
 * 在室者（名簿の参加者＋輪の上の代理）と、ローテーションの表示名（#95 S4a）。
 *
 * 名簿（room-core）と timer の状態（timer-core）の両方を読む。wire の写しは `timer-snapshot-dto.ts` が持つ。
 */
import { presenceOf, type ConnId, type Room as MembershipRoom } from "@tasuki/room-core";
import type { RotationEntry, TimerState } from "@tasuki/timer-core";

/** ローテーション上の代理の席だけを取り出す。 */
type ProxyEntry = Extract<RotationEntry, { kind: "proxy" }>;

export function proxyEntries(timer: TimerState): ProxyEntry[] {
  return timer.session.rotation.filter((e): e is ProxyEntry => e.kind === "proxy");
}

/** ローテーション順の表示名。member は名簿から、proxy はラベルから解決する。 */
export function rotationDisplayNames(membership: MembershipRoom, timer: TimerState): string[] {
  const names = new Map(membership.participants.map((p) => [p.id, p.displayName]));
  return timer.session.rotation.map((e) =>
    e.kind === "proxy" ? e.label : (names.get(e.participantId) ?? ""),
  );
}

/**
 * このルームで「名乗っている人」の一覧（名簿の参加者＋輪の上の代理）。
 *
 * S4a 以前は `Room.participants` が両方を含んでいたので、表示名の重複判定・在室者の
 * 数え上げ・指名の対象解決はすべてそこを見ていた。名簿から代理を抜いた以上、
 * **その 3 つは名簿だけを見てはならない**（見ると代理が消えて挙動が変わる）。
 *
 * 戻り値のキー名（`participantId`）は `@tasuki/room-core` の `conflictsWithExisting`
 * が要求する形に合わせてある（名簿の `Participant` は `id`）。
 */
export interface Occupant {
  participantId: string;
  displayName: string;
  /** Web 非接続の代理か（wire の `isPlaceholder` と同じ意味） */
  isPlaceholder: boolean;
  /** 在席（代理は常に offline。対面で居るがブラウザは繋いでいない） */
  presence: "online" | "idle" | "offline";
  /**
   * その人が持っている接続（#95 S4b）。**1 本ではない。**
   *
   * 退出の通知はここに載っている**すべての接続へ送る** —— 選択画面とツールを別タブで
   * 開いている人を片方のタブだけ追い出すと、残ったタブは存在しないルームの画面を
   * 映したままになる。代理は接続を持たないので常に空である。
   */
  connIds: ConnId[];
}

export function occupants(membership: MembershipRoom, timer: TimerState): Occupant[] {
  return [
    ...membership.participants.map((p) => ({
      participantId: p.id,
      displayName: p.displayName,
      isPlaceholder: false,
      presence: presenceOf(p),
      connIds: [...p.connections.keys()],
    })),
    ...proxyEntries(timer).map((e) => ({
      participantId: e.id,
      displayName: e.label,
      isPlaceholder: true,
      presence: "offline" as const,
      connIds: [],
    })),
  ];
}
