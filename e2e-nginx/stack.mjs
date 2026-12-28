// dist/ behind the deploy nginx template in Docker, with a stub in place of web-bff.
// GET /test/seen on the control port returns what nginx logged and what it forwarded;
// GET /test/bff?up=false stops the stub, so that nginx cannot reach its upstream, and
// GET /test/bff?answers=false leaves requests unanswered until nginx gives up.
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PORT = { web: 19480, bff: 19481, control: 19482 };
const container = `platform-web-nginx-${process.pid}`;
const dir = mkdtempSync(join(tmpdir(), 'platform-web-nginx-'));
let log = '';
let answers = true;
const forwarded = [];

const send = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(body && JSON.stringify(body));
};
const bff = createServer(async (req, res) => {
  const { method, url, headers } = req;
  forwarded.push({ method, url, headers });
  let body = '';
  for await (const chunk of req) body += chunk;
  if (!answers) return;
  if (url === '/api/v1/session') {
    return send(res, 200, { authenticated: false, csrfToken: 'csrf', user: null });
  }
  if (url === '/api/v1/email-verifications') {
    if (!JSON.parse(body).token.includes('-rejected-')) return send(res, 204);
    return send(res, 400, { code: 'AUTH_VERIFICATION_TOKEN_INVALID' });
  }
  if (url.startsWith('/api/v1/auth/callback?')) return send(res, 200, {});
  return send(res, 404, { code: 'NOT_FOUND' });
});
const control = createServer((req, res) => {
  if (req.url === '/test/seen') return send(res, 200, { log, forwarded });
  if (req.url === '/test/bff?up=true') {
    return bff.listen(PORT.bff, '127.0.0.1', () => send(res, 200, {}));
  }
  if (req.url === '/test/bff?up=false') {
    bff.close(() => send(res, 200, {}));
    return bff.closeAllConnections();
  }
  if (req.url.startsWith('/test/bff?answers=')) {
    answers = req.url.endsWith('=true');
    return send(res, 200, {});
  }
  return send(res, 404, {});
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
  template
    .replace('listen 8080;', `listen 127.0.0.1:${PORT.web};`)
    .replace('proxy_read_timeout 30s;', 'proxy_read_timeout 1s;'),
);
bff.listen(PORT.bff, '127.0.0.1');
control.listen(PORT.control, '127.0.0.1');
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
