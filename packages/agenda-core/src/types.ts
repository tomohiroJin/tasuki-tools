/**
 * 進行タイマーの型（#429）。長さはすべて秒または ms の整数。
 * 単調時計の値は state の中だけで使い、wire には載せない（送る時点で計った経過を載せる）。
 */

/** 時間切れの振る舞い。wait = 押すまで待つ・advance = 自動で次へ */
export type TimeoutBehavior = "wait" | "advance";

export interface StepInput {
  readonly name: string;
  readonly durationSec: number;
  readonly onTimeout: TimeoutBehavior;
}

export interface ScenarioInput {
  readonly title: string;
  readonly steps: readonly StepInput[];
  /** シナリオ全体を繰り返す回数。省略 = 1 */
  readonly rounds?: number | undefined;
}

export interface PlannedStep extends StepInput {
  /** "s-1", "s-2", …（置き換えの時点の並び順で採番） */
  readonly id: string;
  /** 何回目か（1 始まり） */
  readonly round: number;
  readonly skipped: boolean;
  /** 延長の合計（秒） */
  readonly extensionSec: number;
  /** 確定した所要（終えたら数値・飛ばしたら 0・まだなら null） */
  readonly spentMs: number | null;
}

/** 「あとで話す」の 1 件（#942）。置いた人は持たない */
export interface ParkedItem {
  readonly id: string;
  readonly text: string;
}

export interface Parking {
  readonly items: readonly ParkedItem[];
  /** 次に採番する番号。**消しても戻さない**（古い画面の操作が別の 1 件に当たらないように） */
  readonly nextId: number;
}

export type AgendaPhase = "idle" | "running" | "paused" | "finished";

/**
 * 直前の「進み」（次へ・自動で次へ・終了）の記録（#771）。取り消しに要る値だけを持つ。
 * 戻すのは進んだ操作が書き換えた分だけ（計時の基準・通り過ぎた区切りの所要・終了の確定）で、
 * 進んだ後の延長・飛ばしの操作は残す。
 */
export interface LastAdvance {
  /** 進む前のいまのステップ */
  readonly fromId: string;
  /** 進んだ先のステップ。終了なら null（取り消しの対象を識別する値。コマンドが載せる） */
  readonly toId: string | null;
  /** この進みの通番（進むたびに 1 増える `advanceSeq`）。同じ先へ 2 度進んだときに、古い取り消しを見分ける */
  readonly seq: number;
  /** 単調時計。進んだ時刻（自動で次へは期限ちょうど）。取り消せる期間の基準 */
  readonly at: number;
  /** 進むときに所要を確定した区切り（`fromId` と、通り過ぎた飛ばし済みの区切り）。戻すと所要は null に戻る */
  readonly settledIds: readonly string[];
  /** 進む前の位相（running か paused） */
  readonly phase: "running" | "paused";
  /** 進む前の単調時計の基準（前のステップを続きから進めるために戻す） */
  readonly stepStartedAt: number | null;
  readonly runningSince: number | null;
  readonly accumulatedMs: number;
}

export interface AgendaState {
  readonly phase: AgendaPhase;
  readonly title: string;
  /** 繰り返しの回数（展開前の定義の回数） */
  readonly rounds: number;
  readonly steps: readonly PlannedStep[];
  readonly currentId: string | null;
  /** 単調時計。実時間の経過の基準 */
  readonly startedAt: number | null;
  /** 単調時計。いまのステップの所要の基準 */
  readonly stepStartedAt: number | null;
  /** 単調時計。計時が動いている間だけ値を持つ */
  readonly runningSince: number | null;
  /** いまのステップの計時の積算（一時停止で確定した分） */
  readonly accumulatedMs: number;
  /** 終了した時点の実時間の経過（確定値） */
  readonly finishedAtMs: number | null;
  /** 直前の進み（取り消せる間の記録。無ければ null。期限は時刻で判断し、この値は過ぎても残る） */
  readonly lastAdvance: LastAdvance | null;
  /** 進みの通番。進む（次へ・自動で次へ・終了）たびに 1 増える。最初からやり直しても・シナリオを置き換えても 0 に戻さず引き継ぐ（ルームを作り直したときだけ 0 から始まる） */
  readonly advanceSeq: number;
  /**
   * 自動の次へを止めているステップ（#771）。取り消して戻したステップが持ち時間を過ぎていて「自動で次へ」のとき、
   * そのステップは超過を許して進み続ける（進める・終えるのは人の「次へ」だけ）。ステップを離れたら null に戻る。無ければ null
   */
  readonly holdId: string | null;
  /** 「あとで話す」置き場（#942）。会の段に関わらず持ち、置き換え・やり直しでも引き継ぐ */
  readonly parking: Parking;
}

export type StepView = PlannedStep;

/** 取り消せる進み（画面の「取り消す」に使う） */
export interface UndoView {
  /** 進んだ先のステップ。終了なら null。取り消しのコマンドが載せる */
  readonly toId: string | null;
  /** 取り消す進みの通番。取り消しのコマンドが `toId` と一緒に載せる */
  readonly seq: number;
  /** 取り消せる残り（ms。送る時点で計る） */
  readonly remainingMs: number;
}

export interface AgendaView {
  readonly phase: AgendaPhase;
  readonly title: string;
  readonly rounds: number;
  readonly steps: readonly StepView[];
  readonly currentId: string | null;
  /** 実時間の経過（送る時点で計る） */
  readonly runElapsedMs: number;
  /** いまのステップの計時 */
  readonly stepTimerMs: number;
  /** いまのステップの所要 */
  readonly stepSpentMs: number;
  /** 直前の進みを取り消せる間だけ値を持つ（#771）。過ぎたら null */
  readonly undo: UndoView | null;
  /**
   * 進みの通番（#771）。済んだステップへ戻る押下が、押した時点の通番を載せる（古い画面・2 人目の押下をサーバーが捨てる）。
   * 戻ると 1 増えるので、画面は「前の写しより通番が増えて、位置が戻った」ことで、取り消しでなく戻ったと見分ける
   */
  readonly advanceSeq: number;
  /** 「あとで話す」置き場（#942） */
  readonly parking: readonly ParkedItem[];
}
