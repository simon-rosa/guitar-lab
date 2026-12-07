import { installDiagnosticsLog } from './app/diagnostics';

// Avant tout le reste, pour noter aussi les erreurs du démarrage.
installDiagnosticsLog();

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { getLang } from '@guitar-lab/core';
import { App } from './App';
import './styles.css';

document.documentElement.lang = getLang();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
