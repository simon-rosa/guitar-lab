#!/usr/bin/env node
/**
 * Serveur de co-rédaction de Guitar Lab (protocole y-websocket).
 *
 *   node packages/collab/server.mjs            # port 1234
 *   PORT=8080 DATA_DIR=./rooms node packages/collab/server.mjs
 *
 * Une salle = un code secret dans l'adresse : ws://hôte:1234/CODE. Le serveur ne comprend pas
 * les partitions : il relaie et garde l'état de chaque salle (mémoire + fichier dans DATA_DIR
 * pour survivre à un redémarrage). Mettre un proxy TLS (wss://) devant pour l'usage public.
 * Logiciel libre (AGPL-3.0-or-later) : si vous le modifiez et l'offrez en service, publiez vos changements.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';

const PORT = Number(process.env.PORT ?? 1234);
const HOST = process.env.HOST ?? '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR ?? '';
const MAX_ROOMS = Number(process.env.MAX_ROOMS ?? 500);
const MAX_MESSAGE = Number(process.env.MAX_MESSAGE ?? 8 * 1024 * 1024);
// Taille maximale de l'état d'une salle : au-delà, les nouvelles écritures sont refusées (anti-saturation mémoire/disque).
const MAX_DOC = Number(process.env.MAX_DOC ?? 32 * 1024 * 1024);
const MAX_CONNS_PER_ROOM = Number(process.env.MAX_CONNS_PER_ROOM ?? 50);
const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

if (DATA_DIR) fs.mkdirSync(DATA_DIR, { recursive: true });
const rooms = new Map();

function roomFile(name) {
  return path.join(DATA_DIR, name + '.bin');
}

function getRoom(name) {
  let r = rooms.get(name);
  if (r) return r;
  if (rooms.size >= MAX_ROOMS) return null;
  const doc = new Y.Doc();
  const awareness = new awarenessProtocol.Awareness(doc);
  awareness.setLocalState(null);
  if (DATA_DIR && fs.existsSync(roomFile(name))) {
    try {
      Y.applyUpdate(doc, fs.readFileSync(roomFile(name)));
    } catch (e) {
      console.error('room file unreadable, starting empty', name, e);
    }
  }
  r = { name, doc, awareness, conns: new Map(), saveTimer: null };
  rooms.set(name, r);
  doc.on('update', (update, origin) => {
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MESSAGE_SYNC);
    syncProtocol.writeUpdate(enc, update);
    const msg = encoding.toUint8Array(enc);
    r.conns.forEach((_ids, c) => c !== origin && send(c, msg));
    if (DATA_DIR && !r.saveTimer) {
      r.saveTimer = setTimeout(() => {
        r.saveTimer = null;
        fs.writeFile(roomFile(name), Y.encodeStateAsUpdate(doc), () => {});
      }, 1000);
    }
  });
  awareness.on('update', ({ added, updated, removed }, origin) => {
    const changed = added.concat(updated, removed);
    if (origin && r.conns.has(origin)) {
      const ids = r.conns.get(origin);
      added.forEach((id) => ids.add(id));
      removed.forEach((id) => ids.delete(id));
    }
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(awareness, changed));
    const msg = encoding.toUint8Array(enc);
    r.conns.forEach((_ids, c) => send(c, msg));
  });
  return r;
}

/** Vérifie (au plus une fois par seconde) que l'état de la salle reste raisonnable. */
function sizeOk(room) {
  const now = Date.now();
  if (!room.sizeCheckedAt || now - room.sizeCheckedAt > 1000) {
    room.sizeCheckedAt = now;
    room.sizeValue = Y.encodeStateAsUpdate(room.doc).length <= MAX_DOC;
  }
  return room.sizeValue;
}

function send(conn, msg) {
  if (conn.readyState === 1) conn.send(msg, (err) => err && conn.close());
}

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end('Guitar Lab co-editing server\n');
});
const wss = new WebSocketServer({ server, maxPayload: MAX_MESSAGE });

wss.on('connection', (conn, req) => {
  let name = '';
  try {
    name = decodeURIComponent((req.url ?? '/').split('?')[0].replace(/^\/+/, ''));
  } catch {
    return conn.close(1008, 'invalid room');
  }
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(name)) return conn.close(1008, 'invalid room');
  const room = getRoom(name);
  if (!room) return conn.close(1013, 'too many rooms');
  if (room.conns.size >= MAX_CONNS_PER_ROOM) return conn.close(1013, 'room full');
  conn.binaryType = 'arraybuffer';
  room.conns.set(conn, new Set());
  conn.on('message', (data) => {
    try {
      const dec = decoding.createDecoder(new Uint8Array(data));
      const type = decoding.readVarUint(dec);
      if (type === MESSAGE_SYNC) {
        // Salle trop grosse : on n'accepte plus d'écriture (la lecture reste possible).
        if (sizeOk(room) === false && decoding.peekVarUint(dec) !== syncProtocol.messageYjsSyncStep1) return conn.close(1009, 'room too large');
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, MESSAGE_SYNC);
        syncProtocol.readSyncMessage(dec, enc, room.doc, conn);
        if (encoding.length(enc) > 1) send(conn, encoding.toUint8Array(enc));
      } else if (type === MESSAGE_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(room.awareness, decoding.readVarUint8Array(dec), conn);
      }
    } catch (e) {
      console.error('message error', e);
    }
  });
  const close = () => {
    const ids = room.conns.get(conn);
    room.conns.delete(conn);
    if (ids) awarenessProtocol.removeAwarenessStates(room.awareness, [...ids], null);
    if (room.conns.size === 0) {
      // Salle vide : on la garde en mémoire 10 minutes, puis on la libère (le fichier reste).
      setTimeout(() => { if (room.conns.size === 0 && rooms.get(name) === room) { rooms.delete(name); room.doc.destroy(); } }, 10 * 60 * 1000).unref();
    }
  };
  conn.on('close', close);
  conn.on('error', close);
  // Début d'échange : état du document puis présence des autres.
  const enc = encoding.createEncoder();
  encoding.writeVarUint(enc, MESSAGE_SYNC);
  syncProtocol.writeSyncStep1(enc, room.doc);
  send(conn, encoding.toUint8Array(enc));
  const states = room.awareness.getStates();
  if (states.size > 0) {
    const e2 = encoding.createEncoder();
    encoding.writeVarUint(e2, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(e2, awarenessProtocol.encodeAwarenessUpdate(room.awareness, [...states.keys()]));
    send(conn, encoding.toUint8Array(e2));
  }
});

server.listen(PORT, HOST, () => console.log(`Guitar Lab co-editing server on ${HOST}:${PORT}${DATA_DIR ? ` (saving to ${DATA_DIR})` : ''}`));
