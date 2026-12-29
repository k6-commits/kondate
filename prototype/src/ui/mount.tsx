// 画面を出す。ブラウザで動く版は main.tsx から、スマホアプリは mobile/src/main.ts から（端末の機能を渡したあとに）呼ぶ。
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startWithDrafts } from './drafts';
import './styles.css';
import './art.css';
import './shell.css';
import './world.css';
import './osusume.css';
import './fridge.css';
import './personal.css';

export function mount(root: HTMLElement): void {
  startWithDrafts(() => {
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
}
