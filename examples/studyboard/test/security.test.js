'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { once } = require('node:events');
const { createServer } = require('../server');

let server, dataDir, authority, base;
before(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'studyboard-security-'));
  server = await createServer({ dataDir });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  authority = `127.0.0.1:${server.address().port}`;
  base = `http://${authority}`;
});
after(async () => {
  if (server?.listening) {
    const closed = once(server, 'close');
    server.close(); server.closeIdleConnections();
    await closed;
  }
  if (dataDir) await fs.rm(dataDir, { recursive: true, force: true });
});
function request(route, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(base, { path: route, method, headers }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on('error', reject);
    req.end(body);
  });
}
async function snapshot() {
  return {
    api: (await request('/api/tasks')).text,
    disk: await fs.readFile(path.join(dataDir, 'tasks.json'), 'utf8')
  };
}

test('rejects rebinding hosts on static files and all API methods without changing storage', async () => {
  const before = await snapshot();
  const task = JSON.parse(before.api)[0];
  for (const host of ['attacker.example', `attacker.example:${server.address().port}`, `${authority}.attacker.example`, '127.0.0.1:1', 'localhost.attacker.example', `user@${authority}`]) {
    for (const [method, route] of [['GET', '/'], ['GET', '/app.js'], ['GET', '/api/tasks'], ['POST', '/api/tasks'], ['PUT', `/api/tasks/${task.id}`], ['DELETE', `/api/tasks/${task.id}`]]) {
      const res = await request(route, { method, headers: { Host: host }, body: method === 'POST' || method === 'PUT' ? JSON.stringify({ title: 'Unwanted change' }) : undefined });
      assert.equal(res.status, 403, `${method} ${route} Host: ${host}`);
      assert.ok(!res.text.includes(task.title));
      assert.equal(res.headers['access-control-allow-origin'], undefined);
    }
  }
  // Duplicate Host fields must not leave different layers disagreeing about authority.
  assert.equal((await request('/', { headers: ['Host', authority, 'Host', 'attacker.example'] })).status, 403);
  assert.deepEqual(await snapshot(), before);
});

test('rejects foreign and opaque origins, including simple POSTs that need no CORS preflight', async () => {
  const before = await snapshot();
  const task = JSON.parse(before.api)[0];
  for (const origin of ['https://attacker.example', 'null', `${base}.attacker.example`, 'http://127.0.0.1:1', `https://${authority}`, `http://localhost:${server.address().port}`]) {
    for (const [method, route] of [['GET', '/api/tasks'], ['POST', '/api/tasks'], ['PUT', `/api/tasks/${task.id}`], ['DELETE', `/api/tasks/${task.id}`], ['OPTIONS', '/api/tasks']]) {
      const res = await request(route, {
        method, headers: { Origin: origin, 'Content-Type': 'text/plain' },
        body: method === 'POST' || method === 'PUT' ? JSON.stringify({ title: 'Unwanted change' }) : undefined
      });
      assert.equal(res.status, 403, `${method} Origin: ${origin}`);
      assert.equal(res.headers['access-control-allow-origin'], undefined);
    }
  }
  assert.deepEqual(await snapshot(), before);
});

test('uses fetch metadata to block cross-site and same-site subrequests even without Origin', async () => {
  const before = await snapshot();
  for (const site of ['cross-site', 'same-site']) {
    for (const route of ['/', '/app.js', '/api/tasks']) {
      assert.equal((await request(route, { headers: { 'Sec-Fetch-Site': site, 'Sec-Fetch-Mode': 'no-cors' } })).status, 403);
    }
    assert.equal((await request('/api/tasks', {
      method: 'POST', headers: { 'Sec-Fetch-Site': site, 'Sec-Fetch-Mode': 'navigate' },
      body: JSON.stringify({ title: 'Unwanted change' })
    })).status, 403);
    // Following a normal link to the app still works.
    assert.equal((await request('/', { headers: { 'Sec-Fetch-Site': site, 'Sec-Fetch-Mode': 'navigate' } })).status, 200);
  }
  assert.deepEqual(await snapshot(), before);
});

test('preserves local UI requests, loopback aliases, and non-browser API clients', async () => {
  for (const hostname of ['127.0.0.1', 'localhost', '[::1]']) {
    const host = `${hostname}:${server.address().port}`;
    for (const headers of [{ Host: host }, { Host: host, Origin: `http://${host}`, 'Sec-Fetch-Site': 'same-origin' }]) {
      assert.equal((await request('/', { headers })).status, 200);
      const res = await request('/api/tasks', { headers });
      assert.equal(res.status, 200);
      assert.equal(res.headers['cross-origin-resource-policy'], 'same-origin');
      assert.equal(res.headers['x-frame-options'], 'DENY');
    }
  }
  assert.equal((await request('/', { headers: { 'Sec-Fetch-Site': 'none', 'Sec-Fetch-Mode': 'navigate' } })).status, 200);
  const headers = { Origin: base, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' };
  const created = await request('/api/tasks', { method: 'POST', headers, body: JSON.stringify({ title: 'Normal UI task' }) });
  assert.equal(created.status, 201);
  const route = `/api/tasks/${JSON.parse(created.text).id}`;
  assert.equal((await request(route, { method: 'PUT', headers, body: JSON.stringify({ title: 'Edited UI task', status: 'done' }) })).status, 200);
  assert.equal((await request(route, { method: 'DELETE', headers })).status, 204);
});
