import { fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useShortcutKeys } from '../src/hooks/use-shortcut-keys';
import type { ShortcutKey } from '../src/shortcut-keys';

afterEach(() => {
  document.body.replaceChildren();
});

function Probe({ enabled, onKey }: { enabled: boolean; onKey: (key: ShortcutKey) => boolean }) {
  useShortcutKeys({ enabled, onKey });
  return (
    <div>
      <input aria-label="欄" />
      <button type="button">ボタン</button>
    </div>
  );
}

/**
 * @requirements #743 K-15, K-16, K-17
 */
describe('文書のキーを近道として聞く', () => {
  it('Given 入 / When 本文で r を押す / Then 近道が届き、既定の動きを止める', () => {
    // Given
    const onKey = vi.fn(() => true);
    render(<Probe enabled onKey={onKey} />);
    // When
    const notCancelled = fireEvent.keyDown(document.body, { key: 'r' });
    // Then
    expect(onKey).toHaveBeenCalledWith('r');
    expect(notCancelled).toBe(false);
  });

  it('Given 切 / When r を押す / Then 何も届かない', () => {
    const onKey = vi.fn(() => true);
    render(<Probe enabled={false} onKey={onKey} />);
    fireEvent.keyDown(document.body, { key: 'r' });
    expect(onKey).not.toHaveBeenCalled();
  });

  it('Given 開いた dialog がある / When r を押す / Then 何も届かない', () => {
    const onKey = vi.fn(() => true);
    render(<Probe enabled onKey={onKey} />);
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.appendChild(dialog);
    fireEvent.keyDown(document.body, { key: 'r' });
    expect(onKey).not.toHaveBeenCalled();
  });

  it('Given 入力欄にいる / When r を押す / Then 何も届かない', () => {
    const onKey = vi.fn(() => true);
    const { getByLabelText } = render(<Probe enabled onKey={onKey} />);
    fireEvent.keyDown(getByLabelText('欄'), { key: 'r' });
    expect(onKey).not.toHaveBeenCalled();
  });

  it('Given ボタンにいる / When Enter を押す / Then 届かず、r は届く', () => {
    const onKey = vi.fn(() => true);
    const { getByRole } = render(<Probe enabled onKey={onKey} />);
    fireEvent.keyDown(getByRole('button', { name: 'ボタン' }), { key: 'Enter' });
    expect(onKey).not.toHaveBeenCalled();
    fireEvent.keyDown(getByRole('button', { name: 'ボタン' }), { key: 'r' });
    expect(onKey).toHaveBeenCalledWith('r');
  });

  it('Given 扱わなかった近道 / When 押す / Then 既定の動きを止めない', () => {
    const onKey = vi.fn(() => false);
    render(<Probe enabled onKey={onKey} />);
    const notCancelled = fireEvent.keyDown(document.body, { key: 'r' });
    expect(onKey).toHaveBeenCalledTimes(1);
    expect(notCancelled).toBe(true);
  });

  it('Given 描き直しで入から切へ / When r を押す / Then 何も届かない', () => {
    const onKey = vi.fn(() => true);
    const { rerender } = render(<Probe enabled onKey={onKey} />);
    rerender(<Probe enabled={false} onKey={onKey} />);
    fireEvent.keyDown(document.body, { key: 'r' });
    expect(onKey).not.toHaveBeenCalled();
  });

  it('Given 描き直しで操作が替わった / When r を押す / Then 新しい操作に届く', () => {
    const first = vi.fn(() => true);
    const second = vi.fn(() => true);
    const { rerender } = render(<Probe enabled onKey={first} />);
    rerender(<Probe enabled onKey={second} />);
    fireEvent.keyDown(document.body, { key: 'r' });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('Given 部品が画面に出た確定（commit）の中 / When r を押す / Then もう届く（描いた後の別の仕事を待たない）', () => {
    // 遅延の塊（隠しモードの手）が出た直後に押したキーが捨てられないこと。後ろの兄弟の ref は、前の兄弟の
    // layout の効果の後・passive の効果（useEffect）の前に付く。ここで押して届けば、聞き手は画面と同じ確定で付いている
    const onKey = vi.fn(() => true);
    let pressedAtCommit = false;
    const pressAtCommit = (node: HTMLElement | null): void => {
      if (node === null || pressedAtCommit) return;
      pressedAtCommit = true;
      // 確定の最中なので act で包まない（fireEvent は act で包む）
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true }));
    };
    render(
      <>
        <Probe enabled onKey={onKey} />
        <span ref={pressAtCommit} />
      </>,
    );
    expect(pressedAtCommit).toBe(true);
    expect(onKey).toHaveBeenCalledWith('r');
  });

  it('Given 部品を外した / When r を押す / Then 何も届かない', () => {
    const onKey = vi.fn(() => true);
    const { unmount } = render(<Probe enabled onKey={onKey} />);
    unmount();
    fireEvent.keyDown(document.body, { key: 'r' });
    expect(onKey).not.toHaveBeenCalled();
  });
});
