/**
 * 画面の CSS の契約（ADR 0035・`packages/ui/README.md`「画面を組む」）。部品の CSS の契約は `packages/ui` の試験、
 * 配置の結果は E2E が見る。アプリ自身の試験が自分の CSS を読む（部品の試験がアプリを読むと依存の向きが逆になる）。
 */
import { describe, expect, it } from 'vitest';
import { collectRules, foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';

/** 4 つの CSS（共通の骨組み・入力・結果・舞台）をつないだ文字列。移した先の契約もここで見る */
const css = ['src/index.css', 'src/input.css', 'src/result.css', 'src/stage.css'].map((file) => read(file)).join('\n');
/** コメントを除いた CSS（説明の字を規則と取り違えない） */
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');

const LOW_SCREEN = '(width >= 64rem) and (height < 48rem)';

/** 指した @media の中身（波括弧の対応で切り出す）。無ければ空文字 */
function mediaBlock(source: string, query: string): string {
  const start = source.indexOf(`@media ${query} {`);
  if (start < 0) return '';
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') depth -= 1;
    if (depth === 0) return source.slice(open + 1, i);
  }
  return '';
}

describe('余白の持ち主の約束（画面の CSS）', () => {
  it('Given ダイスの CSS / When 規則を読む / Then 縦の間は親の gap が持ち、子に縦の外側の余白（margin-block・margin-top・margin-bottom）を持たせない', () => {
    const rules = collectRules(css);
    // 例外は共通の見出しと中身の間の 2 つだけ（track-web と同じ理由で、部品層には置けない）。通常と、広い幅で高さが 48rem 未満のときの詰めた間（`index.css`）
    const withBlockMargin = rules.filter((rule) => /margin-(block|top|bottom)/.test(rule.body)).map((rule) => rule.selectors.join(', '));
    expect(withBlockMargin).toEqual(['.ui-room-header', '.ui-room-header']);
    // 2 つ目（縦の余白を詰める規則）は、低い画面の @media の中にある（外に書くと、通常の画面でも詰まる）
    const inLow = collectRules(mediaBlock(read('src/index.css').replace(/\/\*[\s\S]*?\*\//g, ''), LOW_SCREEN)).filter((rule) => /margin-(block|top|bottom)/.test(rule.body));
    expect(inLow.map((rule) => rule.selectors.join(', '))).toEqual(['.ui-room-header']);
    expect(inLow[0]?.body).toMatch(/margin-block-end:\s*var\(--space-3\);/);
    // `margin` の一括は 0 へ戻す形だけ（要素層の既定を消す）
    const shorthand = rules.flatMap((rule) => [...rule.body.matchAll(/(?:^|[;\s])margin:\s*([^;]+);/g)].map((m) => m[1]));
    expect(new Set(shorthand)).toEqual(new Set(['0']));
    // 走査が空振りしていない
    expect(rules.length).toBeGreaterThan(10);
  });

  it('Given 区画の並び / When 規則を読む / Then 画面の骨組みと段の中は、区画どうしの間（--space-5）を gap で持つ', () => {
    expect(foundBody(rulesOf(css, '.dice-room'), '.dice-room')).toMatch(/gap:\s*var\(--space-5\);/);
    expect(foundBody(rulesOf(css, '.dice-workspace'), '.dice-workspace')).toMatch(/gap:\s*var\(--space-5\);/);
  });
});

describe('幅の段とトークンの約束', () => {
  it('Given ダイスの CSS / When @media を探す / Then 幅の境目を自前で持たない（段組みは部品が持つ。書くなら範囲構文だけ）。足してよい高さの条件は 1 つだけ（広い幅で 48rem 未満・設計 §12.9）', () => {
    const queries = [...code.matchAll(/@media\s*([^{]+)\{/g)].map((m) => m[1]!.trim());
    const allowed = [/^\(width (>=|<) (40|64|90)rem\)$/, /^\(width >= 64rem\) and \(height < 48rem\)$/];
    expect(queries.filter((q) => !allowed.some((pattern) => pattern.test(q)))).toEqual([]);
    // 高さの条件は低い画面の 1 つの形だけ（`input.css` と `index.css` の 2 か所）
    expect(queries.filter((q) => /height/.test(q))).toEqual(['(width >= 64rem) and (height < 48rem)', '(width >= 64rem) and (height < 48rem)']);
  });

  it('Given ダイスの CSS / When 色と字の大きさを探す / Then 生の色（#・rgb・hsl）と px・rem の字の大きさを書かない', () => {
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/);
    const fontSizes = [...code.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]);
    expect(fontSizes.length).toBeGreaterThan(2);
    expect(fontSizes.filter((value) => !/^var\(--font-size-(xs|sm|base|lg|xl)\)$/.test(value ?? ''))).toEqual([]);
  });

  it('Given 押せる部品（伏せ振りのチェック） / When 規則を読む / Then 押せる大きさ（--tap-target）を下回らない', () => {
    expect(foundBody(rulesOf(css, '.dice-secret'), '.dice-secret')).toMatch(/min-height:\s*var\(--tap-target\);/);
  });

  it('Given 伏せ振りのチェック / When 規則を読む / Then 要素層の label（縦積み）を横に戻し、左へ寄せる', () => {
    const body = foundBody(rulesOf(css, '.dice-secret'), '.dice-secret');
    expect(body).toMatch(/flex-direction:\s*row;/);
    expect(body).toMatch(/justify-content:\s*flex-start;/);
  });

  it('Given 知らせの置き場 / When 規則を読む / Then 文言が無いときも 1 行分の高さを持つ', () => {
    expect(foundBody(rulesOf(css, '.dice-notice'), '.dice-notice')).toMatch(/min-block-size:\s*1lh;/);
  });
});
