/**
 * 完成記録の時間切れのルール（#742）の文言と導く関数。まとめの画面（`ui/Summary.tsx`）と Markdown
 * （`record-markdown.ts`）が同じ行を出す。純粋関数だけを置く。
 *
 * **ここは `ui/` を読まない**（記録の層は内側。`records/end-type.ts` と同じ向き）。そのため、型の名前・
 * 「ルールの 1 行」の文は、画面の側（`ui/extension-text.ts`・`ui/extension-view.ts`）がここから受けて使う。
 * 文言は書体の常用の層（base 層）に収める（`test/ui/extension-copy-fits-font-base.test.ts` が測る）。
 *
 * 項目の無い古い記録（`extension` が無い）は、行を 1 つも出さない。
 */
import {
  DEFAULT_EXTENSION_POLICY,
  allowsExtend,
  type CompletionRecord,
  type ExtensionKind,
  type ExtensionPolicy,
} from "@tasuki/timer-core";

/** 「時間切れのルール」（ロビーの欄の見出し・ルールの 1 行・まとめの行の頭） */
export const EXTENSION_RULE_LABEL = "時間切れのルール";

/** 型の名前（ロビーの選択肢・ルールの 1 行） */
export const EXTENSION_KIND_LABEL: Record<ExtensionKind, string> = {
  forbid: "足さない",
  limited: "回数を決めて足す",
  wait: "交代を待つ",
  free: "自由に足す",
};

/** 「3分」「1回」などの数え方 */
export const extensionMinutes = (n: number): string => `${n}分`;
export const extensionTimes = (n: number): string => `${n}回`;

/** セッション中・まとめのルールの 1 行（例: 時間切れのルール：回数を決めて足す（1回1分・1人の番で1回まで）） */
export function extensionRuleLine(policy: ExtensionPolicy): string {
  const head = `${EXTENSION_RULE_LABEL}：${EXTENSION_KIND_LABEL[policy.kind]}`;
  switch (policy.kind) {
    case "limited":
      return `${head}（1回${extensionMinutes(policy.minutes)}・1人の番で${extensionTimes(policy.perTurn)}まで）`;
    case "free":
      return `${head}（1回${extensionMinutes(policy.minutes)}）`;
    case "forbid":
    case "wait":
      return head;
  }
}

/** 足した時間の合計（秒）を「3分」「1分30秒」で整える。秒が 0 なら分だけ */
function totalText(seconds: number): string {
  const whole = Math.floor(Math.max(0, seconds));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return s === 0 ? `${m}分` : `${m}分${s}秒`;
}

/** 過ぎた時間の合計（秒）を「4分10秒」で整える（所要時間と同じ形。小数の秒は切り捨て） */
function overtimeText(seconds: number): string {
  const whole = Math.floor(Math.max(0, seconds));
  return `${Math.floor(whole / 60)}分${String(whole % 60).padStart(2, "0")}秒`;
}

export interface ExtensionSummary {
  /** 時間切れのルール：… */
  rule: string;
  /** 時間を足した回数：3回（合計3分）。足せないルールで 1 回も足していなければ null */
  extended: string | null;
  /** 交代待ちで過ぎた時間：4分10秒。交代を待つでなく、過ぎた時間も無ければ null */
  overtime: string | null;
}

/**
 * 記録の時間切れのルールの行。次のときは null（行を出さない）。
 * - `extension` の無い古い記録
 * - **既定のルール（自由に足す・1 分）のまま、1 回も足さず、過ぎた時間も無い**: この機能に触れなかった会。
 *   既定のルールの行を毎回出すと、使わなかった人のまとめと Markdown が今までと変わってしまう
 */
export function extensionSummary(record: CompletionRecord): ExtensionSummary | null {
  const ext = record.extension;
  if (ext === undefined) return null;
  const untouched =
    ext.policy.kind === DEFAULT_EXTENSION_POLICY.kind &&
    ext.policy.minutes === DEFAULT_EXTENSION_POLICY.minutes &&
    ext.totalCount === 0 &&
    ext.overtimeSeconds === 0;
  if (untouched) return null;
  const showExtended = allowsExtend(ext.policy) || ext.totalCount > 0;
  const showOvertime = ext.policy.kind === "wait" || ext.overtimeSeconds > 0;
  return {
    rule: extensionRuleLine(ext.policy),
    extended: showExtended ? `時間を足した回数：${extensionTimes(ext.totalCount)}（合計${totalText(ext.totalSeconds)}）` : null,
    overtime: showOvertime ? `交代待ちで過ぎた時間：${overtimeText(ext.overtimeSeconds)}` : null,
  };
}

/** `members` の `index` 番目の人が足した回数。記録に無ければ 0 */
export function extensionCountAt(record: CompletionRecord, index: number): number {
  return record.extension?.counts[index] ?? 0;
}
