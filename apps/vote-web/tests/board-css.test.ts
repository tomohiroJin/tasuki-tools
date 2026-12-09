/**
 * 得票板の CSS の契約（#765 のレビューの直し）。配置の結果は E2E（`vote-layout.spec.ts`）が測り、ここは**その結果を生む規則**を読む。
 * 規則が外れると、E2E の測定が緑のまま（測っていない幅・状態で）壊れるので、規則の形そのものを固定する。
 */
import { describe, expect, it } from 'vitest';
import { collectRules, foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';

const css = read('src/index.css');
/** コメントを除いた CSS */
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');

/** `@media <query> { ... }` の中身を、すべてつないで返す（同じ条件が何か所にあってもよい。入れ子は 1 段） */
function mediaBlock(query: string): string {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const start = code.indexOf(`@media ${query}`, from);
    if (start < 0) break;
    const open = code.indexOf('{', start);
    let depth = 0;
    let end = open;
    for (let i = open; i < code.length; i += 1) {
      if (code[i] === '{') depth += 1;
      if (code[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    out.push(code.slice(open + 1, end));
    from = end;
  }
  expect(out.length, `@media ${query} が無い`).toBeGreaterThan(0);
  return out.join('\n');
}

describe('高さの約束（広い幅は同じ・狭い幅は中身なり）', () => {
  it('Given 板と脇 / When 規則を読む / Then 板の下限は幅 64rem 以上だけにあり、狭い幅の板と脇には人工の下限を持たせない', () => {
    // 64rem 以上の @media の中に、板の高さの下限がある
    expect(mediaBlock('(width >= 64rem)')).toMatch(/\.vote-board\s*\{[^}]*min-block-size:\s*var\(--vote-board-min\);/);
    // それ以外（@media の外・40rem の中）の規則は、板と脇に min-block-size を持たない
    const outside = code.split(/@media \(width >= 64rem\)\s*\{/).map((part, n) => (n === 0 ? part : part.replace(/^[\s\S]*?\n\}\n/, ''))).join('');
    for (const selector of ['.vote-board', '.vote-side', '.vote-stage']) {
      for (const body of rulesOf(outside, selector)) expect(body, `${selector} に狭い幅の下限がある`).not.toMatch(/min-block-size/);
    }
  });

  it('Given 脇の幅 / When 規則を読む / Then 板との比で上限が決まる（文字を大きくしても脇が板より広くならない）', () => {
    // 下限（16rem）も板との比（40%）で抑える。文字 200% で 16rem が 512px になっても脇が板より広くならない（#765 の 2 回目）
    expect(mediaBlock('(width >= 64rem)')).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s*clamp\(\s*min\(\s*16rem,\s*40%\s*\),\s*32%,\s*20rem\s*\)/);
  });

  it('Given 広い幅の脇の二択の札 / When 規則を読む / Then 折り返せる（nowrap で末尾が欠けない）', () => {
    for (const body of rulesOf(mediaBlock('(width >= 64rem)'), '.vote-choice')) expect(body).not.toMatch(/white-space:\s*nowrap/);
  });

  it('Given 下の操作の帯 / When 規則を読む / Then 高さは大きいボタン分を持ち、「入れました」の札も同じ高さ（入れた後に帯が下がらない）', () => {
    expect(foundBody(rulesOf(code, '.vote-foot'), '.vote-foot')).toMatch(/min-block-size:\s*calc\(3\.25rem \+ var\(--space-3\) \+ 1px\);/);
    // 「入れました」は状態の表示（#765 の 3 回目）。ボタンの高さ（3.25rem）は持たず、帯の高さは `.vote-foot` が持つので、札になっても帯は動かない
    expect(foundBody(rulesOf(code, '.vote-done'), '.vote-done')).not.toMatch(/min-block-size:\s*3\.25rem;/);
  });

  it('Given 「入れました」 / When 規則を読む / Then ボタンの形（太い枠・丸薬・大きな高さ）を持たない小さな札で、帯の中で左に寄る', () => {
    const body = foundBody(rulesOf(code, '.vote-done'), '.vote-done');
    expect(body).not.toMatch(/border:\s*2px/);
    expect(body).not.toMatch(/border-radius:\s*var\(--radius-full\)/);
    expect(body).toMatch(/font-size:\s*var\(--font-size-sm\);/);
    // 狭い板で帯の子を全幅に伸ばす規則から外れる（全幅の帯はボタンに見える）。左に寄せるだけ
    for (const rule of collectRules(code)) {
      if (rule.selectors.some((s) => s.includes('.vote-foot > .vote-done'))) {
        expect(rule.body).not.toMatch(/flex:\s*1 1 auto|justify-content:\s*center/);
        expect(rule.body).toMatch(/align-self:\s*flex-start;/);
      }
    }
    expect(code).not.toMatch(/\.vote-foot > \.ui-button,\s*\.vote-foot > \.vote-done/);
  });

  it('Given 広い幅の板の高さの基準 / When 規則を読む / Then ふだんの投票中・開票（候補 10）に収まる値（39rem）で、作る画面の候補の欄は板の中で送る', () => {
    expect(code).toMatch(/--vote-board-min:\s*39rem;/);
    // 作る画面で候補の入力が増えても板を伸ばさない（主な面に高さの上限を置き、はみ出した分は面の中で送る）
    const wide = mediaBlock('(width >= 64rem)');
    expect(wide).toMatch(/\.vote-form-main\s*\{[^}]*max-block-size:\s*calc\(var\(--vote-board-min\)[^;]*\);[^}]*overflow-y:\s*auto;/);
  });

  it('Given 板が狭い広い幅（stage が 70rem 未満） / When 規則を読む / Then 板の高さの基準だけ 42rem に上げる（長い候補名が 3 行に折れても高さが跳ねない）', () => {
    expect(mediaBlock('(width >= 64rem)')).toMatch(/@container vote-stage \(width < 70rem\)\s*\{\s*\.vote-board\s*\{[^}]*--vote-board-min:\s*42rem;/);
    expect(foundBody(rulesOf(code, '.vote-stage'), '.vote-stage')).toMatch(/container:\s*vote-stage\s*\/\s*inline-size;/);
  });

  it('Given 開票の後の脇 / When 規則を読む / Then 中身の高さで上に寄り（板と同じ高さに伸ばさない）、残りは地のまま', () => {
    expect(mediaBlock('(width >= 64rem)')).toMatch(/\.vote-stage\[data-stage='closed'\]\s*>\s*\.vote-side\s*\{[^}]*align-self:\s*start;/);
  });

  it('Given 狭い板の候補の行 / When 規則を読む / Then 行は 4.25rem 以上（投票中の行と開票の行を同じ高さにする）。作る段階の欄の行も同じ', () => {
    expect(code).toMatch(/@container \(width < 30rem\)\s*\{\s*\.vote-row,\s*\.vote-option-row\s*\{[^}]*min-block-size:\s*4\.25rem;/);
    // 基本の行（広い板）は --vote-row。狭い板の規則は、基本の規則より後ろにある（同じ詳細度で後ろが勝つ）
    expect(code.lastIndexOf('min-block-size: 4.25rem;')).toBeGreaterThan(code.indexOf('.vote-option-row {'));
  });

  it('Given 作る段階の候補の欄 / When 規則を読む / Then 行は投票中の行と同じ高さで、7 個目からは 2 列に折る（投票中の行と同じ条件）', () => {
    expect(foundBody(rulesOf(code, '.vote-option-row'), '.vote-option-row')).toMatch(/min-block-size:\s*var\(--vote-row\);/);
    // 狭い幅（スタック）は板が 40rem 以上で、広い幅（右に脇）は板の高さを固定したまま 10 個を収めるため 30rem 以上で折る
    expect(code).toMatch(/@container \(width >= 40rem\)\s*\{\s*\.vote-option-rows\[data-many='true'\]\s*\{[^}]*repeat\(2,/);
    expect(code).toMatch(/@media \(width >= 64rem\)\s*\{\s*@container \(width >= 30rem\)\s*\{\s*\.vote-option-rows\[data-many='true'\]\s*\{[^}]*repeat\(2,/);
    expect(code).toMatch(/@container \(width >= 40rem\)\s*\{\s*\.vote-rows\[data-many='true'\]\s*\{[^}]*repeat\(2,/);
  });

  it('Given 開票の行の票数と割合 / When 規則を読む / Then 狭い板でも同じ行に収める（下の行へ回すのは 14rem 未満だけ）', () => {
    const narrow = code.match(/@container \(width < 20rem\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
    expect(narrow).toMatch(/\.vote-row\[data-result\]\s*\{[^}]*grid-template-columns:\s*auto minmax\(0, 1fr\) auto;/);
    expect(narrow).not.toMatch(/\.vote-num/);
    // 数と割合を縦に積む指定は 14rem 未満（文字 200%）の列の組み替えだけ。22rem 未満は同じ行のまま間を詰める
    expect(code).not.toMatch(/\.vote-num\s*\{[^}]*flex-direction:\s*column;/);
  });
});

describe('開票の行の三段の強弱（#765 の 3 回目）', () => {
  it('Given 開票の行 / When 規則を読む / Then 左は「候補名とその下のバッジ」・右は「票数と割合」で、割合は固定幅の別の列に置く', () => {
    // 左: 候補名の下にバッジ（横に詰めて並べない）
    expect(foundBody(rulesOf(code, '.vote-rowtext'), '.vote-rowtext')).toMatch(/display:\s*grid;/);
    // 右: 票数の列と割合の列を分け、割合の列は固定の幅（票数の桁が変わっても割合の位置が動かない）
    const num = foundBody(rulesOf(code, '.vote-num'), '.vote-num');
    expect(num).toMatch(/display:\s*grid;/);
    // 基本の規則の割合の列は 3em（狭い板の規則は別に 2.8em を持つので、基本の規則だけで確かめる）
    expect(rulesOf(code, '.vote-num').some((body) => /grid-template-columns:\s*auto\s+3em;/.test(body))).toBe(true);
    expect(num).toMatch(/column-gap:\s*var\(--space-4\);/);
  });

  it('Given 票数の数字 / When 規則を読む / Then 候補名（base）より強い xl の表示体で、「票」は小さく添える。2 列に折っても下げない', () => {
    const n = foundBody(rulesOf(code, '.vote-count-n'), '.vote-count-n');
    expect(n).toMatch(/font-size:\s*var\(--font-size-xl\);/);
    expect(n).toMatch(/font-family:\s*var\(--font-display\);/);
    expect(foundBody(rulesOf(code, '.vote-count-unit'), '.vote-count-unit')).toMatch(/font-size:\s*var\(--font-size-sm\);/);
    for (const body of rulesOf(code, ".vote-rows[data-many='true'] .vote-count-n")) expect(body).not.toMatch(/font-size/);
  });

  it('Given 脇の「入れた人」の人数 / When 規則を読む / Then 数字は金の縁の丸い札に大きく置き、分母と補足は小さく添える', () => {
    const n = foundBody(rulesOf(code, '.vote-people-n'), '.vote-people-n');
    expect(n).toMatch(/border-radius:\s*50%;/);
    expect(n).toMatch(/border:\s*2px solid var\(--gold-bright\);/);
    expect(n).toMatch(/font-size:\s*var\(--font-size-xl\);/);
    expect(foundBody(rulesOf(code, '.vote-people-of'), '.vote-people-of')).toMatch(/font-size:\s*var\(--font-size-base\);/);
  });
});

describe('見せ方の契約', () => {
  it('Given ひな形の札の候補の並び / When 規則を読む / Then どの幅でも隠さない（display: none を持たない）', () => {
    expect(code).not.toMatch(/\.vote-tpl-opts\s*\{[^}]*display:\s*none/);
    for (const rule of collectRules(code)) {
      if (rule.selectors.some((s) => s.includes('vote-tpl-opts'))) expect(rule.body).not.toMatch(/display:\s*none|visibility:\s*hidden/);
    }
  });

  it('Given 開票の行 / When ホバーの規則を読む / Then 押せる行（data-result の無い行）だけに付く', () => {
    const hover = collectRules(code).filter((rule) => rule.selectors.some((s) => s.includes('.vote-row') && s.includes(':hover')));
    expect(hover.length).toBeGreaterThan(0);
    for (const rule of hover) expect(rule.selectors.join(','), '開票の行にもホバーの輪が付く').toContain(':not([data-result])');
  });

  it('Given 選び方・見え方の二択 / When 規則を読む / Then 幅によらず等幅の横並び（画面の幅で縦横が逆転しない）', () => {
    const body = foundBody(rulesOf(code, '.vote-seg'), '.vote-seg');
    expect(body).toMatch(/grid-auto-flow:\s*column;/);
    expect(body).toMatch(/grid-auto-columns:\s*minmax\(0,\s*1fr\);/);
    expect(body).not.toMatch(/auto-fit|auto-fill/);
  });

  it('Given 割合の帯 / When 規則を読む / Then 0 から割合まで伸びる（@starting-style の 0）。長さの正本は --vote-share のまま', () => {
    expect(code).toMatch(/@starting-style\s*\{\s*\.vote-bar-fill\s*\{\s*inline-size:\s*0;\s*\}\s*\}/);
    expect(foundBody(rulesOf(code, '.vote-bar-fill'), '.vote-bar-fill')).toMatch(/transition:\s*inline-size/);
  });

  it('Given 始め方の切り替えと二択 / When 規則を読む / Then 選んでいない側は線そのものを持たない（透明の線は強制カラーで色が付く）。選んだ側は線と丸い印', () => {
    for (const selector of ['.vote-tab', '.vote-tab > span', '.vote-choice']) {
      for (const body of rulesOf(code, selector)) expect(body, `${selector} が透明の線を持つ`).not.toMatch(/border[a-z-]*:[^;]*transparent/);
    }
    expect(code).toMatch(/\.vote-tab:has\(> \.vote-native:checked\) > span\s*\{[^}]*border-block-end:\s*3px solid/);
    expect(code).toMatch(/\.vote-tab:has\(> \.vote-native:checked\) > span::before\s*\{[^}]*border-radius:\s*50%/);
    expect(code).toMatch(/\.vote-choice:has\(> \.vote-native:checked\)\s*\{[^}]*border-block-end:\s*3px solid/);
  });

  it('Given 選んだ行・最多の行 / When 規則を読む / Then 強制カラー用の透明の内枠を持つ（外の縁と合わせて二重線）', () => {
    expect(code).toMatch(/\.vote-row\[data-on='true'\]::after,\s*\.vote-row\[data-top='true'\]::after\s*\{[^}]*border:\s*2px solid transparent;/);
  });

  it('Given 「選んだ／あなたの票」と封の印 / When 規則を読む / Then 字は折り返せて、印は字の大きさに合わせる（文字を大きくしても欠けない）', () => {
    const state = foundBody(rulesOf(code, '.vote-state'), '.vote-state');
    expect(state).toMatch(/flex-wrap:\s*wrap;/);
    expect(state).not.toMatch(/white-space:\s*nowrap/);
    expect(foundBody(rulesOf(code, '.vote-seal'), '.vote-seal')).toMatch(/inline-size:\s*2\.4em;/);
  });

  it('Given 操作に要る説明 / When 規則を読む / Then 添え書きも案内の一言も base（14px 以上）、割合の字は濃い字（coal）にする', () => {
    expect(foundBody(rulesOf(code, '.vote-hint'), '.vote-hint')).toMatch(/font-size:\s*var\(--font-size-base\);/);
    expect(foundBody(rulesOf(code, '.vote-foot-note'), '.vote-foot-note')).toMatch(/font-size:\s*var\(--font-size-base\);/);
    expect(foundBody(rulesOf(code, '.vote-pct'), '.vote-pct')).toMatch(/color:\s*var\(--coal\);/);
  });
});
