import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SiteFooter } from '@tasuki/web-kit/room';
import { App } from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <SiteFooter newTab />
  </StrictMode>,
);
