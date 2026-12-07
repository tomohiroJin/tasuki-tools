import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SiteFooter } from '@tasuki/web-kit/room';
import { App } from './App';
import { parseRoute, showsSiteFooter } from './router';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    {showsSiteFooter(parseRoute(location.pathname, location.search)) ? <SiteFooter newTab /> : null}
  </StrictMode>,
);
