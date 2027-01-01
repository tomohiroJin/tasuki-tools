import type { ReactNode } from 'react';
import './site-art.css';

/**
 * 「使い方」の道具ごとの絵図（#767）。道具の画面の絵で、前後が読めるものにしてある（伏せた札 → 同時に開いた札、のように）。
 *
 * - 字を持たない SVG。隣の文が中身を言うので、どれも飾り（`aria-hidden`）。書体の層にも読み上げにも関わらない
 * - 色はトークンから引く（`site-art.css` の `.site-il .il-*`）。強制カラーでも形が残る
 * - 道具の画面は作り直されていく（#764〜#769）ので、実物の画面でなく、変わりにくい「何をする道具か」の絵にしてある
 * - 道具を足したら、ここに絵図を足す。キーの集合が `TOOLS` と `OFF_HAND_TOOLS` の ID と等しいことを `tests/site/tool-illustration.test.tsx` が見る
 */

/** 絵図の枠。画面を模した角丸の面。 */
function Frame({ children }: { readonly children: ReactNode }) {
  return (
    <svg className="site-il" viewBox="0 0 240 150" aria-hidden="true" focusable="false">
      <rect className="il-screen" x="2" y="2" width="236" height="146" rx="12" />
      {children}
    </svg>
  );
}

interface CardProps {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly cls?: string;
}

/** 札 1 枚。 */
function Card({ x, y, w, h, cls = 'il-card' }: CardProps) {
  return <rect className={cls} x={x} y={y} width={w} height={h} rx="4" />;
}

const PIPS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  2: [[0, -7], [0, 7]],
  3: [[0, -9], [0, 0], [0, 9]],
  5: [[-6, -8], [6, -8], [0, 0], [-6, 8], [6, 8]],
};

/** 札の目（丸）。 */
function Pips({ cx, cy, n }: { readonly cx: number; readonly cy: number; readonly n: 2 | 3 | 5 }) {
  return (
    <>
      {PIPS[n]!.map(([dx, dy]) => (
        <circle key={`${dx},${dy}`} className="il-coal" cx={cx + dx} cy={cy + dy} r="2.4" />
      ))}
    </>
  );
}

const SPOKES = [0, 60, 120, 180, 240, 300].map((a) => ({
  a,
  x: (90 + 44 * Math.sin((a * Math.PI) / 180)).toFixed(1),
  y: (80 - 44 * Math.cos((a * Math.PI) / 180)).toFixed(1),
}));

/** 道具の ID から絵図を引く表。 */
const ILLUSTRATIONS: Readonly<Record<string, () => ReactNode>> = {
  // 輪の残り時間と、順番の席・交代の矢印
  timer: () => (
    <Frame>
      <circle className="il-track" cx="78" cy="75" r="40" />
      <circle className="il-arc" cx="78" cy="75" r="40" pathLength="100" strokeDasharray="68 32" transform="rotate(-90 78 75)" />
      <line className="il-hand" x1="78" y1="75" x2="78" y2="48" />
      <circle className="il-gold" cx="78" cy="75" r="4" />
      <circle className="il-gold" cx="170" cy="34" r="10" />
      <rect className="il-ivory-dim" x="186" y="30" width="36" height="8" rx="4" />
      <circle className="il-seat" cx="170" cy="62" r="10" />
      <rect className="il-line" x="186" y="58" width="30" height="8" rx="4" />
      <circle className="il-seat" cx="170" cy="90" r="10" />
      <rect className="il-line" x="186" y="86" width="40" height="8" rx="4" />
      <circle className="il-seat" cx="170" cy="118" r="10" />
      <rect className="il-line" x="186" y="114" width="26" height="8" rx="4" />
      <path className="il-arrow" d="M154 38 C140 44 140 56 154 60" />
    </Frame>
  ),
  // 伏せた札 → 同時に開いた札
  poker: () => (
    <Frame>
      <Card x={22} y={40} w={34} h={48} cls="il-back" />
      <Card x={40} y={52} w={34} h={48} cls="il-back" />
      <Card x={58} y={64} w={34} h={48} cls="il-back" />
      <path className="il-arrow" d="M104 82 H128" />
      <path className="il-arrowhead" d="M128 76 L136 82 L128 88 Z" />
      <Card x={146} y={30} w={26} h={38} />
      <Pips cx={159} cy={49} n={3} />
      <Card x={178} y={30} w={26} h={38} />
      <Pips cx={191} cy={49} n={5} />
      <Card x={146} y={80} w={26} h={38} />
      <Pips cx={159} cy={99} n={3} />
      <Card x={178} y={80} w={26} h={38} />
      <Pips cx={191} cy={99} n={2} />
    </Frame>
  ),
  // 円盤・指し針・選ばれた 1 区画
  roulette: () => (
    <Frame>
      <path className="il-wedge" d="M90 80 L90 36 A44 44 0 0 1 128.1 58 Z" />
      <circle className="il-ring" cx="90" cy="80" r="44" />
      {SPOKES.map((s) => (
        <line key={s.a} className="il-spoke" x1="90" y1="80" x2={s.x} y2={s.y} />
      ))}
      <path className="il-gold" d="M90 40 L83 26 H97 Z" />
      <rect className="il-chip" x="156" y="60" width="66" height="40" rx="20" />
      <circle className="il-gold" cx="176" cy="80" r="10" />
      <rect className="il-coal" x="192" y="76" width="22" height="8" rx="4" />
    </Frame>
  ),
  // 掲げた 1 枚のお題と、見ている人
  topic: () => (
    <Frame>
      <Card x={40} y={18} w={160} h={84} />
      <line className="il-pole" x1="56" y1="30" x2="56" y2="54" />
      <path className="il-gold-deep" d="M57 31 c5 -3 9 3 16 0 v12 c-7 3 -11 -3 -16 0z" />
      <rect className="il-coal" x="84" y="34" width="100" height="9" rx="4" />
      <rect className="il-coal-soft" x="56" y="62" width="128" height="6" rx="3" />
      <rect className="il-coal-soft" x="56" y="74" width="110" height="6" rx="3" />
      <rect className="il-coal-soft" x="56" y="86" width="72" height="6" rx="3" />
      {[70, 100, 130, 160].map((x) => (
        <circle key={x} className="il-seat" cx={x} cy="124" r="9" />
      ))}
    </Frame>
  ),
  // ステップの帯・いまの位置・進行表
  agenda: () => (
    <Frame>
      <rect className="il-gold" x="20" y="28" width="46" height="14" rx="3" />
      <rect className="il-gold" x="70" y="28" width="34" height="14" rx="3" />
      <rect className="il-step-now" x="108" y="28" width="62" height="14" rx="3" />
      <rect className="il-gold-veil" x="108" y="28" width="30" height="14" rx="3" />
      <rect className="il-line" x="174" y="28" width="46" height="14" rx="3" />
      <path className="il-gold" d="M138 48 L133 56 H143 Z" />
      {[80, 60, 96, 70].map((w, i) => (
        <g key={w}>
          <circle className={i === 2 ? 'il-gold' : i < 2 ? 'il-ivory-dim' : 'il-seat'} cx="30" cy={76 + i * 18} r="4" />
          <rect className={i === 2 ? 'il-ivory' : 'il-line'} x="42" y={72 + i * 18} width={w} height="8" rx="4" />
          <rect className="il-line" x="190" y={72 + i * 18} width="26" height="8" rx="4" />
        </g>
      ))}
    </Frame>
  ),
  // 開いた絵の札（札は絵だけ）
  checkin: () => (
    <Frame>
      {(
        [
          [26, 38, -8, <circle key="a" className="il-gold-deep" cx="48" cy="72" r="10" />],
          [70, 30, -3, <path key="b" className="il-coal-line" d="M80 70 q6 -12 12 0 t12 0" />],
          [114, 28, 2, <path key="c" className="il-gold-deep" d="M136 48 l4 10 h10 l-8 7 l3 11 l-9 -6 l-9 6 l3 -11 l-8 -7 h10z" />],
          [158, 32, 7, <path key="d" className="il-coal-line" d="M170 76 l10 -16 l10 16 z" />],
        ] as const
      ).map(([x, y, r, art]) => (
        <g key={x} transform={`rotate(${r} ${x + 22} ${y + 34})`}>
          <Card x={x} y={y} w={44} h={68} />
          {art}
        </g>
      ))}
      <Card x={202} y={46} w={26} h={40} cls="il-back" />
    </Frame>
  ),
  // 切り替えて積む帯
  track: () => (
    <Frame>
      <rect className="il-gold" x="20" y="26" width="86" height="18" rx="4" />
      <rect className="il-jade" x="108" y="26" width="52" height="18" rx="4" />
      <rect className="il-ivory-dim" x="162" y="26" width="34" height="18" rx="4" />
      <rect className="il-step-now" x="198" y="26" width="22" height="18" rx="4" />
      {(
        [
          ['il-gold', 120],
          ['il-jade', 74],
          ['il-ivory-dim', 48],
        ] as const
      ).map(([c, w], i) => (
        <g key={c}>
          <rect className={c} x="20" y={66 + i * 24} width="14" height="14" rx="3" />
          <rect className="il-line" x="42" y={69 + i * 24} width="54" height="8" rx="4" />
          <rect className={c} x="104" y={67 + i * 24} width={w * 0.95} height="12" rx="3" />
        </g>
      ))}
    </Frame>
  ),
  // 問いと候補の票
  vote: () => (
    <Frame>
      <rect className="il-ivory" x="20" y="20" width="150" height="12" rx="6" />
      {(
        [
          [118, 'il-gold'],
          [70, 'il-jade'],
          [36, 'il-ivory-dim'],
        ] as const
      ).map(([w, c], i) => (
        <g key={c}>
          <rect className="il-row" x="20" y={46 + i * 30} width="200" height="22" rx="6" />
          <rect className={c} x="20" y={46 + i * 30} width={w} height="22" rx="6" />
          <circle className="il-seat" cx="206" cy={57 + i * 30} r="6" />
        </g>
      ))}
    </Frame>
  ),
  // あみだ: 縦線・横線・たどった 1 本の道
  amida: () => (
    <Frame>
      {[50, 100, 150, 200].map((x) => (
        <g key={x}>
          <circle className="il-seat" cx={x} cy="22" r="8" />
          <line className="il-rail" x1={x} y1="32" x2={x} y2="118" />
          <rect className="il-line" x={x - 14} y="124" width="28" height="12" rx="6" />
        </g>
      ))}
      <line className="il-rail" x1="50" y1="50" x2="100" y2="50" />
      <line className="il-rail" x1="100" y1="72" x2="150" y2="72" />
      <line className="il-rail" x1="150" y1="56" x2="200" y2="56" />
      <line className="il-rail" x1="50" y1="96" x2="100" y2="96" />
      <line className="il-rail" x1="150" y1="100" x2="200" y2="100" />
      <path className="il-path" d="M100 32 V50 H50 V96 H100 V118" />
      <circle className="il-gold" cx="100" cy="22" r="8" />
      <rect className="il-gold" x="86" y="124" width="28" height="12" rx="6" />
    </Frame>
  ),
  // メモ: 全員の一覧（時刻・中身の行）と、下の入力欄
  memo: () => (
    <Frame>
      {(
        [
          [96, 'il-gold'],
          [140, 'il-jade'],
          [72, 'il-ivory-dim'],
        ] as const
      ).map(([w, c], i) => (
        <g key={c}>
          <rect className="il-line" x="20" y={24 + i * 26} width="28" height="10" rx="5" />
          <rect className={c} x="58" y={23 + i * 26} width={w} height="12" rx="6" />
          <circle className="il-seat" cx="208" cy={29 + i * 26} r="6" />
        </g>
      ))}
      <rect className="il-row" x="20" y="108" width="162" height="28" rx="6" />
      <rect className="il-gold" x="190" y="108" width="30" height="28" rx="6" />
    </Frame>
  ),
  // 2 つの賽
  dice: () => (
    <Frame>
      <g transform="rotate(-10 86 76)">
        <Card x={56} y={46} w={60} h={60} />
        <Pips cx={86} cy={76} n={5} />
      </g>
      <g transform="rotate(8 156 80)">
        <Card x={126} y={50} w={60} h={60} />
        <Pips cx={156} cy={80} n={3} />
      </g>
    </Frame>
  ),
};

/** 絵図を持つ道具の ID（試験が `TOOLS` と突き合わせる）。 */
export const TOOL_ILLUSTRATION_IDS: readonly string[] = Object.keys(ILLUSTRATIONS);

/** 道具の ID で絵図を描く。知らない ID は何も描かない（壊れた絵を出さない。キーの揃いは試験が見る）。 */
export function ToolIllustration({ id }: { readonly id: string }) {
  const art = ILLUSTRATIONS[id];
  return art === undefined ? null : <>{art()}</>;
}
