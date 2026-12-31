/**
 * 始める形（設計 §4.1・#765）。問いは書かなくてよい。ひな形を 1 回押すだけで始まる。
 * 自分で書くときは、候補（2〜10 個）を書いて「始める」。送る前に前後の空白を落とし、長さ・重複・空の候補は送らずに理由を示す。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MAX_OPTIONS, MAX_QUESTION_LENGTH } from '@tasuki/vote-core';
import { OpenForm } from '../src/components/OpenForm';
import {
  ADD_OPTION,
  KIND_LABEL,
  KIND_LEGEND,
  MODE_OWN,
  MODE_TEMPLATE,
  OPEN_BUTTON,
  OPEN_HEADING,
  OPEN_LEAD,
  OPTIONS_LEGEND,
  QUESTION_HINT,
  QUESTION_LABEL,
  QUESTION_OPTIONAL,
  QUESTION_PLACEHOLDER,
  TEMPLATES_LABEL,
  TEMPLATE_ENTER_NOTE,
  TEMPLATE_FOOT_NOTE,
  VISIBILITY_LABEL,
  VISIBILITY_LEGEND,
  optionLabel,
  problemOptionDuplicate,
  problemOptionEmpty,
  problemQuestionLong,
  removeOptionLabel,
} from '../src/copy';
import { TEMPLATES } from '../src/templates';

function renderForm(over: { canOperate?: boolean; sending?: boolean; onCancel?: () => void } = {}) {
  const onOpen = vi.fn();
  render(<OpenForm canOperate={over.canOperate ?? true} sending={over.sending ?? false} onOpen={onOpen} onCancel={over.onCancel} />);
  return { onOpen };
}

const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};
const submit = (): void => {
  fireEvent.click(screen.getByRole('button', { name: OPEN_BUTTON }));
};
const own = (): void => {
  fireEvent.click(screen.getByRole('radio', { name: MODE_OWN }));
};
const template = (title: string): HTMLElement => within(screen.getByRole('group', { name: TEMPLATES_LABEL })).getByRole('button', { name: title });

describe('始める形（ひな形で始める）', () => {
  it('Given 最初 / When 見る / Then 問いは任意（例と添え書き）、ひな形の札が 7 つ、選び方と見え方は 1 つ選ぶ・匿名', () => {
    renderForm();
    const question = screen.getByLabelText(QUESTION_LABEL);
    expect(question).toHaveValue('');
    expect(question).toHaveAttribute('placeholder', QUESTION_PLACEHOLDER);
    expect(question).toHaveAccessibleDescription(QUESTION_HINT);
    expect(screen.getByText(QUESTION_OPTIONAL)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: MODE_TEMPLATE })).toBeChecked();
    expect(within(screen.getByRole('group', { name: TEMPLATES_LABEL })).getAllByRole('button').map((b) => b.textContent)).toHaveLength(TEMPLATES.length);
    expect(within(screen.getByRole('group', { name: KIND_LEGEND })).getByRole('radio', { name: KIND_LABEL.single })).toBeChecked();
    expect(within(screen.getByRole('group', { name: VISIBILITY_LEGEND })).getByRole('radio', { name: VISIBILITY_LABEL.anonymous })).toBeChecked();
    // 候補の欄は「自分で書く」に切り替えるまで出ない
    expect(screen.queryByRole('group', { name: OPTIONS_LEGEND })).toBeNull();
  });

  it('Given 問いが空 / When ひな形「はい／いいえ」を 1 回押す / Then その場で、空の問いと候補（はい・いいえ）・既定の 1 つ選ぶ・匿名で始める', () => {
    const { onOpen } = renderForm();
    fireEvent.click(template('はい／いいえ'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ question: '', options: ['はい', 'いいえ'], multiple: false, visibility: 'anonymous' });
  });

  it('Given 問いと選び方・見え方を書き換えた / When ひな形を押す / Then その時点の欄の値で始める（問いの前後の空白は落とす）', () => {
    const { onOpen } = renderForm();
    type(QUESTION_LABEL, '  どれが好き ');
    fireEvent.click(screen.getByRole('radio', { name: KIND_LABEL.multiple }));
    fireEvent.click(screen.getByRole('radio', { name: VISIBILITY_LABEL.named }));
    fireEvent.click(template('A／B／C'));
    expect(onOpen).toHaveBeenCalledWith({ question: 'どれが好き', options: ['A', 'B', 'C'], multiple: true, visibility: 'named' });
  });

  it.each(TEMPLATES.map((t) => [t.title, t.options] as const))('Given ひな形「%s」 / When 押す / Then 候補はひな形のとおり', (title, options) => {
    const { onOpen } = renderForm();
    fireEvent.click(template(title));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ options: [...options] }));
  });

  it('Given ひな形の札 / When 読み上げの名前と補足を見る / Then 名前は題だけ、補足に候補（1〜5 は両端の意味つき）', () => {
    renderForm();
    expect(template('1〜5')).toHaveAccessibleDescription('1・2・3・4・5（1 が弱い・5 が強い）');
    expect(template('同意／反対')).toHaveAccessibleDescription('同意・反対・どちらでもない');
  });

  it('Given 長すぎる問い / When ひな形を押す / Then 送らずに、問いが長すぎると示し、欄に印を付ける', () => {
    const { onOpen } = renderForm();
    type(QUESTION_LABEL, 'あ'.repeat(MAX_QUESTION_LENGTH + 1));
    expect(screen.getByRole('alert')).toHaveTextContent(problemQuestionLong(MAX_QUESTION_LENGTH));
    fireEvent.click(template('A／B'));
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getByLabelText(QUESTION_LABEL)).toHaveAttribute('aria-invalid', 'true');
  });

  it('Given 送信中・切断中 / When 見る / Then ひな形は押せない（二重に送らない）', () => {
    const { onOpen } = renderForm({ sending: true });
    expect(template('はい／いいえ')).toBeDisabled();
    fireEvent.click(template('はい／いいえ'));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('Given 切断中 / When 見る / Then ひな形は押せない', () => {
    renderForm({ canOperate: false });
    expect(template('はい／いいえ')).toBeDisabled();
  });

  it('Given 開票後に開いた / When 見る / Then 「結果に戻る」と、結果が消える注意が出る', () => {
    const onCancel = vi.fn();
    renderForm({ onCancel });
    fireEvent.click(screen.getByRole('button', { name: '結果に戻る' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('始める形（自分で書く）', () => {
  it('Given 自分で書く / When 切り替える / Then 候補の欄が 2 つ（例つき）と「候補を足す」が出て、「始める」が出る', () => {
    renderForm();
    expect(screen.queryByRole('button', { name: OPEN_BUTTON })).toBeNull();
    own();
    expect(screen.getByLabelText(optionLabel(1))).toHaveValue('');
    expect(screen.getByLabelText(optionLabel(1))).toHaveAttribute('placeholder', '例: そば');
    expect(screen.getByLabelText(optionLabel(2))).toHaveAttribute('placeholder', '例: カレー');
    expect(screen.queryByLabelText(optionLabel(3))).toBeNull();
    expect(screen.getByRole('group', { name: OPTIONS_LEGEND })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeInTheDocument();
  });

  it('Given 書いた / When 始める / Then 前後の空白を落として、型と見え方つきで渡す', () => {
    const { onOpen } = renderForm();
    own();
    type(QUESTION_LABEL, '  お昼は ');
    type(optionLabel(1), ' そば');
    type(optionLabel(2), 'カレー ');
    fireEvent.click(screen.getByRole('radio', { name: KIND_LABEL.multiple }));
    fireEvent.click(screen.getByRole('radio', { name: VISIBILITY_LABEL.named }));
    submit();
    expect(onOpen).toHaveBeenCalledWith({ question: 'お昼は', options: ['そば', 'カレー'], multiple: true, visibility: 'named' });
  });

  it('Given 問いを書かない / When 候補だけ書いて始める / Then 問い無しで始まる', () => {
    const { onOpen } = renderForm();
    own();
    type(optionLabel(1), 'そば');
    type(optionLabel(2), 'カレー');
    submit();
    expect(onOpen).toHaveBeenCalledWith({ question: '', options: ['そば', 'カレー'], multiple: false, visibility: 'anonymous' });
  });

  it('Given 候補が空のまま / When 始める / Then 送らずに、空の候補を示す（問いが空なのは理由にしない）', () => {
    const { onOpen } = renderForm();
    own();
    expect(screen.queryByText(problemOptionEmpty(1))).toBeNull();
    submit();
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getByText(problemOptionEmpty(1))).toBeInTheDocument();
    expect(screen.getByLabelText(QUESTION_LABEL)).not.toHaveAttribute('aria-invalid');
  });

  it('Given 長すぎる問いと重複した候補 / When 書いている途中 / Then 押す前から理由を示し、押しても送らない', () => {
    const { onOpen } = renderForm();
    own();
    type(QUESTION_LABEL, 'あ'.repeat(MAX_QUESTION_LENGTH + 1));
    type(optionLabel(1), 'そば');
    type(optionLabel(2), ' そば');
    expect(screen.getByText(problemQuestionLong(MAX_QUESTION_LENGTH))).toBeInTheDocument();
    expect(screen.getByText(problemOptionDuplicate(2))).toBeInTheDocument();
    // 長すぎる問いの欄にも印が付く（#573 のレビュー: この分岐を外しても緑だった）
    expect(screen.getByLabelText(QUESTION_LABEL)).toHaveAttribute('aria-invalid', 'true');
    submit();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('Given 自分で書く / When 「候補を足す」を押す / Then 足した欄へフォーカスを移し、画面に入れる（ページが動かなければ押下を止めない）', () => {
    renderForm();
    own();
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    try {
      fireEvent.click(screen.getByRole('button', { name: ADD_OPTION }));
      expect(screen.getByLabelText(optionLabel(3))).toHaveFocus();
      expect(scrolled).toEqual([screen.getByLabelText(optionLabel(3))]);
      expect(document.querySelector('.vote-open')).not.toHaveAttribute('data-guard');
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('Given 足した欄を画面に入れるためにページが動く / When 「候補を足す」を押す / Then 少しの間は押下を受け付けない（二度押しの 2 回目が、ずれて来た「消す」に当たらない）', () => {
    vi.useFakeTimers();
    renderForm();
    own();
    Element.prototype.scrollIntoView = () => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 120 });
    };
    try {
      fireEvent.click(screen.getByRole('button', { name: ADD_OPTION }));
      const form = document.querySelector('.vote-open')!;
      expect(form).toHaveAttribute('data-guard');
      // 止めた押下で、足した欄のフォーカスが外れない
      expect(fireEvent.mouseDown(form)).toBe(false);
      act(() => void vi.advanceTimersByTime(500));
      expect(form).not.toHaveAttribute('data-guard');
      expect(fireEvent.mouseDown(form)).toBe(true);
    } finally {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      vi.useRealTimers();
    }
  });

  it('Given 「候補を足す」の直後 / When 足した欄で Enter（二度押しの 2 回目） / Then 送らない。少し後の Enter と「始める」を直に押すのは今までどおり', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    try {
      const { onOpen } = renderForm();
      own();
      type(optionLabel(1), 'そば');
      type(optionLabel(2), 'カレー');
      // 足していない間の Enter は止めない。押し続けの繰り返しは、いつでも止める
      expect(fireEvent.keyDown(screen.getByLabelText(optionLabel(2)), { key: 'Enter' })).toBe(true);
      expect(fireEvent.keyDown(screen.getByLabelText(optionLabel(2)), { key: 'Enter', repeat: true })).toBe(false);
      fireEvent.click(screen.getByRole('button', { name: ADD_OPTION }));
      // jsdom は欄の Enter からの送信を起こさないので、既定の動きを止めたかを見る
      const enter = (): boolean => fireEvent.keyDown(screen.getByLabelText(optionLabel(3)), { key: 'Enter' });
      expect(enter()).toBe(false);
      act(() => void vi.advanceTimersByTime(499));
      expect(enter()).toBe(false);
      act(() => void vi.advanceTimersByTime(1));
      expect(enter()).toBe(true);
      // ほかの字の打鍵は、直後でも止めない
      fireEvent.click(screen.getByRole('button', { name: ADD_OPTION }));
      expect(fireEvent.keyDown(screen.getByLabelText(optionLabel(4)), { key: 'a' })).toBe(true);
      type(optionLabel(3), 'パン');
      type(optionLabel(4), 'すし');
      submit();
      expect(onOpen).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Given 候補 / When 足す・消す / Then 10 個で足せなくなり、2 個で消せなくなる', () => {
    renderForm();
    own();
    expect(screen.getByRole('button', { name: removeOptionLabel(1) })).toBeDisabled();
    for (let i = 2; i < MAX_OPTIONS; i += 1) fireEvent.click(screen.getByRole('button', { name: ADD_OPTION }));
    expect(screen.getByLabelText(optionLabel(MAX_OPTIONS))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ADD_OPTION })).toBeDisabled();
    type(optionLabel(1), 'いち');
    fireEvent.click(screen.getByRole('button', { name: removeOptionLabel(1) }));
    expect(screen.queryByLabelText(optionLabel(MAX_OPTIONS))).toBeNull();
    expect(screen.getByLabelText(optionLabel(1))).toHaveValue('');
  });

  it('Given 送信中 / When 見る / Then 「始める」は押せない（二重に送らない）', () => {
    const { onOpen } = renderForm({ sending: true });
    own();
    type(optionLabel(1), 'そば');
    type(optionLabel(2), 'カレー');
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeDisabled();
    submit();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('Given 切断中 / When 見る / Then 「始める」は押せない', () => {
    renderForm({ canOperate: false });
    own();
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeDisabled();
  });

  // #573 のレビュー: 理由が目でしか分からず、読み上げでは「始める」を押しても何も起きないように聞こえた
  it('Given 空の形 / When 始める / Then 理由は alert で読み上げられ、空の候補の欄は aria-invalid になる', () => {
    renderForm();
    own();
    expect(screen.queryByRole('alert')).toBeNull();
    submit();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(problemOptionEmpty(1));
    expect(screen.getByLabelText(optionLabel(1))).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(optionLabel(2))).toHaveAttribute('aria-invalid', 'true');
  });

  it('Given 重なる候補 / When 書く / Then 重なった方の欄だけが aria-invalid になる', () => {
    renderForm();
    own();
    type(optionLabel(1), 'A');
    type(optionLabel(2), 'A');
    expect(screen.getByRole('alert')).toHaveTextContent(problemOptionDuplicate(2));
    expect(screen.getByLabelText(optionLabel(1))).not.toHaveAttribute('aria-invalid');
    expect(screen.getByLabelText(optionLabel(2))).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(QUESTION_LABEL)).not.toHaveAttribute('aria-invalid');
  });
});

describe('始める形（高さと見せ方の直し・#765 のレビュー）', () => {
  it('Given 最初 / When 段階の見出しを見る / Then 段階の札・見出し・短い説明が 1 行（同じ箱）にあり、見出しは h2 の 1 つだけ', () => {
    const { container } = render(<OpenForm canOperate sending={false} onOpen={vi.fn()} />);
    const bar = container.querySelector('.vote-head .vote-stagebar');
    expect(bar).not.toBeNull();
    expect(within(bar as HTMLElement).getByRole('heading', { level: 2, name: OPEN_HEADING })).toBeInTheDocument();
    expect(bar).toHaveTextContent(OPEN_LEAD);
    expect(container.querySelector('.vote-head')?.querySelectorAll('h2')).toHaveLength(1);
  });

  it('Given 結果から作り直す（結果に戻る口がある） / When 段階の見出しを見る / Then 短い説明は出さない（戻る口と置き換えの注意で 1 行を使う。広い幅で段階の見出しが 2 行に折れない）', () => {
    const { container } = render(<OpenForm canOperate sending={false} onOpen={vi.fn()} onCancel={vi.fn()} />);
    const bar = container.querySelector('.vote-head .vote-stagebar');
    expect(bar).not.toHaveTextContent(OPEN_LEAD);
    expect(container.querySelector('.vote-lead')).toBeNull();
    expect(within(bar as HTMLElement).getByRole('button', { name: '結果に戻る' })).toBeInTheDocument();
  });

  it('Given ひな形の札 / When 候補の並びを見る / Then 7 枚すべての札の中に候補の並びが出ている（隠さない）', () => {
    const { container } = render(<OpenForm canOperate sending={false} onOpen={vi.fn()} />);
    const opts = [...container.querySelectorAll('.vote-tpl-opts')];
    expect(opts).toHaveLength(TEMPLATES.length);
    for (const [i, el] of opts.entries()) expect(el.textContent ?? '').toContain(TEMPLATES[i]!.options[0]!);
  });

  it('Given ひな形で始めるまま / When 問いの欄で Enter を押す / Then 何も送らず、ひな形のボタンを押すと始まると一言で案内する（読み上げの status）', () => {
    const { onOpen } = renderForm();
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(TEMPLATE_FOOT_NOTE);
    fireEvent.submit(screen.getByLabelText(QUESTION_LABEL).closest('form')!);
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent(TEMPLATE_ENTER_NOTE);
    // 始め方を替えたら、案内は元へ戻る
    own();
    fireEvent.click(screen.getByRole('radio', { name: MODE_TEMPLATE }));
    expect(screen.getByRole('status')).toHaveTextContent(TEMPLATE_FOOT_NOTE);
  });

  it('Given 自分で書く / When 見る / Then 「候補を足す」は候補の見出しと同じ行（欄の下でなく上）にあり、7 個目からは 2 列の印（data-many）が付く', () => {
    const { container } = render(<OpenForm canOperate sending={false} onOpen={vi.fn()} />);
    own();
    const head = container.querySelector('.vote-own-head')!;
    expect(within(head as HTMLElement).getByRole('button', { name: ADD_OPTION })).toBeInTheDocument();
    expect(container.querySelector('.vote-option-rows')).toHaveAttribute('data-many', 'false');
    for (let i = 2; i < 7; i += 1) fireEvent.click(screen.getByRole('button', { name: ADD_OPTION }));
    expect(container.querySelector('.vote-option-rows')).toHaveAttribute('data-many', 'true');
  });

  it('Given 狭い幅（64rem 未満） / When 開く / Then 選び方と見え方は要約の 1 行にたたんである。広い幅は開いてある', () => {
    const narrow = (matches: boolean) =>
      vi.stubGlobal('matchMedia', (query: string) => ({ matches, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    narrow(true);
    const first = render(<OpenForm canOperate sending={false} onOpen={vi.fn()} />);
    expect(first.container.querySelector('details.vote-more')).not.toHaveAttribute('open');
    first.unmount();
    narrow(false);
    const second = render(<OpenForm canOperate sending={false} onOpen={vi.fn()} />);
    expect(second.container.querySelector('details.vote-more')).toHaveAttribute('open');
    vi.unstubAllGlobals();
  });

  it.each([
    ['広い → 狭い', false, true],
    ['狭い → 広い', true, false],
  ])('Given 開いた直後・幅の購読の前に段をまたいだ（%s） / When 開く / Then 選び方と見え方は今の幅の既定になる', (_label, before, after) => {
    // Given: 購読を始める直前に変わる。その change はまだ誰も聞いていないので届かない
    let narrow = before;
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return narrow;
      },
      media: query,
      addEventListener: () => {
        narrow = after;
      },
      removeEventListener: () => undefined,
    }));
    // When
    const { container } = render(<OpenForm canOperate sending={false} onOpen={vi.fn()} />);
    // Then: 狭い幅はたたみ、広い幅は開く
    expect(container.querySelector('details.vote-more')?.hasAttribute('open')).toBe(!after);
    vi.unstubAllGlobals();
  });
});

describe('選び方と見え方の開閉（#856）', () => {
  it('Given 広い幅で利用者が閉じた / When 問いを書いて描き直す / Then 閉じたまま（幅の既定で上書きしない）', () => {
    // Given
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    const { container } = render(<OpenForm canOperate sending={false} onOpen={vi.fn()} />);
    const details = container.querySelector('details.vote-more') as HTMLDetailsElement;
    expect(details.open).toBe(true);
    details.open = false;
    fireEvent(details, new Event('toggle'));
    // When
    type(QUESTION_LABEL, 'お昼');
    // Then
    expect(details.open).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('始める形（ひな形を押した後の切り替え・7 回目の直し）', () => {
  it('Given 長すぎる問いでひな形を押して止まった / When 自分で書くに切り替える / Then 「始める」を押すまで、空の候補の理由は alert に出ない', () => {
    renderForm();
    type(QUESTION_LABEL, 'あ'.repeat(MAX_QUESTION_LENGTH + 1));
    fireEvent.click(template('A／B'));
    own();
    const alert = screen.queryByRole('alert');
    expect(alert === null || !alert.textContent?.includes(problemOptionEmpty(1))).toBe(true);
  });
});
