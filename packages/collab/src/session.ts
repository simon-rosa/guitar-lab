/**
 * Session de co-rédaction : relie le document Yjs (sync.ts) à un serveur WebSocket
 * (protocole y-websocket) et expose les autres participants (présence).
 */
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import type { Song } from '@guitar-lab/core';
import { readSong, writeSong } from './sync';

export interface Peer {
  id: number;
  name: string;
  color: string;
  trackId?: string;
  bar?: number;
  self: boolean;
}

export type SessionStatus = 'connecting' | 'connected' | 'disconnected';

export interface SessionOptions {
  /** Adresse du serveur, ex. wss://exemple.org ou ws://localhost:1234. */
  server: string;
  /** Code de la salle (secret : qui l'a peut rejoindre). */
  room: string;
  user: { name: string; color: string };
  /** Morceau actuel de l'éditeur (envoyé si la salle est vide). */
  getSong: () => Song;
  /** Un autre participant a modifié le morceau. */
  onRemoteSong: (song: Song) => void;
  onPeers?: (peers: Peer[]) => void;
  onStatus?: (status: SessionStatus) => void;
  /** Pour Node (tests) : implémentation de WebSocket. */
  WebSocketPolyfill?: unknown;
}

/** Découpe une invitation « wss://serveur/CODE » en serveur et salle. */
export function parseInvite(text: string): { server: string; room: string } | null {
  const m = text.trim().match(/^(wss?:\/\/[^\s]+?)\/([A-Za-z0-9_-]{8,64})\/?$/);
  // Pas de segments « .. » ni d'identifiants dans l'adresse du serveur.
  if (!m || /\/\.{1,2}(\/|$)/.test(m[1].slice(m[1].indexOf('//') + 2)) || m[1].includes('@')) return null;
  return { server: m[1], room: m[2] };
}

/** Code de salle aléatoire (20 caractères, 80 bits de hasard). */
export function newRoomCode(): string {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
}

export class CoSession {
  readonly doc = new Y.Doc();
  private provider: WebsocketProvider;
  private pending = false;
  private closed = false;
  private initialised = false;

  constructor(private o: SessionOptions) {
    this.provider = new WebsocketProvider(o.server, o.room, this.doc, {
      connect: true,
      ...(o.WebSocketPolyfill ? { WebSocketPolyfill: o.WebSocketPolyfill as typeof WebSocket } : {}),
    });
    this.provider.awareness.setLocalStateField('user', o.user);
    this.provider.on('status', (e: { status: string }) => o.onStatus?.(e.status === 'connected' ? 'connected' : e.status === 'connecting' ? 'connecting' : 'disconnected'));
    this.provider.on('sync', (isSynced: boolean) => {
      if (!isSynced || this.initialised) return;
      this.initialised = true;
      const song = readSong(this.doc);
      if (song) o.onRemoteSong(song);
      else writeSong(this.doc, o.getSong());
    });
    this.doc.on('afterTransaction', (tr: Y.Transaction) => {
      if (tr.local || !this.initialised || this.pending || this.closed) return;
      this.pending = true;
      queueMicrotask(() => {
        this.pending = false;
        if (this.closed) return;
        const song = readSong(this.doc);
        if (song) o.onRemoteSong(song);
      });
    });
    this.provider.awareness.on('change', () => this.emitPeers());
  }

  /** Envoie les modifications locales. */
  pushLocal(song: Song): void {
    if (this.closed || !this.initialised) return;
    writeSong(this.doc, song);
  }

  /** Indique aux autres où l'on travaille. */
  setCursor(trackId: string, bar: number): void {
    const cur = this.provider.awareness.getLocalState()?.cursor as { trackId: string; bar: number } | undefined;
    if (cur && cur.trackId === trackId && cur.bar === bar) return;
    this.provider.awareness.setLocalStateField('cursor', { trackId, bar });
  }

  private emitPeers(): void {
    const me = this.doc.clientID;
    const peers: Peer[] = [];
    this.provider.awareness.getStates().forEach((s, id) => {
      const u = s.user as { name: string; color: string } | undefined;
      if (!u) return;
      const c = s.cursor as { trackId: string; bar: number } | undefined;
      peers.push({ id, name: u.name, color: u.color, trackId: c?.trackId, bar: c?.bar, self: id === me });
    });
    peers.sort((a, b) => Number(b.self) - Number(a.self) || a.id - b.id);
    this.o.onPeers?.(peers);
  }

  close(): void {
    this.closed = true;
    this.provider.awareness.setLocalState(null);
    this.provider.destroy();
    this.doc.destroy();
  }
}
