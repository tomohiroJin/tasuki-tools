import { useEffect, useState } from 'react';
import { LoadingView } from '@tasuki/web-kit/room';
import { CheckinRoom } from './screens/CheckinRoom';
import { Records } from './screens/Records';
import { parseRoute, redirectTo } from './router';

export function App() {
  // ルートはページ読み込みで決まる（札からの遷移は全ページ読み込み）。
  const [route] = useState(() => parseRoute(location.pathname, location.search));

  // 行き先の無い URL は玄関へ送る。**判定は `parseRoute`、適用はここ 1 箇所**（`docs/adr/0015`）。
  useEffect(() => {
    if (route.name === 'redirect') redirectTo(route.to);
  }, [route]);

  if (route.name === 'history') return <Records roomCode={route.roomCode} />;
  if (route.name === 'room') return <CheckinRoom roomCode={route.roomCode} />;
  return <LoadingView />;
}
