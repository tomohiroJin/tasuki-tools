import { safeLocalStorage } from '@tasuki/web-kit/device';

/** 端末の保存先。プライベートモードなどで localStorage に触るだけで投げる環境がある（無ければ null）。実体は `@tasuki/web-kit/device`（#723） */
export const deviceStorage = (): Storage | null => safeLocalStorage();
