import { tl } from '@guitar-lab/core';
/**
 * Journal technique de la séance (erreurs et avertissements), pour le diagnostic.
 * Installé au tout début du chargement : il voit aussi les erreurs du démarrage.
 */
export interface LogEntry {
  t: number;
  level: 'error' | 'warn' | 'info';
  text: string;
}

const MAX = 80;
const entries: LogEntry[] = [];
const start = performance.now();

function push(level: LogEntry['level'], parts: unknown[]) {
  const text = parts
    .map((p) => (p instanceof Error ? `${p.name}: ${p.message}` : typeof p === 'string' ? p : (() => { try { return JSON.stringify(p); } catch { return String(p); } })()))
    .join(' ')
    .slice(0, 400);
  entries.push({ t: Math.round(performance.now() - start), level, text });
  if (entries.length > MAX) entries.shift();
}

let installed = false;
export function installDiagnosticsLog() {
  if (installed) return;
  installed = true;
  const origError = console.error.bind(console);
  const origWarn = console.warn.bind(console);
  console.error = (...a: unknown[]) => {
    push('error', a);
    origError(...a);
  };
  console.warn = (...a: unknown[]) => {
    push('warn', a);
    origWarn(...a);
  };
  window.addEventListener('error', (e) => push('error', [`${e.message} (${e.filename?.split('/').pop()}:${e.lineno})`]));
  window.addEventListener('unhandledrejection', (e) => push('error', [tl('Promesse rejetée :'), e.reason]));
}

export function logInfo(...parts: unknown[]) {
  push('info', parts);
}

export function logEntries(): LogEntry[] {
  return [...entries];
}
