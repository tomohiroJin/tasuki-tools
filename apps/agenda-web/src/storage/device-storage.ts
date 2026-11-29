/** 端末の保存先。プライベートモードなどで localStorage に触るだけで投げる環境がある（無ければ null） */
export function deviceStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
