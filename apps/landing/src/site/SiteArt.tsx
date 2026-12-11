import type { ReactNode } from 'react';
import { ToolMark } from '../ToolMark.js';
import type { Tool } from '../tools.js';
import './site-art.css';

/**
 * 説明のページの絵（#767）。字を持たない SVG で、どれも飾り（`aria-hidden`）。意味は隣の文が持つ。
 * 色は `site-art.css` がトークンから引く。強制カラーでは形だけで読める。
 */

/** 札の意匠。玄関の札と同じ `ToolMark`（写しを作らない）。ダイスだけは札に載らないので、ここに同じ線の太さで描く。 */
export function SiteMark({ kind }: { readonly kind: Tool['mark'] | 'dice' }) {
  if (kind === 'dice') {
    return (
      <svg viewBox="0 0 48 48" className="tool-mark" aria-hidden="true" focusable="false">
        <g fill="none" strokeWidth="2.5" strokeLinejoin="round">
          <rect x="6" y="14" width="20" height="20" rx="4" transform="rotate(-10 16 24)" />
          <rect x="24" y="16" width="18" height="18" rx="4" transform="rotate(8 33 25)" />
        </g>
        <circle cx="16" cy="24" r="2" strokeWidth="0" />
        <circle cx="30" cy="21" r="2" strokeWidth="0" />
        <circle cx="36" cy="29" r="2" strokeWidth="0" />
      </svg>
    );
  }
  return <ToolMark kind={kind} />;
}

/** 3 つの性質・まとめの小さな記号（32 の格子・線だけ）。 */
const GLYPHS = {
  tag: <><path d="M5 9h14l8 7-8 7H5z" /><circle cx="10" cy="16" r="2" /></>,
  sync: <><rect x="3" y="7" width="10" height="8" rx="1.5" /><rect x="19" y="7" width="10" height="8" rx="1.5" /><rect x="11" y="20" width="10" height="8" rx="1.5" /><path d="M13 11h6M8 15v5h3M24 15v5h-3" /></>,
  fade: <><rect x="8" y="5" width="16" height="22" rx="2" strokeDasharray="3 3" /><path d="M12 13h8M12 18h5" /></>,
  mem: <><rect x="7" y="7" width="18" height="18" rx="2" /><path d="M11 3v4M16 3v4M21 3v4M11 25v4M16 25v4M21 25v4M3 11h4M3 16h4M3 21h4M25 11h4M25 16h4M25 21h4" /></>,
  clock: <><circle cx="16" cy="17" r="11" /><path d="M16 10v7l5 3M13 3h6" /></>,
  log: <><rect x="6" y="4" width="20" height="24" rx="2" /><path d="M10 11h12M10 16h12M10 21h6" /><path d="M4 28L28 4" /></>,
  device: <><rect x="9" y="3" width="14" height="26" rx="3" /><path d="M14 25h4" /></>,
  out: <><rect x="4" y="9" width="14" height="14" rx="2" /><path d="M18 16h10M24 12l4 4-4 4" /></>,
  none: <><circle cx="16" cy="16" r="12" /><path d="M8 24L24 8" /></>,
} as const satisfies Record<string, ReactNode>;

export type GlyphName = keyof typeof GLYPHS;

export function Glyph({ name }: { readonly name: GlyphName }) {
  return (
    <svg className="site-glyph" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <g className="site-glyph-lines">{GLYPHS[name]}</g>
    </svg>
  );
}

/** 手順の絵（3 つ。「使い方」の 3 つの手順の順）。 */
export function StepIllustration({ step }: { readonly step: 0 | 1 | 2 }) {
  return (
    <svg className="site-il" viewBox="0 0 240 110" aria-hidden="true" focusable="false">
      <rect className="il-screen" x="2" y="2" width="236" height="106" rx="12" />
      {step === 0 && (
        <>
          <rect className="il-line" x="40" y="22" width="160" height="16" rx="4" />
          <rect className="il-line" x="40" y="46" width="160" height="16" rx="4" />
          <rect className="il-gold" x="40" y="72" width="160" height="20" rx="10" />
        </>
      )}
      {step === 1 && (
        <>
          <rect className="il-ivory" x="24" y="24" width="56" height="56" rx="4" />
          {([[30, 30], [58, 30], [30, 58]] as const).map(([x, y]) => (
            <rect key={`${x},${y}`} className="il-coal" x={x} y={y} width="16" height="16" rx="2" />
          ))}
          <rect className="il-coal" x="60" y="60" width="8" height="8" />
          <path className="il-link" d="M92 52 H140" />
          <rect className="il-screen" x="150" y="20" width="34" height="62" rx="6" />
          <rect className="il-screen" x="192" y="30" width="30" height="52" rx="6" />
        </>
      )}
      {step === 2 && (
        <>
          {[0, 1, 2, 3].map((i) => (
            <rect key={i} className={i === 1 ? 'il-card' : 'il-line'} x={26 + i * 50} y={i === 1 ? 18 : 28} width="40" height="60" rx="5" />
          ))}
          <path className="il-gold" d="M96 86 l-5 10 h10z" />
        </>
      )}
    </svg>
  );
}

/** 冒頭の絵の中の、手元の画面 1 つ（残り時間の輪を映す）。 */
function Mini({ x, y, w, h }: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = Math.min(w, h) * 0.28;
  const sw = { strokeWidth: Math.min(w, h) * 0.06 };
  return (
    <>
      <rect className="il-screen" x={x} y={y} width={w} height={h} rx="6" />
      <circle className="il-track" cx={cx} cy={cy} r={r} style={sw} />
      <circle className="il-arc" cx={cx} cy={cy} r={r} pathLength="100" strokeDasharray="68 32" transform={`rotate(-90 ${cx} ${cy})`} style={sw} />
    </>
  );
}

/** 「Tasuki について」の冒頭の絵。1 つのルームを、手元の 3 つの画面が同じに映す。 */
export function SiteHeroArt() {
  return (
    <svg className="site-il site-hero-art" viewBox="0 0 560 300" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="site-hero-table" cx="50%" cy="45%" r="60%">
          <stop offset="0" className="il-stop-hi" />
          <stop offset="1" className="il-stop-lo" />
        </radialGradient>
      </defs>
      <ellipse className="il-rim" cx="280" cy="150" rx="250" ry="128" />
      <ellipse cx="280" cy="150" rx="236" ry="116" fill="url(#site-hero-table)" />
      <ellipse className="il-inner" cx="280" cy="150" rx="214" ry="98" />
      <g transform="translate(232 104)">
        <rect className="il-card" x="0" y="0" width="96" height="92" rx="4" />
        <circle className="il-track il-track--coal" cx="48" cy="46" r="26" />
        <circle className="il-arc il-arc--deep" cx="48" cy="46" r="26" pathLength="100" strokeDasharray="68 32" transform="rotate(-90 48 46)" />
      </g>
      <path className="il-link" d="M232 150 C180 150 150 120 128 112" />
      <path className="il-link" d="M328 150 C380 150 410 120 432 112" />
      <path className="il-link" d="M280 196 C280 220 280 226 280 232" />
      <Mini x={46} y={70} w={84} h={56} />
      <path className="il-base" d="M36 130 H140 L134 138 H42 Z" />
      <Mini x={440} y={62} w={40} h={70} />
      <Mini x={232} y={232} w={96} h={54} />
      {([[160, 40], [400, 40], [120, 236], [440, 236]] as const).map(([x, y]) => (
        <circle key={`${x},${y}`} className="il-seat il-seat--lit" cx={x} cy={y} r="12" />
      ))}
    </svg>
  );
}

/** お問い合わせの手紙の絵。 */
export function LetterArt() {
  return (
    <svg className="site-il site-letter" viewBox="0 0 320 220" aria-hidden="true" focusable="false">
      <rect className="il-back" x="20" y="40" width="280" height="160" rx="10" />
      <rect className="il-card" x="44" y="18" width="232" height="150" rx="6" />
      <rect className="il-coal-soft" x="70" y="50" width="150" height="8" rx="4" />
      <rect className="il-coal-soft" x="70" y="70" width="180" height="8" rx="4" />
      <rect className="il-coal-soft" x="70" y="90" width="120" height="8" rx="4" />
      <path className="il-gold-deep" d="M20 110 L160 200 L300 110 V200 H20 Z" />
      <path className="il-fold" d="M20 110 L160 200 L300 110" />
      <circle className="il-gold" cx="160" cy="170" r="16" />
      <svg x="150" y="160" width="20" height="20" viewBox="0 0 48 48" className="il-seal">
        <path d="M24 6c-3.6 6.2-8.2 9.6-11.6 13C9.4 21.7 8 24.4 8 27.4c0 4.4 3.4 7.6 7.7 7.6 2.7 0 5-1.3 6.4-3.3-.5 4.5-2.2 7.4-4.6 9.3h13c-2.4-1.9-4.1-4.8-4.6-9.3 1.4 2 3.7 3.3 6.4 3.3 4.3 0 7.7-3.2 7.7-7.6 0-3-1.4-5.7-4.4-8.4C32.2 15.6 27.6 12.2 24 6z" />
      </svg>
    </svg>
  );
}
