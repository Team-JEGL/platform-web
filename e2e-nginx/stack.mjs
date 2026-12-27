// dist/ behind the deploy nginx template in Docker, with a stub in place of web-bff.
// GET /test/seen on the stub returns what nginx logged and what it forwarded.
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PORT = { web: 19480, bff: 19481 };
const container = `platform-web-nginx-${process.pid}`;
const dir = mkdtempSync(join(tmpdir(), 'platform-web-nginx-'));
let log = '';
const forwarded = [];

const bff = createServer((req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(body && JSON.stringify(body));
  };
  req.resume();
  if (req.url === '/test/seen') return send(200, { log, forwarded });
  const { method, url, headers } = req;
  forwarded.push({ method, url, headers });
  if (url === '/api/v1/session') {
    return send(200, { authenticated: false, csrfToken: 'csrf', user: null });
  }
  if (url === '/api/v1/email-verifications') return send(204);
  return send(404, { code: 'NOT_FOUND' });
});

function stop() {
  try {
    execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
    process.exit(0);
  }
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

// The container reads the template as another user.
chmodSync(dir, 0o755);
const template = readFileSync('deploy/nginx/platform-web.conf.template', 'utf8');
writeFileSync(
  join(dir, 'web.conf.template'),
  template.replace('listen 8080;', `listen 127.0.0.1:${PORT.web};`),
);
bff.listen(PORT.bff, '127.0.0.1');
const nginx = spawn('docker', [
  ...['run', '--rm', '--name', container, '--network', 'host'],
  ...['-e', `BFF_UPSTREAM=http://127.0.0.1:${PORT.bff}`],
  ...['-v', `${join(dir, 'web.conf.template')}:/etc/nginx/templates/default.conf.template:ro`],
  ...['-v', `${resolve('dist')}:/usr/share/nginx/html:ro`],
  'nginx:alpine',
]);
// Both the access log and the error log.
for (const stream of [nginx.stdout, nginx.stderr]) stream.on('data', (data) => (log += data));
nginx.on('exit', (code) => {
  process.stderr.write(log);
  process.exit(code ?? 1);
});
