import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import net from 'node:net';

const require = createRequire(import.meta.url);
const WebSocket = require('ws') as typeof import('ws').WebSocket;
const SERVER = fileURLToPath(new URL('../server.mjs', import.meta.url));
let child: ChildProcess;
let port = 0;

const freePort = () => new Promise<number>((res) => { const s = net.createServer().listen(0, () => { const p = (s.address() as net.AddressInfo).port; s.close(() => res(p)); }); });
const closeCode = (url: string) => new Promise<number>((res) => { const w = new WebSocket(url); w.on('close', (c: number) => res(c)); w.on('error', () => {}); setTimeout(() => res(-1), 3000); });
const alive = () => new Promise<boolean>((res) => http.get({ port, host: '127.0.0.1' }, (r) => { r.resume(); res(r.statusCode === 200); }).on('error', () => res(false)));

beforeAll(async () => {
  port = await freePort();
  child = spawn(process.execPath, [SERVER], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', MAX_CONNS_PER_ROOM: '2', MAX_ROOMS: '3' }, stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await alive()); i++) await new Promise((r) => setTimeout(r, 100));
});
afterAll(() => child.kill());

describe('serveur de co-rédaction', () => {
  it('répond en HTTP', async () => expect(await alive()).toBe(true));

  it('refuse un code de salle trop court ou aux caractères interdits', async () => {
    expect(await closeCode(`ws://127.0.0.1:${port}/court`)).toBe(1008);
    expect(await closeCode(`ws://127.0.0.1:${port}/${'a'.repeat(65)}`)).toBe(1008);
    expect(await closeCode(`ws://127.0.0.1:${port}/..%2F..%2Fetc%2Fpasswd`)).toBe(1008);
  });

  it('ne plante pas sur une adresse mal encodée (%E0%A4%A)', async () => {
    expect(await closeCode(`ws://127.0.0.1:${port}/%E0%A4%A`)).toBe(1008);
    expect(await alive()).toBe(true);
  });

  it('ne plante pas sur des messages binaires invalides', async () => {
    const w = new WebSocket(`ws://127.0.0.1:${port}/salle-test-garbage`);
    await new Promise((r) => w.on('open', r));
    w.send(Buffer.from([0, 1, 2, 3, 255, 255, 255]));
    w.send(Buffer.from([1, 200, 200, 200]));
    w.send(Buffer.from([9, 9, 9]));
    await new Promise((r) => setTimeout(r, 300));
    w.close();
    expect(await alive()).toBe(true);
  });

  it('limite le nombre de connexions par salle', async () => {
    const url = `ws://127.0.0.1:${port}/salle-test-pleine`;
    const a = new WebSocket(url);
    const b = new WebSocket(url);
    await Promise.all([a, b].map((w) => new Promise((r) => w.on('open', r))));
    expect(await closeCode(url)).toBe(1013);
    a.close();
    b.close();
  });

  it('limite le nombre de salles', async () => {
    const open: InstanceType<typeof WebSocket>[] = [];
    for (const n of ['salle-un-aaaa', 'salle-deux-bb', 'salle-trois-c', 'salle-test-garbage', 'salle-test-pleine']) {
      const w = new WebSocket(`ws://127.0.0.1:${port}/${n}`);
      w.on('error', () => {});
      open.push(w);
    }
    await new Promise((r) => setTimeout(r, 500));
    expect(await closeCode(`ws://127.0.0.1:${port}/salle-quatre-dd`)).toBe(1013);
    open.forEach((w) => w.close());
  });
});
