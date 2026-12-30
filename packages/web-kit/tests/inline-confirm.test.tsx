/**
 * その場で確かめる部品（#856 B3）。開いたら「やめる」へ・閉じて戻すと言われたら元のボタンへ、を固定する。
 *
 * **オラクルは文字列・クラス・役割を手で書く**。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { InlineConfirm, useInlineConfirm } from '../src/room/index.js';

afterEach(cleanup);

type AfterYes = 'keep' | 'close' | 'return';

function element(props: { afterYes?: AfterYes; disabled?: boolean; openRow?: string; text?: string; onConfirm?: () => void }) {
  const { afterYes = 'keep', disabled = false, openRow, text, onConfirm = () => {} } = props;
  return (
    <InlineConfirm
      openLabel="全部消す"
      text="本当に消しますか"
      noLabel="やめる"
      yesLabel="消す"
      disabled={disabled}
      afterYes={afterYes}
      classNames={{ open: 'o', group: 'g', actions: 'a', yes: 'y', ...(openRow && { openRow }), ...(text && { text }) }}
      onConfirm={onConfirm}
    />
  );
}

const button = (name: string): HTMLElement => screen.getByRole('button', { name });
const open = (): void => {
  fireEvent.click(button('全部消す'));
};

describe('InlineConfirm', () => {
  it('Given 閉じている / When 描く / Then 元のボタンだけで、行のクラスを渡さなければ包まず、フォーカスも取らない', () => {
    // Given / When
    const { container } = render(element({}));

    // Then
    expect(container.innerHTML).toBe('<button type="button" class="o">全部消す</button>');
    expect(document.activeElement).toBe(document.body);
  });

  it('Given 読み上げの名前を渡す / When 描く / Then 元のボタンは見える字と別の名前を持つ', () => {
    // Given
    const props = { openLabel: '消す', openName: '全部消す', text: '本当に消しますか', noLabel: 'やめる', yesLabel: '消します', afterYes: 'keep' as const, classNames: { open: 'o', group: 'g', actions: 'a', yes: 'y' }, onConfirm: () => {} };

    // When
    render(<InlineConfirm {...props} />);

    // Then
    expect(button('全部消す').textContent).toBe('消す');
  });

  it('Given 行のクラスを渡す / When 描く / Then 元のボタンをその div で包む', () => {
    // Given / When
    const { container } = render(element({ openRow: 'row' }));

    // Then
    expect(container.innerHTML).toBe('<div class="row"><button type="button" class="o">全部消す</button></div>');
  });

  it('Given 閉じている / When 元のボタンを押す / Then 確かめが文の名前で出て、やめるへフォーカスし、まだ確定しない', () => {
    // Given
    const onConfirm = vi.fn();
    render(element({ onConfirm }));

    // When
    open();

    // Then
    const group = screen.getByRole('group', { name: '本当に消しますか' });
    expect(group.className).toBe('g');
    expect(button('やめる')).toHaveProperty('className', 'ui-button ui-button--secondary ui-button--sm');
    expect(document.activeElement).toBe(button('やめる'));
    expect(screen.queryByRole('button', { name: '全部消す' })).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('Given すべてのクラスを渡す / When 開く / Then 文・ボタンの行・はいに、渡したクラスが付く', () => {
    // Given
    const { container } = render(element({ text: 't' }));

    // When
    open();

    // Then: 自動の id だけ伏せて、残りを手で書いた形と比べる
    const id = screen.getByText('本当に消しますか').id;
    expect(id).not.toBe('');
    expect(container.innerHTML.replaceAll(id, 'ID')).toBe(
      '<div class="g" role="group" aria-labelledby="ID"><p id="ID" class="t">本当に消しますか</p>' +
        '<div class="a"><button type="button" class="ui-button ui-button--secondary ui-button--sm">やめる</button>' +
        '<button type="button" class="y">消す</button></div></div>',
    );
  });

  it('Given 一度やめて元のボタンへ戻った close の確かめ / When 開き直してはい / Then 前の「戻す」は残っておらず、フォーカスを戻さない', () => {
    // Given
    render(element({ afterYes: 'close' }));
    open();
    fireEvent.click(button('やめる'));
    expect(document.activeElement).toBe(button('全部消す'));

    // When
    open();
    fireEvent.click(button('消す'));

    // Then
    expect(screen.queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('Given 確かめを開いた / When やめる / Then 確定せずに閉じ、元のボタンへフォーカスを戻す', () => {
    // Given
    const onConfirm = vi.fn();
    render(element({ onConfirm }));
    open();

    // When
    fireEvent.click(button('やめる'));

    // Then
    expect(screen.queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(button('全部消す'));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('Given keep の確かめを開いた / When はい / Then 1 回確定し、開いたままにする', () => {
    // Given
    const onConfirm = vi.fn();
    render(element({ afterYes: 'keep', onConfirm }));
    open();

    // When
    fireEvent.click(button('消す'));

    // Then
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('group', { name: '本当に消しますか' })).toBeTruthy();
  });

  it('Given close の確かめを開いた / When はい / Then 1 回確定して閉じ、フォーカスは戻さない', () => {
    // Given
    const onConfirm = vi.fn();
    render(element({ afterYes: 'close', onConfirm }));
    open();

    // When
    fireEvent.click(button('消す'));

    // Then
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('Given return の確かめを開いた / When はい / Then 1 回確定して閉じ、元のボタンへフォーカスを戻す', () => {
    // Given
    const onConfirm = vi.fn();
    render(element({ afterYes: 'return', onConfirm }));
    open();

    // When
    fireEvent.click(button('消す'));

    // Then
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(button('全部消す'));
  });

  it('Given 押せない指定 / When 元のボタンを押す / Then 開かない', () => {
    // Given
    render(element({ disabled: true }));

    // When
    open();

    // Then
    expect(button('全部消す')).toHaveProperty('disabled', true);
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('Given 確かめを開いた後に押せなくなる / When はい / Then 確定せず、やめるは押せる', () => {
    // Given
    const onConfirm = vi.fn();
    const view = render(element({ onConfirm }));
    open();
    view.rerender(element({ disabled: true, onConfirm }));

    // When
    fireEvent.click(button('消す'));

    // Then
    expect(button('消す')).toHaveProperty('disabled', true);
    expect(button('やめる')).toHaveProperty('disabled', false);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('Given 押せないまま「やめる」で閉じた / When 後から押せるようになる / Then 元のボタンへフォーカスを飛ばさない', () => {
    // Given
    const view = render(element({}));
    open();
    view.rerender(element({ disabled: true }));
    fireEvent.click(button('やめる'));

    // When
    view.rerender(element({ disabled: false }));

    // Then
    expect(button('全部消す')).toHaveProperty('disabled', false);
    expect(document.activeElement).toBe(document.body);
  });
});

/** 戻し方を自分で決める使い方（うちわけの「記録を消す」と同じ形） */
function Manual({ onApi }: { onApi: (api: ReturnType<typeof useInlineConfirm>) => void }) {
  const api = useInlineConfirm();
  onApi(api);
  return api.asking ? (
    <div>
      <button ref={api.noRef} type="button">
        やめる
      </button>
    </div>
  ) : (
    <button ref={api.openRef} type="button">
      元
    </button>
  );
}

describe('useInlineConfirm', () => {
  it('Given close だけで閉じた / When 後から戻すと言う（returnFocusToOpener） / Then そのときに元のボタンへ戻る', () => {
    // Given
    let api!: ReturnType<typeof useInlineConfirm>;
    render(<Manual onApi={(value) => (api = value)} />);
    act(() => api.open());
    act(() => api.close());
    expect(document.activeElement).toBe(document.body);

    // When
    act(() => api.returnFocusToOpener());

    // Then
    expect(document.activeElement).toBe(button('元'));
  });

  it('Given 確かめが開いている / When 戻すと言う（returnFocusToOpener） / Then 開いたまま待ち、閉じた描画で元のボタンへ戻る', () => {
    // Given
    let api!: ReturnType<typeof useInlineConfirm>;
    render(<Manual onApi={(value) => (api = value)} />);
    act(() => api.open());
    act(() => api.returnFocusToOpener());
    expect(document.activeElement).toBe(button('やめる'));

    // When
    act(() => api.close());

    // Then
    expect(document.activeElement).toBe(button('元'));
  });
});
