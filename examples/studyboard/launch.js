'use strict';
const { spawn } = require('node:child_process');
const { createServer } = require('./server');
const port = Number(process.env.PORT ?? 3000);
async function main() {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid PORT.');
  const server = await createServer();
  server.on('error', error => { console.error(`Cannot start StudyBoard: ${error.message}`); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}`;
    console.log(`StudyBoard is running at ${url}\nKeep this window open. Press Ctrl+C to stop.`);
    const command = process.platform === 'win32' ? 'rundll32.exe' : 'xdg-open';
    const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url];
    const browser = spawn(command, args, { stdio: 'ignore', detached: true });
    browser.on('error', () => console.log(`Could not open a browser automatically. Open ${url} manually.`));
    browser.on('exit', code => { if (code) console.log(`Open ${url} manually in your browser.`); });
    browser.unref();
  });
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
