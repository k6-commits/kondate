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

// Artifact として公開するときは <html> が外で作られるので、言語をここで指定する（和文の字形と読み上げのため）。
document.documentElement.lang = 'ja';

const root = document.getElementById('root');
if (root) {
  startWithDrafts(() => {
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
}
