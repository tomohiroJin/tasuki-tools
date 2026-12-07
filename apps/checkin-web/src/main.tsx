import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SiteFooter } from '@tasuki/web-kit/room';
import { App } from './App';
import './index.css';
import './table.css';
import './reveal.css';
import './records.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <SiteFooter newTab />
  </StrictMode>,
);
