/**
 * 狭い幅（40rem 未満）か。狭い幅の盤は最新の振り 1 つだけ（設計 §4.5）。
 * 幅の境目は `docs/adr/0025` 決定 1 の範囲構文。幅は実行中にも変わりうるので、変化を購読する。
 */
import { useMediaQuery } from '@tasuki/web-kit/room';

const QUERY = '(width < 40rem)';

export function useNarrowStage(): boolean {
  return useMediaQuery(QUERY);
}
