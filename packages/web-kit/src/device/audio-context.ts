/**
 * Web Audio の土台（端末 I/O・#723）: AudioContext を 1 つ持つ・最初の操作を 1 度だけ聞く・音列を予約する。
 * timer と agenda の `platform/sound.ts` が使う（寄せる前は agenda が timer の写しを持っていた）。
 *
 * - **モジュールの状態を持たない。** 状態（作った AudioContext・聞き始めたか）は `create…` が返すものの中に閉じる。
 *   使う側のモジュールが 1 つずつ作って持つ（アプリごと・テストのモジュールの読み直しごとに別になる）
 * - 鳴らす音・音量・解錠で何をするか・解錠の状態の知らせ方は道具ごとに違うので、ここには持たない
 *   （timer は resume するだけ、agenda は音の切り替えの上の押下を除いて、デコードと購読者への知らせも行う）
 */

type AudioCtor = typeof AudioContext;

/** その環境の AudioContext のコンストラクタ（古い Safari は `webkitAudioContext`）。無ければ undefined */
export function audioContextCtor(): AudioCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
}

export interface SharedAudioContext {
  /** 無ければ作って返す。AudioContext が無い環境・作るのに失敗したときは null（失敗は覚えず、次に作り直す） */
  get(): AudioContext | null;
  /** 作ってあれば返す。**作らない**（操作の前に作ると、ブラウザが「操作の後に作れ」と警告する） */
  peek(): AudioContext | null;
}

/** 単一の AudioContext（遅延生成・再利用）。`onCreate` は作ったときに 1 度だけ呼ぶ */
export function createSharedAudioContext(onCreate?: (ctx: AudioContext) => void): SharedAudioContext {
  let shared: AudioContext | null = null;
  return {
    get() {
      const Ctor = audioContextCtor();
      if (!Ctor) return null;
      if (!shared) {
        try {
          shared = new Ctor();
        } catch {
          return null;
        }
        onCreate?.(shared);
      }
      return shared;
    },
    peek: () => shared,
  };
}

/**
 * 利用者の最初の操作（pointerdown・keydown・touchstart）を聞き始める関数を作る。返した関数は冪等。
 * `onGesture` が true を返した操作で聞くのをやめ、false を返した操作では聞き続ける。
 */
export function createFirstGestureHook(onGesture: (e: Event) => boolean): () => void {
  let installed = false;
  return () => {
    if (installed || typeof window === 'undefined') return;
    installed = true;
    const handler = (e: Event): void => {
      if (!onGesture(e)) return;
      window.removeEventListener('pointerdown', handler);
      window.removeEventListener('keydown', handler);
      window.removeEventListener('touchstart', handler);
    };
    window.addEventListener('pointerdown', handler);
    window.addEventListener('keydown', handler);
    window.addEventListener('touchstart', handler);
  };
}

/** 指定 AudioContext に音列を予約する。suspended なら resume を待ってから行う。`track` に鳴らすオシレーターを足す */
export async function scheduleTones(
  ctx: AudioContext,
  freqs: number[],
  volume: number,
  opts: { type?: OscillatorType; gap?: number; gain?: number; track?: { stop(when?: number): void }[] | undefined } = {},
): Promise<void> {
  const { type = 'sine', gap = 0.14, gain = 0.5, track } = opts;
  const peak = Math.max(0.0001, gain * volume);
  try {
    // 自動で suspend された場合、resume 完了を待ってから予約しないと無音になる（timer #1）
    if (ctx.state === 'suspended') await ctx.resume();
    const now = ctx.currentTime;
    freqs.forEach((freq, i) => {
      const start = now + i * gap;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      track?.push(osc);
      osc.frequency.value = freq;
      osc.connect(g);
      g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(peak, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, start + gap - 0.01);
      osc.start(start);
      osc.stop(start + gap);
    });
  } catch {
    /* 自動再生の制限・未対応・resume の失敗は無視する */
  }
}
