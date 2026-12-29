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

describe('余白の持ち主の約束（画面の CSS）', () => {
  it('Given ダイスの CSS / When 規則を読む / Then 縦の間は親の gap が持ち、子に縦の外側の余白（margin-block・margin-top・margin-bottom）を持たせない', () => {
    const rules = collectRules(css);
    // 縦の外側の余白を持つ規則は無い（#769 で、低い画面の詰め（見出しの下の余白）を無くした）
    const withBlockMargin = rules.filter((rule) => /margin-(block|top|bottom)/.test(rule.body)).map((rule) => rule.selectors.join(', '));
    expect(withBlockMargin).toEqual([]);
    // `margin` の一括は 0 へ戻す形と、広い幅で枠を画面の中央に置く `auto` だけ（要素層の既定を消す／`<dialog>` の中央寄せ）
    const shorthand = rules.flatMap((rule) => [...rule.body.matchAll(/(?:^|[;\s])margin:\s*([^;]+);/g)].map((m) => m[1]));
    expect(new Set(shorthand)).toEqual(new Set(['0', 'auto']));
    // 走査が空振りしていない
    expect(rules.length).toBeGreaterThan(10);
  });

  it('Given 区画の並び / When 規則を読む / Then 画面の骨組みと段の中は、区画どうしの間（--space-3）を gap で持つ（盤と脇の間は広い幅の縁と余白が持つ）', () => {
    expect(foundBody(rulesOf(css, '.dice-room'), '.dice-room')).toMatch(/gap:\s*var\(--space-3\);/);
    expect(foundBody(rulesOf(css, '.dice-workspace'), '.dice-workspace')).toMatch(/gap:\s*var\(--space-3\);/);
  });
});

describe('幅の段とトークンの約束', () => {
  it('Given ダイスの CSS / When @media を探す / Then 幅の境目を自前で持たない（段組みは部品が持つ。書くなら範囲構文だけ）。高さの条件は持たない（低い画面の詰めは #769 で無くした）', () => {
    const queries = [...code.matchAll(/@media\s*([^{]+)\{/g)].map((m) => m[1]!.trim());
    // 強制カラーは段組みでなく色の条件（#899）
    const allowed = [/^\(width (>=|<) (40|64|90)rem\)$/, /^\(forced-colors: active\)$/];
    expect(queries.filter((q) => !allowed.some((pattern) => pattern.test(q)))).toEqual([]);
    expect(queries.filter((q) => /height/.test(q))).toEqual([]);
    expect(queries.length).toBeGreaterThan(3);
  });

  it('Given ダイスの CSS / When 色と字の大きさを探す / Then 生の色（#・rgb・hsl）と px・rem の字の大きさを書かない', () => {
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/);
    const fontSizes = [...code.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]);
    expect(fontSizes.length).toBeGreaterThan(2);
    expect(fontSizes.filter((value) => !/^var\(--font-size-(xs|sm|base|lg|xl)\)$/.test(value ?? ''))).toEqual([]);
  });

  it('Given 押せる部品（伏せ振りのチェック） / When 規則を読む / Then 押せる大きさ（--tap-target）を下回らない', () => {
    // #769 レビュー 1 回目 8: つまみの見た目は 1 行ぶん（28px）に詰め、押せる範囲は本物の入力を上下へ広げて 44px 以上にする
    const hit = foundBody(rulesOf(css, '.dice-secret input'), '.dice-secret input');
    expect(hit).toMatch(/block-size:\s*var\(--tap-target\);/);
    expect(hit).toMatch(/inset-block:\s*calc\(\(1\.75rem - var\(--tap-target\)\) \/ 2\);/);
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
