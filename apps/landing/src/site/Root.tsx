import type { ComponentType } from 'react';
import { SiteFooter, sitePageOf, type SitePageId } from '@tasuki/web-kit/room';
import { App } from '../App.js';
import { AboutPage } from './AboutPage.js';
import { ContactPage } from './ContactPage.js';
import { GuidePage } from './GuidePage.js';
import { PrivacyPage } from './PrivacyPage.js';
import './site.css';

const PAGE_OF: Record<SitePageId, ComponentType> = {
  about: AboutPage,
  guide: GuidePage,
  privacy: PrivacyPage,
  contact: ContactPage,
};

/**
 * 玄関の入口（#738）。**`App` より前に**、pathname で説明のページか玄関かを分ける。
 *
 * `App`（`useHubSync`）は開いた瞬間に WebSocket をつなぐので、説明のページを `App` の中で分けると、
 * 読むだけの人がルームに接続して名簿に載ってしまう。ここで分ければ、説明のページは接続しない。
 * 判定は `window.location.pathname` だけ（`?room=` は見ない。参加用 URL は pathname が `/` なので重ならない）。
 */
export function Root() {
  const id = sitePageOf(window.location.pathname);
  if (id !== null) {
    const Page = PAGE_OF[id];
    return <Page />;
  }
  return (
    <div className="site-shell">
      <App />
      <SiteFooter />
    </div>
  );
}
