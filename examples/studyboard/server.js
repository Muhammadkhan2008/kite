'use strict';
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');

const PUBLIC = path.join(__dirname, 'public');
const DEFAULT_DATA = process.platform === 'win32'
  ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'StudyBoard')
  : path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'studyboard');
const LIMIT = 100 * 1024;
const STATUSES = ['todo', 'doing', 'done'];

function problem(status, message) { return Object.assign(new Error(message), { status }); }
function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw problem(400, 'Expected a task object.');
  const { title, notes = '', due = '', status = 'todo' } = input;
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 160) throw problem(400, 'Title must be 1–160 characters.');
  if (typeof notes !== 'string' || notes.length > 5000) throw problem(400, 'Notes must be at most 5000 characters.');
  if (!STATUSES.includes(status)) throw problem(400, 'Invalid task status.');
  if (typeof due !== 'string' || (due !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(due) || !Number.isFinite(Date.parse(due)) || new Date(due).toISOString().slice(0, 10) !== due))) throw problem(400, 'Use a valid due date (YYYY-MM-DD).');
  return { title: title.trim(), notes, due, status };
}
function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function body(req) {
  const length = req.headers['content-length'];
  if (length && Number(length) > LIMIT) { req.resume(); throw problem(413, 'Request body exceeds 100 KB.'); }
  return new Promise((resolve, reject) => {
    let size = 0, exceeded = false;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > LIMIT) {
        if (!exceeded) reject(problem(413, 'Request body exceeds 100 KB.'));
        exceeded = true;
        chunks.length = 0;
      } else if (!exceeded) chunks.push(chunk);
    });
    req.on('end', () => {
      if (exceeded) return;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(problem(400, 'Invalid JSON.')); }
    });
    req.on('error', reject);
    req.on('aborted', () => reject(problem(400, 'Incomplete request body.')));
  });
}

// Loopback binding alone does not stop browser requests or DNS rebinding.
function checkBrowserRequest(req) {
  const port = req.socket.localPort;
  const hosts = ['127.0.0.1', 'localhost', '[::1]'];
  const authorities = hosts.flatMap(host => port === 80 ? [host, `${host}:80`] : [`${host}:${port}`]);
  const host = req.headers.host;
  if (typeof host !== 'string' || !authorities.includes(host.toLowerCase()) ||
      req.rawHeaders.filter((value, index) => index % 2 === 0 && value.toLowerCase() === 'host').length !== 1) {
    throw problem(403, 'Use the local StudyBoard address.');
  }
  // Compare the entire origin, including scheme and port; "null" is untrusted.
  if (req.headers.origin !== undefined && req.headers.origin !== new URL(`http://${host}`).origin) {
    throw problem(403, 'Cross-origin requests are forbidden.');
  }
  const site = req.headers['sec-fetch-site'];
  const navigation = req.headers['sec-fetch-mode'] === 'navigate' && ['GET', 'HEAD'].includes(req.method);
  if (site && !['same-origin', 'none'].includes(site) && !navigation) {
    throw problem(403, 'Cross-site requests are forbidden.');
  }
}

async function createServer({ dataDir = process.env.DATA_DIR || DEFAULT_DATA } = {}) {
  await fs.mkdir(dataDir, { recursive: true });
  const filename = path.join(dataDir, 'tasks.json');
  let tasks;
  try {
    tasks = JSON.parse(await fs.readFile(filename, 'utf8'));
    if (!Array.isArray(tasks)) throw new Error('Expected an array.');
    for (const task of tasks) {
      validate(task);
      if (typeof task.id !== 'string') throw new Error('Missing task ID.');
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`Cannot read ${filename}: ${error.message}`);
    tasks = [
      { title: 'Plan this week’s study sessions', notes: 'Pick your top three learning goals and block out some focused time.', status: 'todo', due: '' },
      { title: 'Review your lecture notes', notes: 'Turn the key ideas into a short set of flashcards.', status: 'doing', due: '' },
      { title: 'Set up your study space', notes: 'A clear desk, a drink of water, and a fresh start.', status: 'done', due: '' }
    ].map(task => ({ ...task, id: randomUUID(), createdAt: new Date().toISOString() }));
    await fs.writeFile(filename, JSON.stringify(tasks, null, 2));
  }
  // Serialize mutations; commit memory only after an atomic on-disk replacement.
  let queue = Promise.resolve();
  function mutate(fn) {
    const next = queue.then(async () => {
      const copy = tasks.map(task => ({ ...task }));
      const result = fn(copy);
      const temporary = path.join(dataDir, 'tasks.json.tmp');
      await fs.writeFile(temporary, JSON.stringify(copy, null, 2));
      await fs.rename(temporary, filename);
      tasks = copy;
      return result;
    });
    queue = next.catch(() => {});
    return next;
  }
  return http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'");
    try {
      checkBrowserRequest(req);
      // Parse the raw path before URL normalization to reject traversal attempts.
      let pathname;
      try { pathname = decodeURIComponent(req.url.split('?')[0]); }
      catch { throw problem(400, 'Malformed URL.'); }
      if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').includes('..')) throw problem(403, 'Path outside public is forbidden.');
      if (pathname === '/api/tasks' || pathname.startsWith('/api/tasks/')) {
        const id = pathname === '/api/tasks' ? null : pathname.slice('/api/tasks/'.length);
        if (req.method === 'GET' && id === null) return json(res, 200, tasks);
        if (req.method === 'POST' && id === null) {
          const fields = validate(await body(req));
          const task = { ...fields, id: randomUUID(), createdAt: new Date().toISOString() };
          await mutate(copy => copy.push(task));
          return json(res, 201, task);
        }
        if (req.method === 'PUT' && id) {
          const fields = validate(await body(req));
          const result = await mutate(copy => {
            const index = copy.findIndex(task => task.id === id);
            if (index < 0) throw problem(404, 'Task not found.');
            copy[index] = { ...copy[index], ...fields };
            return copy[index];
          });
          return json(res, 200, result);
        }
        if (req.method === 'DELETE' && id) {
          await mutate(copy => {
            const index = copy.findIndex(task => task.id === id);
            if (index < 0) throw problem(404, 'Task not found.');
            copy.splice(index, 1);
          });
          res.writeHead(204); return res.end();
        }
        res.setHeader('Allow', id ? 'PUT, DELETE' : 'GET, POST');
        throw problem(405, 'Method not allowed.');
      }
      if (pathname.startsWith('/api/')) throw problem(404, 'API route not found.');
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.setHeader('Allow', 'GET, HEAD'); throw problem(405, 'Method not allowed.');
      }
      const file = path.resolve(PUBLIC, '.' + (pathname === '/' ? '/index.html' : pathname));
      const relative = path.relative(PUBLIC, file);
      if (relative.startsWith('..') || path.isAbsolute(relative)) throw problem(403, 'Path outside public is forbidden.');
      let data;
      try {
        const real = await fs.realpath(file);
        const realRelative = path.relative(await fs.realpath(PUBLIC), real);
        if (realRelative.startsWith('..') || path.isAbsolute(realRelative)) throw problem(403, 'Path outside public is forbidden.');
        if (!(await fs.stat(real)).isFile()) throw problem(404, 'Not found.');
        data = await fs.readFile(real);
      } catch (error) {
        if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) throw problem(404, 'Not found.');
        throw error;
      }
      const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      if (!error.status) console.error(error);
      if (!res.headersSent) json(res, error.status || 500, { error: error.status ? error.message : 'Internal server error.' });
      else res.end();
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('PORT must be an integer from 0 to 65535.'); process.exitCode = 1;
  } else {
    createServer().then(server => {
      server.on('error', error => { console.error(error.message); process.exitCode = 1; });
      server.listen(port, '127.0.0.1', () => {
        console.log(`StudyBoard: http://127.0.0.1:${server.address().port}`);
        console.log(`Data: ${path.resolve(process.env.DATA_DIR || DEFAULT_DATA)}`);
      });
    }).catch(error => { console.error(error.message); process.exitCode = 1; });
  }
}
module.exports = { createServer };
