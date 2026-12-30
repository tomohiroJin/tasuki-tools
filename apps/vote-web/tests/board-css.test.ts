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

  it('Given 広い幅の板の高さの基準 / When 規則を読む / Then 15〜20 字の候補 10 個の投票中・開票（651px 以下）に収まる値（41rem = 656px）で、作る画面の候補の欄は板の中で送らない（板が伸びる）', () => {
    expect(foundBody(rulesOf(code, '.vote-stage'), '.vote-stage')).toMatch(/--vote-board-min:\s*41rem;/);
    // 作る画面の主な面は送る面にしない（送る面だと、「始める」で出る理由・足した欄が面の外で見えず、面の下に空きが残る。#765 の 4 回目）
    for (const body of rulesOf(code, '.vote-form-main')) {
      expect(body).not.toMatch(/max-block-size|overflow/);
    }
  });

  it('Given 板が狭い広い幅（stage が 64rem 未満） / When 規則を読む / Then 板の高さの基準だけ 48rem（768px）に上げる（15〜20 字の候補名が 3 行に折れて開票が 757px になっても高さが跳ねない）', () => {
    expect(mediaBlock('(width >= 64rem)')).toMatch(/@container vote-stage \(width < 64rem\)\s*\{\s*\.vote-board\s*\{[^}]*--vote-board-min:\s*48rem;/);
    expect(foundBody(rulesOf(code, '.vote-stage'), '.vote-stage')).toMatch(/container:\s*vote-stage\s*\/\s*inline-size;/);
  });

  it('Given 文字を大きくして枠が狭い（rem で 56 未満） / When 規則を読む / Then 脇は板の下へ送り、板の高さの基準も持たない。2 列に折る広い幅の規則は枠が 56rem 以上のときだけ', () => {
    expect(foundBody(rulesOf(code, '.vote-room'), '.vote-room')).toMatch(/container:\s*vote-room\s*\/\s*inline-size;/);
    const wide = mediaBlock('(width >= 64rem)');
    expect(wide).toMatch(/@container vote-room \(width < 56rem\)\s*\{\s*\.vote-stage\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);[^}]*\}\s*\.vote-board\s*\{[^}]*min-block-size:\s*0;/);
    // 脇を下へ送る幅（枠が 56rem 未満）より後ろに書く（同じ詳細度で後ろが勝つ）
    expect(wide.indexOf('@container vote-room (width < 56rem)')).toBeGreaterThan(wide.indexOf('min-block-size: var(--vote-board-min)'));
    expect(wide).toMatch(/@container vote-room \(width >= 56rem\)\s*\{\s*@container \(width >= 30rem\)\s*\{\s*\.vote-rows\[data-many='true'\]\s*\{[^}]*repeat\(2,/);
  });

  it('Given 候補の行 / When 規則を読む / Then 広い幅の行は 4.25rem・幅 320（板が 20rem 未満）の行は 5.25rem で、投票中と開票で行の高さを揃える。下の余白も同じ', () => {
    expect(mediaBlock('(width >= 64rem)')).toMatch(/\.vote-stage\s*\{[^}]*--vote-row:\s*4\.25rem;/);
    // 作る段階の候補の欄の行（`.vote-option-row`）も同じ 5.25rem にする（作る → 投票中の高さの差を 48px に収める。#765 の 5 回目）
    expect(code).toMatch(/@container \(width < 20rem\)\s*\{\s*\.vote-row,\s*\.vote-option-row\s*\{[^}]*min-block-size:\s*5\.25rem;/);
    // 狭い板の帯（列）の高さの下限は、案内 1 行＋大きいボタン（入れた後の小さな札で縮まない）
    expect(code).toMatch(/@container \(width < 30rem\)\s*\{\s*\.vote-foot\s*\{[^}]*flex-direction:\s*column;[^}]*min-block-size:\s*calc\(3\.25rem \+ var\(--space-3\) \* 2 \+ 1px \+ 1\.4 \* var\(--font-size-base\)\);/);
    // 狭い板の帯は上から詰める（space-between のままだと「入れました」の札だけが下端に付き、案内との間に穴が空く。#765 の 6 回目）
    expect(code).toMatch(/@container \(width < 30rem\)\s*\{\s*\.vote-foot\s*\{[^}]*flex-direction:\s*column;[^}]*justify-content:\s*flex-start;/);
    // 下の余白（帯と字が触れない分）は投票中の行も持つ（開票で字の位置・行の高さが動かない）
    expect(foundBody(rulesOf(code, '.vote-row'), '.vote-row')).toMatch(/padding-block:\s*var\(--space-1\) calc\(var\(--space-3\) \+ var\(--space-1\)\);/);
    expect(foundBody(rulesOf(code, ".vote-row[data-result]"), ".vote-row[data-result]")).not.toMatch(/padding-block/);
  });

  it('Given 開票の行の左の列 / When 規則を読む / Then 列は行の幅で決め（折れない札が列を押し広げない）、札は折り返せる', () => {
    expect(foundBody(rulesOf(code, '.vote-rowtext'), '.vote-rowtext')).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\);/);
    expect(foundBody(rulesOf(code, '.vote-badge'), '.vote-badge')).not.toMatch(/white-space:\s*nowrap/);
    // 文字 200% の狭い板（14rem 未満）は、票数の列を行の全幅で字の下へ置く
    expect(code).toMatch(/@container \(width < 14rem\)[\s\S]*?\.vote-row\[data-result\] > \.vote-num\s*\{[^}]*grid-column:\s*1 \/ -1;/);
  });

  it('Given 作る段階 / When 幅 64rem 未満の規則を読む / Then 2 列に折る幅は欄の行の間を開け、板の下に積む幅（40rem 未満）は脇に最小の高さを持たせる（作る → 投票中 → 開票の差を 48px に収める）', () => {
    expect(mediaBlock('(width < 64rem)')).toMatch(/@container \(width >= 40rem\)\s*\{\s*\.vote-option-rows\[data-many='true'\]\s*\{[^}]*row-gap:\s*var\(--space-4\);/);
    expect(mediaBlock('(width < 40rem)')).toMatch(/\.vote-stage\[data-stage='form'\]\s*>\s*\.vote-side\s*\{[^}]*min-block-size:\s*15rem;/);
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
    expect(code).toMatch(/@media \(width >= 64rem\)\s*\{\s*@container vote-room \(width >= 56rem\)\s*\{\s*@container \(width >= 30rem\)\s*\{\s*\.vote-option-rows\[data-many='true'\]\s*\{[^}]*repeat\(2,/);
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

describe('持ち票の行と帯（#423）', () => {
  const open = '.vote-row[data-dots]:not([data-result])';
  const oneRow = `.vote-rows:not([data-many='true']) > ${open}`;

  it('Given 持ち票の投票中の行 / When 規則を読む / Then 開票の帯の余白を取らず上下を同じにして中身を中央に置き、固有の高さの下限を持たない', () => {
    const body = foundBody(rulesOf(code, open), open);
    expect(body).toMatch(/padding-block:\s*var\(--space-2\);/);
    expect(body).toMatch(/align-content:\s*center;/);
    expect(foundBody(rulesOf(code, oneRow), oneRow)).toMatch(/padding-block:\s*var\(--space-1\);/);
    // 投票中の行の高さは普通の行（--vote-row・狭い板の 4.25rem / 5.25rem）のまま。開票の行だけは下限を外して中身なり
    const result = '.vote-row[data-dots][data-result]';
    expect(foundBody(rulesOf(code, result), result)).toMatch(/min-block-size:\s*0;/);
    for (const rule of collectRules(code)) {
      if (rule.selectors.some((s) => s.includes('.vote-row[data-dots]') && !s.includes('[data-result]:not') && !s.endsWith('[data-result]'))) expect(rule.body).not.toMatch(/min-block-size/);
    }
  });

  it('Given 広い行の開票 / When 規則を読む / Then 札は候補名と同じ段に並び、名前の段はその下', () => {
    const text = ".vote-rows:not([data-many='true']) > .vote-row[data-dots][data-result] > .vote-rowtext";
    expect(foundBody(rulesOf(code, text), text)).toMatch(/display:\s*flex;[\s\S]*flex-wrap:\s*wrap;/);
    expect(foundBody(rulesOf(code, `${text} > .vote-tally-names`), 'names')).toMatch(/flex-basis:\s*100%;/);
  });

  it('Given [−] 数 [+] / When 規則を読む / Then 押せる大きさを下回らず、数の幅と丸の印の場所は固定（押しても [−] [+] が動かない）', () => {
    expect(foundBody(rulesOf(code, '.vote-step-btn'), '.vote-step-btn')).toMatch(/min-width:\s*var\(--tap-target\);/);
    // 続けて押すボタンなので、2 度打ちの拡大を起こさない
    expect(foundBody(rulesOf(code, '.vote-step-btn'), '.vote-step-btn')).toMatch(/touch-action:\s*manipulation;/);
    expect(foundBody(rulesOf(code, '.vote-step-n'), '.vote-step-n')).toMatch(/min-inline-size:\s*2\.2ch;/);
    expect(foundBody(rulesOf(code, '.vote-pips'), '.vote-pips')).toMatch(/inline-size:\s*3\.5rem;/);
  });

  it('Given 象牙の札の上の [−] と押せない [−] [+] / When 規則を読む / Then [−] は枠だけ、押せないものは地が透明で破線（灰色の塊にしない）', () => {
    const minus = foundBody(rulesOf(code, '.vote-row .vote-step-btn--minus'), 'minus');
    expect(minus).toMatch(/background:\s*transparent;/);
    expect(minus).toMatch(/border:\s*2px solid var\(--coal-soft\);/);
    const off = foundBody(rulesOf(code, ".vote-row .vote-step-btn[aria-disabled='true']"), 'off');
    expect(off).toMatch(/background:\s*transparent;/);
    expect(off).toMatch(/border:\s*1px dashed var\(--coal-soft\);/);
    expect(off).toMatch(/color:\s*var\(--coal-soft\);/);
    expect(off).toMatch(/filter:\s*none;/);
  });

  it('Given 帯を下端に留める狭い板 / When 規則を読む / Then 字を 1 段下げ、ボタンは 44px の高さにして帯を低くする', () => {
    const narrow = code.match(/@container \(width < 30rem\)\s*\{\s*\.vote-stage\[data-sticky\][\s\S]*?\n\}/)?.[0] ?? '';
    expect(narrow).toMatch(/\.vote-foot-note\s*\{[^}]*font-size:\s*var\(--font-size-sm\);/);
    expect(narrow).toMatch(/\.ui-button\s*\{[^}]*min-height:\s*var\(--tap-target\);/);
  });

  it('Given 持ち票の見出し / When 規則を読む / Then 2 行になる幅では、語の途中で折らない', () => {
    expect(foundBody(rulesOf(code, '.vote-legend[data-dots]'), 'legend')).toMatch(/word-break:\s*auto-phrase;/);
  });

  it('Given 文字を大きくして板が極端に狭い（14rem 未満） / When 規則を読む / Then 帯を留めない（留めた帯が画面の大半を覆う）', () => {
    expect(code).toMatch(/@container \(width < 14rem\)\s*\{\s*\.vote-stage\[data-sticky\] \.vote-foot\s*\{\s*position:\s*static;/);
    // 留める規則より後ろに書く（同じ詳細度で後ろが勝つ）
    expect(code.indexOf('position: static;')).toBeGreaterThan(code.indexOf('position: sticky;'));
  });

  it('Given 背の低い画面（拡大した画面・文字の大きい横向き） / When 規則を読む / Then 帯を留めず、移った先の余白も取らない', () => {
    const low = mediaBlock('(height < 24rem)');
    expect(low).toMatch(/\.vote-stage\[data-sticky\] \.vote-foot\s*\{\s*position:\s*static;/);
    expect(low).toMatch(/html:has\(\.vote-stage\[data-sticky\]\)\s*\{\s*scroll-padding-block-end:\s*auto;/);
    // 留める規則と余白の規則より後ろに書く（同じ詳細度で後ろが勝つ）
    expect(code.indexOf('@media (height < 24rem)')).toBeGreaterThan(code.indexOf('scroll-padding-block-end: 12rem;'));
  });

  it('Given 下端に留める帯 / When 規則を読む / Then 足した下の余白は板の下の余白を同じだけ減らし、帯の下限も上げる（板の高さを変えない）', () => {
    expect(foundBody(rulesOf(code, '.vote-stage[data-sticky] .vote-board'), 'board')).toMatch(/padding-block-end:\s*calc\(var\(--space-4\) - var\(--space-2\)\);/);
    expect(code).toMatch(/:where\(\.vote-stage\[data-sticky\]\) \.vote-foot\[data-dots\]\s*\{\s*min-block-size:\s*calc\(3\.25rem \+ var\(--space-3\) \+ var\(--space-2\) \+ 1px\);/);
  });

  it('Given 候補の多い持ち票 / When 規則を読む / Then 帯を下端に留め、移った先が隠れない余白を取る', () => {
    const foot = foundBody(rulesOf(code, '.vote-stage[data-sticky] .vote-foot'), '.vote-stage[data-sticky] .vote-foot');
    expect(foot).toMatch(/position:\s*sticky;/);
    expect(foot).toMatch(/inset-block-end:\s*0;/);
    expect(foundBody(rulesOf(code, 'html:has(.vote-stage[data-sticky])'), 'scroll-padding')).toMatch(/scroll-padding-block-end:/);
    // grid の行の中では留まらない
    expect(foundBody(rulesOf(code, '.vote-stage[data-sticky] .vote-board-body'), 'body')).toMatch(/display:\s*flex;/);
  });
});

describe('持ち出しのボタン（#763 の約束・8 回目の直し）', () => {
  it('Given 脇の持ち出し / When 規則を読む / Then 2 つのボタンは字の幅のまま（脇の 100% 指定を打ち消す）', () => {
    expect(code).toMatch(/\.vote-side \.vote-export-actions \.ui-button\s*\{[^}]*inline-size:\s*auto;/);
  });

  // #765 は「2 つのボタン 1 行ぶん」の下限（`min-block-size`）で、開票の前後の高さを揃えていた。持ち帰りの帯（添え書きつきで約 187〜214px）が入ると足りないので、
  // 同じ部品を見えない形で開票の前の脇の末尾に重ねて、同じ高さを取る（#766 の 9 回目。同じ意味：開票の前後で跳ねない）
  it('Given 脇が板の下へ回る幅 / When 規則を読む / Then 開票の前の脇の末尾に重ねた見えない持ち出しの場所は、64rem 未満と、文字を大きくして脇が下へ回る幅だけ出る（見えず・触れない）', () => {
    const hidden = foundBody(rulesOf(code, '.vote-export-space'), '.vote-export-space');
    expect(hidden).toMatch(/display:\s*none;/);
    expect(hidden).toMatch(/visibility:\s*hidden;/);
    expect(hidden).toMatch(/pointer-events:\s*none;/);
    expect(hidden).toMatch(/opacity:\s*0;/);
    expect(code).toMatch(/@media \(width < 64rem\)\s*\{\s*\.vote-export-space\s*\{\s*display:\s*grid;/);
    expect(code).toMatch(/@container vote-room \(width < 56rem\)\s*\{\s*\.vote-export-space\s*\{\s*display:\s*grid;/);
  });

  it('Given 脇の末尾 / When 規則を読む / Then 末尾の中身と見えない場所は同じ格子の同じ場所に重なる（高いほうの高さになる）。固定の高さの下限（min-block-size）は持ち出しの帯に持たない', () => {
    expect(foundBody(rulesOf(code, '.vote-side-tail'), '.vote-side-tail')).toMatch(/display:\s*grid;/);
    expect(foundBody(rulesOf(code, '.vote-side-tail > *'), '.vote-side-tail > *')).toMatch(/grid-area:\s*1\s*\/\s*1;/);
    expect(code).not.toMatch(/\.vote-side \.vote-export-actions\s*\{[^}]*min-block-size/);
  });
});
