/**
 * LP に並べるツール。
 *
 * href は**公開パス**で、変える場所はここ 1 箇所。
 * ただし公開パスは web 側だけでは決まらない。ツールを足す・移すときは
 * `vite.config.ts` の `base`・`deploy/<app>/app.env` の `PUBLIC_PATH`・
 * Caddy 断片を必ず揃える（1 つでも取り残すと白画面か 404 になる）。
 */
import type { ZoneId } from "./table/zones.js";

/** 札 1 枚の形。`TOOLS` の要素がこれを満たすことを `satisfies` で確かめる。 */
interface ToolSpec {
  /**
   * ツール ID。**綴りの正本は同期サーバー**（`apps/tasuki-sync/src/application/tool-id.ts`）で、
   * 名簿の `tools` に載る値と同じ。在席の表示（`RoomChoice.tsx`）はこれで名前を引く
   * —— 並び順で引くと、札を足したときに名前がずれる（#91 PR 2 で直した）。
   */
  readonly id: string;
  /** 札の左上に出る一語。そのツールが扱うもの。 */
  readonly pip: string;
  /** ツール名（札の下端） */
  readonly name: string;
  /** 何をする道具かを 1 行で */
  readonly summary: string;
  /** 公開パス */
  readonly href: string;
  /** 置く区画（#739）。1 つの道具は 1 つの区画にだけ置く。書き忘れると型検査で落ちる。 */
  readonly zone: ZoneId;
  /** 札の中央に出る意匠 */
  readonly mark: "ring" | "spade" | "flag" | "wheel" | "watch" | "cards" | "bars" | "ballot" | "ladder" | "note";
  /**
   * 端末に残った記録を見る画面の `?view=` の値（#671）。記録を持たない道具（poker・topic・vote・amida・memo）は持たない。
   * 玄関の「記録を見る」が、持つ道具の道を `TOOLS` の順に並べる。**玄関は記録を読まない**（件数も出さない）。
   * #677 から、道具の名前と公開パスは `packages/web-kit/src/room/tool-destinations.ts` にも写しがある。道は玄関だけの項目なのでここに置く。
   */
  readonly recordsView?: "history" | "saved";
}

export const TOOLS = [
  {
    id: "timer",
    pip: "交代",
    name: "TDD Mob Pro Timer",
    summary: "ドライバーの交代を計る",
    href: "/timer/",
    zone: "run",
    mark: "ring",
    recordsView: "history",
  },
  {
    id: "poker",
    pip: "見積",
    name: "Planning Poker",
    summary: "見積もりを揃える",
    href: "/poker/",
    zone: "decide",
    mark: "spade",
  },
  {
    id: "roulette",
    pip: "進行",
    name: "Facilitator Roulette",
    summary: "その場で進行役を決める",
    href: "/roulette/",
    zone: "start",
    mark: "wheel",
    recordsView: "history",
  },
  {
    id: "topic",
    pip: "お題",
    name: "Topic Board",
    summary: "お題を用意して全員に見せる",
    href: "/topic/",
    zone: "run",
    mark: "flag",
  },
  {
    id: "agenda",
    pip: "予定",
    name: "Agenda Timer",
    summary: "ステップを順に計って進める",
    href: "/agenda/",
    zone: "run",
    mark: "watch",
    recordsView: "history",
  },
  {
    id: "checkin",
    pip: "始終",
    name: "Check-in Cards",
    summary: "始めと終わりに札を出し合う",
    href: "/checkin/",
    zone: "start",
    mark: "cards",
    recordsView: "history",
  },
  {
    id: "track",
    pip: "内訳",
    name: "Uchiwake",
    summary: "何に何分使ったかを記録する",
    href: "/track/",
    zone: "record",
    mark: "bars",
    recordsView: "saved",
  },
  {
    // 8 枚目（#573）。投票は揮発で、端末にも残さないので recordsView を持たない（設計 §2・§3 の 7）。
    // 説明は 12 字（「立」が書体の base 層に無く、15 字の言い換えは 1 行に収まらなかった。計画の補遺）。
    // 区画はその場で決める場面なので「決める」（poker・dice と同じ）。
    id: "vote",
    pip: "投票",
    name: "Quick Vote",
    summary: "その場の問いに票を集める",
    href: "/vote/",
    zone: "decide",
    mark: "ballot",
  },
  {
    id: "amida",
    pip: "役割",
    name: "Amida",
    // 「係」「当」は書体の base 層に無い（tests/tools-copy-fits-font-base.test.ts）。「役目」「役割」で言い換える
    summary: "進行役や役目を一度に割り振る",
    href: "/amida/",
    zone: "decide",
    mark: "ladder",
  },
  {
    // メモは揮発で、端末にも残さないので recordsView を持たない（#956・docs/adr/0045）。
    // 「調べた」「決めた」を会の場で残すので、区画は「記録する」。
    id: "memo",
    pip: "メモ",
    name: "Memo",
    summary: "調べたことを全員で書き残す",
    href: "/memo/",
    zone: "record",
    mark: "note",
  },
] as const satisfies readonly ToolSpec[];

/**
 * 玄関の札に載せない道具（#725）。URL を直接開いて使う道具で、札の並びにも
 * 「記録を見る」にも出ない。ここに載るのは、玄関から**戻す先の許可の一覧**（`return-to-tool.ts`）に入れるためだけ。
 * 公開パスは `TOOLS` と同じく web 側の `base`・`deploy/<app>/app.env`・Caddy 断片と揃える
 * （`tests/tool-public-paths.test.ts` が見る）。
 */
export const OFF_HAND_TOOLS = [
  { id: "dice", name: "Dice", summary: "みんなで同じ出目を見る", href: "/dice/", zone: "decide" },
] as const satisfies readonly { readonly id: string; readonly name: string; readonly summary: string; readonly href: string; readonly zone: ZoneId }[];

/**
 * 道具の名前（札と、札に載せない道具の両方から ID で引く・#725）。知らない綴りは undefined。
 * 在席の表示（`RoomChoice.tsx`）が使う。並び順でなく ID で引く（#91 PR 2）。
 */
export function toolNameOf(id: string): string | undefined {
  return [...TOOLS, ...OFF_HAND_TOOLS].find((tool) => tool.id === id)?.name;
}

/** 札に載せる絵の種類（持ち帰りの伝票の絵・#766）。札に載せない道具（ダイス）と知らない綴りは undefined。 */
export function toolMarkOf(id: string): Tool["mark"] | undefined {
  return TOOLS.find((tool) => tool.id === id)?.mark;
}

/** 札（`TOOLS` の要素）。`id`・`href` などはリテラルの型になる。 */
export type Tool = (typeof TOOLS)[number];
/** 玄関に並ぶ道具の識別子。`TOOLS` の `id` から導く（手で共用体を書かない）。 */
export type ToolId = Tool["id"];

/**
 * 道具の「記録を見る」道（#671）。記録を持たない道具は null。
 * ルームに居るときは `&room=` を付け、見終わったら同じルームへ戻れるようにする。
 */
export function recordsHref(tool: Tool, roomCode: string | null): string | null {
  const view: ToolSpec["recordsView"] = "recordsView" in tool ? tool.recordsView : undefined;
  if (view === undefined) return null;
  const base = `${tool.href}?view=${view}`;
  return roomCode === null ? base : `${base}&room=${encodeURIComponent(roomCode)}`;
}
