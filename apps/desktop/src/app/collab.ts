/**
 * Co-rédaction côté application : démarre ou rejoint une session, envoie les modifications
 * locales, applique celles des autres, et expose la liste des participants.
 * Le calcul de synchronisation est dans packages/collab.
 */
import { create } from 'zustand';
import { createEditorState, type Song } from '@guitar-lab/core';
import { CoSession, newRoomCode, parseInvite, type Peer, type SessionStatus } from '@guitar-lab/collab';
import { useApp } from './store';
import { tl } from '@guitar-lab/core';

export interface CoState {
  status: SessionStatus | null;
  peers: Peer[];
  server: string;
  room: string;
  name: string;
  error: string | null;
  /** Invitation reçue par l'adresse de la page, à proposer dans la fenêtre. */
  pendingInvite: string | null;
}

const KEY = 'guitar-lab:collab';
const COLORS = ['#e4572e', '#17bebb', '#ffc914', '#76b041', '#a04fd6', '#ef8cc4', '#4a90e2', '#f08a24'];

function load(): { server: string; name: string } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { server: typeof v.server === 'string' ? v.server : '', name: typeof v.name === 'string' ? v.name : '' };
  } catch {
    return { server: '', name: '' };
  }
}

export const useCollab = create<CoState>(() => ({ status: null, peers: [], room: '', error: null, pendingInvite: null, ...load() }));

let session: CoSession | null = null;
let lastRemote: Song | null = null;
let unsub: (() => void) | null = null;

export const colorFor = (name: string) => COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

/** Remplace le morceau par celui des autres, en gardant le curseur à sa place si possible. */
function applyRemote(song: Song, asNewDocument: boolean) {
  lastRemote = song;
  if (asNewDocument) {
    useApp.getState().loadDocument(createEditorState(song), null);
    return;
  }
  useApp.setState((st) => {
    const cur = st.history.present;
    const track = Math.max(0, Math.min(cur.cursor.track, song.tracks.length - 1));
    const bar = Math.max(0, Math.min(cur.cursor.bar, song.masterBars.length - 1));
    const voices = song.tracks[track]?.bars[bar]?.voices ?? [];
    const voice = Math.min(cur.cursor.voice, Math.max(0, voices.length - 1));
    const beat = Math.min(cur.cursor.beat, voices[voice]?.beats.length ?? 0);
    // L'annuler / rétablir ne doit pas défaire le travail des autres : l'historique repart de zéro.
    return { history: { past: [], present: { ...cur, song, cursor: { ...cur.cursor, track, bar, voice, beat }, anchor: null }, future: [] }, dirty: true };
  });
}

function watchLocal() {
  let lastSong = useApp.getState().history.present.song;
  let lastCursor = '';
  unsub = useApp.subscribe((st) => {
    const ed = st.history.present;
    if (ed.song !== lastSong) {
      lastSong = ed.song;
      // Envoi immédiat : ainsi une modification des autres ne peut jamais arriver pendant qu'une des vôtres attend.
      if (ed.song !== lastRemote) session?.pushLocal(ed.song);
    }
    const t = ed.song.tracks[ed.cursor.track];
    const c = `${t?.id}:${ed.cursor.bar}`;
    if (t && c !== lastCursor) {
      lastCursor = c;
      session?.setCursor(t.id, ed.cursor.bar);
    }
  });
}

function open(server: string, room: string, name: string, joining: boolean) {
  stop();
  try {
    localStorage.setItem(KEY, JSON.stringify({ server, name }));
  } catch { /* stockage indisponible */ }
  useCollab.setState({ status: 'connecting', peers: [], server, room, name, error: null });
  let first = true;
  session = new CoSession({
    server,
    room,
    user: { name, color: colorFor(name) },
    getSong: () => useApp.getState().history.present.song,
    onRemoteSong: (song) => {
      applyRemote(song, joining && first);
      first = false;
    },
    onPeers: (peers) => useCollab.setState({ peers }),
    onStatus: (status) => {
      useCollab.setState({ status });
      if (status === 'disconnected' && useCollab.getState().room === room) useCollab.setState({ error: tl('Connexion perdue : reconnexion en cours. Vos modifications sont gardées et seront envoyées au retour.') });
      if (status === 'connected') useCollab.setState({ error: null });
    },
  });
  watchLocal();
}

/** Ouvre une salle avec le morceau actuel ; renvoie l'invitation à partager. */
export function startSession(server: string, name: string): string {
  const room = newRoomCode();
  open(server.replace(/\/+$/, ''), room, name, false);
  return `${server.replace(/\/+$/, '')}/${room}`;
}

/** Rejoint la salle d'une invitation : le morceau ouvert est remplacé par celui de la salle. */
export function joinSession(invite: string, name: string): boolean {
  const p = parseInvite(invite);
  if (!p) return false;
  open(p.server, p.room, name, true);
  return true;
}

export function stop() {
  unsub?.();
  unsub = null;
  session?.close();
  session = null;
  lastRemote = null;
  useCollab.setState({ status: null, peers: [], room: '', error: null });
}

export const inviteOf = (s: Pick<CoState, 'server' | 'room'>) => `${s.server}/${s.room}`;

/** Adresse de la page qui ouvre directement l'invitation (version web). */
export function inviteLink(invite: string): string {
  return `${location.origin}${location.pathname}#co=${encodeURIComponent(invite)}`;
}

/** À appeler au démarrage : une invitation dans l'adresse ouvre la fenêtre de co-rédaction. */
export function readInviteFromUrl(): string | null {
  const m = location.hash.match(/[#&]co=([^&]+)/);
  if (!m) return null;
  const invite = decodeURIComponent(m[1]);
  return parseInvite(invite) ? invite : null;
}
