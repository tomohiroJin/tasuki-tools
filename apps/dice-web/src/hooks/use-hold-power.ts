/**
 * ボタンの長押しで、振る強さを選ぶ（#900）。押している間の段を返し、長く押して中で離したときに `onHold` を呼ぶ。
 * 短く押したときは何もせず、ブラウザの `click`（form の送信）に任せる。
 *
 * - 離したことは window で聞く（マウスはボタンの外で離すと、ボタンに `pointerup` が来ない）。外れたかは離した位置で見る
 *   （タッチは暗黙に捕捉されて `pointerleave` が当てにならない）
 * - 長押しの確定は `pointerup`・`keyup` で行う（スマートフォンは長押しの後に `click` を出さないことがある）。
 *   後から出る `click` は捨てる。捨てる対象は `detail` で分ける（指・マウスの `click` は 1 以上、キーと欄の Enter は 0）。
 *   指の分を捨て損ねても、欄の Enter は通る
 * - 指の送りは、段が出た後だけ止める（`touch-action` で送りを許す札が、ためている指を送りに取られないように）。段が出る前は送れる
 * - 流れている列やページを指で止めた時はブラウザが `click` を出さないので振らないが、置いたままにすると長押しとして振ってしまう。
 *   そのボタンを含むものが送られた直後の指の押下は、ためない（指だけ。マウス・キーは、送った直後の長押しも効く）
 * - 取りやめ（Escape・フォーカスが外れる・裏へ回る・押せなくなる）の後も、離すまでは聞き続ける。離したときの `click` を捨てるため
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { ROLL_POWERS, type RollPower } from '@tasuki/dice-core';
import { HOLD_FROM_MS, holdPowerAt } from '../input/hold-power';

interface Press {
  cancelled: boolean;
  readonly startedAt: number;
  readonly dispose: () => void;
}

type Swallow = 'pointer' | 'key' | null;

/** この時間内に `scroll` が届いていれば、送られている最中とみなす。惰性の送りの `scroll` の間隔の実測（通常 17ms・最大 50ms）の 3 倍 */
const SCROLLING_WITHIN_MS = 150;

export interface HoldPower {
  /** 押している間の段（300ms 未満・押していないときは null） */
  readonly power: RollPower | null;
  readonly handlers: {
    readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
    readonly onBlur: () => void;
    readonly onClick: (event: MouseEvent<HTMLElement>) => void;
    readonly onContextMenu: (event: MouseEvent<HTMLElement>) => void;
  };
}

export function useHoldPower({ enabled, onHold }: { readonly enabled: boolean; readonly onHold: (power: RollPower) => void }): HoldPower {
  const [power, setPower] = useState<RollPower | null>(null);
  const press = useRef<Press | null>(null);
  const swallow = useRef<Swallow>(null);
  // 送られたもの（列・一覧は要素、ページは `document`）ごとの、最後の `scroll` の時刻
  const scrolledAt = useRef(new WeakMap<Node, number>());
  // 離した時点の式で振る（受け口は押し始めに作るので、最新のものを控えておく）
  const hold = useRef(onHold);
  useLayoutEffect(() => {
    hold.current = onHold;
  });

  const end = (): void => {
    press.current?.dispose();
    press.current = null;
    setPower(null);
  };

  const cancel = (): void => {
    const current = press.current;
    if (current === null) return;
    current.cancelled = true;
    setPower(null);
  };

  const release = (kind: 'pointer' | 'key', inside: boolean): void => {
    const current = press.current;
    if (current === null) return;
    const level = current.cancelled ? null : holdPowerAt(performance.now() - current.startedAt);
    const discard = current.cancelled || level !== null;
    end();
    if (!discard) return;
    swallow.current = kind;
    // キーの `click` は `keyup` の直後に同期で出る。出なかったときに、次の操作まで持ち越さない
    if (kind === 'key') window.setTimeout(() => (swallow.current = null), 0);
    if (level !== null && inside) hold.current(level);
  };

  /** そのボタンを含むものが、送られている最中か */
  const isMoving = (button: Node): boolean => {
    for (let node: Node | null = button; node !== null; node = node.parentNode) {
      const at = scrolledAt.current.get(node);
      if (at !== undefined && performance.now() - at < SCROLLING_WITHIN_MS) return true;
    }
    return false;
  };

  const start = (listen: (signal: AbortSignal) => void): void => {
    if (press.current !== null && !press.current.cancelled) return;
    end();
    const listeners = new AbortController();
    const timers = ROLL_POWERS.map((level) =>
      window.setTimeout(() => {
        if (press.current?.cancelled === false) setPower(level);
      }, HOLD_FROM_MS[level]),
    );
    press.current = {
      cancelled: false,
      startedAt: performance.now(),
      dispose: () => {
        listeners.abort();
        timers.forEach((timer) => window.clearTimeout(timer));
      },
    };
    const { signal } = listeners;
    window.addEventListener('keydown', (event) => event.key === 'Escape' && cancel(), { signal });
    window.addEventListener('blur', cancel, { signal });
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && cancel(), { signal });
    listen(signal);
  };

  useLayoutEffect(() => {
    if (!enabled) cancel();
  }, [enabled]);
  useEffect(() => () => press.current?.dispose(), []);
  // 押す前の送りを知るので、押していない間も聞く。`scroll` は伝播しないので、捕捉の段で受ける
  useEffect(() => {
    const note = (event: Event): void => {
      if (event.target instanceof Node) scrolledAt.current.set(event.target, performance.now());
    };
    document.addEventListener('scroll', note, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', note, { capture: true });
  }, []);

  return {
    power,
    handlers: {
      onPointerDown: (event) => {
        // 前の長押しの後に `click` が出なかった分（振った直後はボタンが無効になる）を、この押下へ持ち越さない。長押しが効かない間も消す
        swallow.current = null;
        if (!enabled || event.button !== 0 || !event.isPrimary) return;
        const button = event.currentTarget;
        if (event.pointerType === 'touch' && isMoving(button)) return;
        const { pointerId } = event;
        start((signal) => {
          button.addEventListener(
            'touchmove',
            (move) => {
              const current = press.current;
              if (current !== null && !current.cancelled && holdPowerAt(performance.now() - current.startedAt) !== null) move.preventDefault();
            },
            { passive: false, signal },
          );
          window.addEventListener(
            'pointerup',
            (up) => {
              if (up.pointerId !== pointerId) return;
              const box = button.getBoundingClientRect();
              release('pointer', up.clientX >= box.left && up.clientX <= box.right && up.clientY >= box.top && up.clientY <= box.bottom);
            },
            { signal },
          );
          // スクロールに取られたときなど。後から `click` は出ない
          window.addEventListener('pointercancel', (gone) => gone.pointerId === pointerId && end(), { signal });
        });
      },
      onKeyDown: (event) => {
        if (!enabled || event.key !== ' ' || event.repeat) return;
        start((signal) => window.addEventListener('keyup', (up) => up.key === ' ' && release('key', true), { signal }));
      },
      onBlur: cancel,
      onClick: (event) => {
        const fromKey = event.detail === 0;
        if (swallow.current === null || (swallow.current === 'key') !== fromKey) return;
        swallow.current = null;
        event.preventDefault();
      },
      onContextMenu: (event) => event.preventDefault(),
    },
  };
}
