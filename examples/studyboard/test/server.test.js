'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { once } = require('node:events');
const { createServer } = require('../server');
let server, base, dataDir;
async function start() {
  server = await createServer({ dataDir });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
}
async function stop() {
  const closed = new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  server.closeIdleConnections();
  await closed;
}
function raw(urlPath, { method = 'GET', chunks = [], headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(base + '/', { path: urlPath, method, headers }, res => {
      let body = '';
      res.setEncoding('utf8'); res.on('data', chunk => body += chunk);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    for (const chunk of chunks) req.write(chunk);
    req.end();
  });
}
async function send(method, route, data) {
  return fetch(base + route, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
}
before(async () => { dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'studyboard-test-')); await start(); });
after(async () => { if (server?.listening) await stop(); if (dataDir) await fs.rm(dataDir, { recursive: true, force: true }); });

test('serves the complete local UI, correct MIME types, and HEAD', async () => {
  for (const [route, type, text] of [['/', 'text/html', 'StudyBoard'], ['/app.js', 'application/javascript', 'dragstart'], ['/style.css', 'text/css', '@media']]) {
    const res = await fetch(base + route);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-type').startsWith(type === 'application/javascript' ? 'text/javascript' : type));
    assert.ok((await res.text()).includes(text));
    assert.ok(res.headers.get('content-security-policy').includes("script-src 'self'"));
  }
  const head = await fetch(base + '/', { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(await head.text(), '');
  assert.equal((await fetch(base + '/missing')).status, 404);
  assert.equal((await fetch(base + '/api/missing')).status, 404);
  assert.equal((await send('POST', '/', {})).status, 405);
});

test('creates, edits, moves, persists across restarts, and deletes tasks', async () => {
  const initial = await (await fetch(base + '/api/tasks')).json();
  assert.equal(initial.length, 3);
  const create = await send('POST', '/api/tasks', { title: '  Practice calculus  ', notes: '<b>Not HTML</b>', due: '2020-01-01', status: 'todo' });
  assert.equal(create.status, 201);
  const task = await create.json();
  assert.equal(task.title, 'Practice calculus'); assert.ok(task.id);
  for (const status of ['doing', 'done']) {
    const edit = await send('PUT', `/api/tasks/${task.id}`, { ...task, status, title: 'Revised task' });
    assert.equal(edit.status, 200); assert.equal((await edit.json()).status, status);
  }
  const disk = JSON.parse(await fs.readFile(path.join(dataDir, 'tasks.json'), 'utf8'));
  assert.equal(disk.find(t => t.id === task.id).status, 'done');
  await stop(); await start();
  const restored = await (await fetch(base + '/api/tasks')).json();
  assert.equal(restored.find(t => t.id === task.id).title, 'Revised task');
  assert.equal((await send('DELETE', `/api/tasks/${task.id}`)).status, 204);
  assert.equal((await send('DELETE', `/api/tasks/${task.id}`)).status, 404);
  assert.equal((await send('PUT', '/api/tasks/nonexistent', { title: 'A' })).status, 404);
  assert.equal((await fetch(base + '/api/tasks', { method: 'PATCH' })).status, 405);
});

test('validates fields, dates, and malformed JSON without damaging data', async () => {
  const before = await (await fetch(base + '/api/tasks')).json();
  const invalid = [null, [], {}, { title: '  ' }, { title: 'x'.repeat(161) }, { title: 12 }, { title: 'ok', notes: 12 }, { title: 'ok', notes: 'x'.repeat(5001) }, { title: 'ok', status: 'unknown' }, { title: 'ok', due: '2025-02-29' }, { title: 'ok', due: '2024-04-31' }, { title: 'ok', due: 'tomorrow' }];
  for (const value of invalid) assert.equal((await send('POST', '/api/tasks', value)).status, 400, JSON.stringify(value));
  for (const content of ['{oops', '', '{"title":']) {
    const res = await raw('/api/tasks', { method: 'POST', chunks: [content] });
    assert.equal(res.status, 400); assert.match(JSON.parse(res.body).error, /Invalid JSON/);
  }
  assert.deepEqual(await (await fetch(base + '/api/tasks')).json(), before);
  const valid = await send('POST', '/api/tasks', { title: 'Leap day', due: '2024-02-29' });
  assert.equal(valid.status, 201);
  await send('DELETE', `/api/tasks/${(await valid.json()).id}`);
});

test('rejects bodies exceeding 100 KB for content-length and chunked transfer', async () => {
  const oversized = 'x'.repeat(100 * 1024 + 1);
  const fixed = await raw('/api/tasks', { method: 'POST', headers: { 'Content-Length': Buffer.byteLength(oversized) }, chunks: [oversized] });
  assert.equal(fixed.status, 413); assert.match(JSON.parse(fixed.body).error, /100 KB/);
  const chunked = await raw('/api/tasks', { method: 'POST', chunks: [oversized.slice(0, 50000), oversized.slice(50000)] });
  assert.equal(chunked.status, 413); assert.match(JSON.parse(chunked.body).error, /100 KB/);
  // Exactly 100 KB is parsed (and rejected as malformed JSON), not rejected as oversized.
  assert.equal((await raw('/api/tasks', { method: 'POST', chunks: ['x'.repeat(100 * 1024)] })).status, 400);
  assert.equal((await fetch(base + '/api/tasks')).status, 200);
});

test('refuses raw, encoded, and Windows-style path traversal', async () => {
  for (const route of ['/../server.js', '/%2e%2e/server.js', '/%2e%2e%2fserver.js', '/a/../../server.js', '/..%5cserver.js', '/%5c..%5cserver.js', '/%00index.html']) {
    const res = await raw(route);
    assert.equal(res.status, 403, route); assert.ok(!res.body.includes('createServer'));
  }
  assert.equal((await raw('/%ZZ')).status, 400);
  assert.equal((await raw('/server.js')).status, 404);
});

test('serializes concurrent writes without losing tasks', async () => {
  const responses = await Promise.all(Array.from({ length: 12 }, (_, i) => send('POST', '/api/tasks', { title: `Concurrent ${i}` })));
  const created = await Promise.all(responses.map(res => { assert.equal(res.status, 201); return res.json(); }));
  const saved = await (await fetch(base + '/api/tasks')).json();
  for (const task of created) assert.ok(saved.some(item => item.id === task.id));
  const disk = JSON.parse(await fs.readFile(path.join(dataDir, 'tasks.json'), 'utf8'));
  assert.deepEqual(disk, saved);
  await Promise.all(created.map(task => send('DELETE', `/api/tasks/${task.id}`)));
});

test('refuses corrupted storage instead of silently replacing it', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studyboard-corrupt-'));
  try {
    const filename = path.join(dir, 'tasks.json');
    await fs.writeFile(filename, 'broken');
    await assert.rejects(createServer({ dataDir: dir }), /Cannot read/);
    assert.equal(await fs.readFile(filename, 'utf8'), 'broken');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
