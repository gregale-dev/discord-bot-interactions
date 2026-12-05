// Starts server.js with a key pair made for the test and sends it signed
// interactions, the way Discord does. Needs no Discord account.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { generateKeyPairSync, sign } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const publicHex = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url').toString('hex');

let server;
let base;

async function freePort() {
  return new Promise((resolve) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: String(port), DISCORD_PUBLIC_KEY: publicHex },
    stdio: 'inherit',
  });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${base}/healthz`)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});

after(() => server?.kill());

function post(body, { key = privateKey, timestamp = String(Math.floor(Date.now() / 1000)) } = {}) {
  const raw = JSON.stringify(body);
  const signature = sign(null, Buffer.from(timestamp + raw), key).toString('hex');
  return fetch(`${base}/interactions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-signature-ed25519': signature,
      'x-signature-timestamp': timestamp,
    },
    body: raw,
  });
}

test('answers PING with PONG', async () => {
  const res = await post({ type: 1 });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { type: 1 });
});

test('answers /ping with pong', async () => {
  const res = await post({ type: 2, data: { name: 'ping' } });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { type: 4, data: { content: 'pong' } });
});

test('rejects a request signed with another key', async () => {
  const other = generateKeyPairSync('ed25519').privateKey;
  const res = await post({ type: 1 }, { key: other });
  assert.equal(res.status, 401);
});

test('rejects a correctly signed request from more than 5 minutes ago', async () => {
  const old = String(Math.floor(Date.now() / 1000) - 600);
  const res = await post({ type: 1 }, { timestamp: old });
  assert.equal(res.status, 401);
});

test('rejects a correctly signed request timestamped in the future', async () => {
  const later = String(Math.floor(Date.now() / 1000) + 600);
  const res = await post({ type: 1 }, { timestamp: later });
  assert.equal(res.status, 401);
});

test('rejects a correctly signed request with a timestamp that is not a number', async () => {
  const res = await post({ type: 1 }, { timestamp: 'yesterday' });
  assert.equal(res.status, 401);
});

test('accepts a request signed a minute ago', async () => {
  const recent = String(Math.floor(Date.now() / 1000) - 60);
  const res = await post({ type: 1 }, { timestamp: recent });
  assert.equal(res.status, 200);
});

test('rejects a request without signature headers', async () => {
  const res = await fetch(`${base}/interactions`, { method: 'POST', body: '{"type":1}' });
  assert.equal(res.status, 401);
});

test('answers an unknown command with 400', async () => {
  const res = await post({ type: 2, data: { name: 'nope' } });
  assert.equal(res.status, 400);
});

test('serves the health check', async () => {
  const res = await fetch(`${base}/healthz`);
  assert.equal(await res.text(), 'ok');
});
