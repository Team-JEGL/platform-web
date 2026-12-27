// Disposable stack for the integration test: the real web-bff jar and Redis, dist/ behind the
// deploy nginx template, a TLS front, a test OIDC issuer and in-memory downstream services.
// Keys are generated per run. Needs Docker and openssl; every port listens on loopback only.
import { execFileSync, spawn } from 'node:child_process';
import { createSign, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { createServer as createTlsServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const jar = resolve(process.env.BFF_JAR ?? '');
if (!process.env.BFF_JAR || !existsSync(jar)) throw new Error('Set BFF_JAR to a web-bff boot jar.');
const PORT = { front: 19443, web: 19080, bff: 19081, redis: 19379, issuer: 19100, services: 19200 };
const ORIGIN = `https://127.0.0.1:${PORT.front}`;
const ISSUER = `http://127.0.0.1:${PORT.issuer}`;
const USER = '01a22161-fe80-7000-8000-00000000a001';
const CONTENT = '01a22161-fe80-7000-8000-00000000c001';
const VERIFY_TOKEN = 'integration-only-verification-token-000000';
const AUDIENCES = ['auth-service', 'user-service', 'content-service'];
const SCOPES =
  'openid user.profile:read user.profile:write content.catalog:read content.catalog:write auth.session:manage';
const dir = mkdtempSync(join(tmpdir(), 'platform-web-bff-'));
const run = `platform-web-bff-${process.pid}`;

const jwk = (kid) => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const extra = { kid, alg: 'RS256', use: 'sig' };
  return {
    privateKey,
    secret: { ...privateKey.export({ format: 'jwk' }), ...extra },
    open: { ...publicKey.export({ format: 'jwk' }), ...extra },
  };
};
const issuerKey = jwk('issuer');
const uuid7 = () => randomUUID().replace(/^.{14}./, '01a22161-fe80-7');
const now = () => Math.floor(Date.now() / 1000);
function sign(claims) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${part({ alg: 'RS256', kid: 'issuer' })}.${part({ iss: ISSUER, iat: now(), exp: now() + 900, jti: randomUUID(), ...claims })}`;
  return `${body}.${createSign('RSA-SHA256').update(body).sign(issuerKey.privateKey, 'base64url')}`;
}

const read = async (req) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString();
};
const send = (res, status, body, headers = {}) => {
  const type = status >= 400 ? 'application/problem+json' : 'application/json';
  res.writeHead(status, { 'Content-Type': type, ...headers });
  res.end(body === undefined ? undefined : JSON.stringify(body));
};
const problem = (res, status, code, instance) =>
  send(res, status, {
    type: `urn:team-jegl:problem:${code.toLowerCase().replaceAll('_', '-')}`,
    title: code,
    status,
    instance,
    code,
    traceId: randomBytes(16).toString('hex'),
  });

const codes = new Map();
const state = {
  logoutFails: false,
  endedSessions: 0,
  empty: false,
  revision: 1,
  registrations: [],
  nickname: '통합사용자',
  bio: null,
};
const preferences = { locale: 'ko-KR', timeZone: 'Asia/Seoul', appearanceMode: 'SYSTEM' };

const issuer = createServer(async (req, res) => {
  const url = new URL(req.url, ISSUER);
  const body = await read(req);
  switch (`${req.method} ${url.pathname}`) {
    case 'GET /.well-known/openid-configuration':
      return send(res, 200, {
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: `${ISSUER}/jwks`,
        revocation_endpoint: `${ISSUER}/revoke`,
        end_session_endpoint: `${ISSUER}/logout`,
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        token_endpoint_auth_methods_supported: ['private_key_jwt'],
      });
    case 'GET /jwks':
      return send(res, 200, { keys: [issuerKey.open] });
    case 'GET /authorize': {
      const code = randomUUID();
      codes.set(code, { nonce: url.searchParams.get('nonce'), sid: uuid7() });
      const next = new URL(url.searchParams.get('redirect_uri'));
      next.searchParams.set('state', url.searchParams.get('state'));
      const denied = new URL(next);
      next.searchParams.set('code', code);
      denied.searchParams.set('error', 'access_denied');
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(
        `<h1>Test issuer</h1><a href="${next}">Continue</a> <a href="${denied}">Deny</a>`.replaceAll(
          '&',
          '&amp;',
        ),
      );
    }
    case 'POST /token': {
      const form = new URLSearchParams(body);
      if (form.get('grant_type') === 'client_credentials') {
        const scope = form.get('scope');
        const claims = { sub: 'web-bff', client_id: 'web-bff', aud: 'auth-service', scope };
        return send(res, 200, {
          access_token: sign(claims),
          token_type: 'Bearer',
          expires_in: 900,
          scope,
        });
      }
      const grant = codes.get(form.get('code'));
      if (!grant) return send(res, 400, { error: 'invalid_grant' });
      codes.delete(form.get('code'));
      const user = { sub: USER, sid: grant.sid };
      return send(res, 200, {
        access_token: sign({
          ...user,
          aud: AUDIENCES,
          client_id: 'web-bff',
          roles: ['USER'],
          amr: ['pwd'],
          scope: SCOPES,
        }),
        id_token: sign({ ...user, aud: 'web-bff', nonce: grant.nonce }),
        refresh_token: randomUUID(),
        token_type: 'Bearer',
        expires_in: 900,
        scope: SCOPES,
      });
    }
    case 'POST /revoke':
      return send(res, 200, {});
    case 'POST /api/v1/accounts':
      state.registrations.push(JSON.parse(body).email);
      return send(res, 202, { status: 'VERIFICATION_PENDING' });
    case 'POST /api/v1/email-verifications':
      if (JSON.parse(body).token !== VERIFY_TOKEN) {
        return problem(res, 400, 'AUTH_VERIFICATION_TOKEN_INVALID', url.pathname);
      }
      return send(res, 204);
  }
  if (req.method === 'DELETE' && url.pathname.startsWith('/api/v1/sessions/')) {
    const token = req.headers.authorization?.split('.')[1] ?? '';
    const { sid } = JSON.parse(Buffer.from(token, 'base64url').toString() || '{}');
    if (!sid || url.pathname !== `/api/v1/sessions/${sid}`) {
      return problem(res, 404, 'AUTH_SESSION_NOT_FOUND', url.pathname);
    }
    if (state.logoutFails) return problem(res, 503, 'DEPENDENCY_UNAVAILABLE', url.pathname);
    state.endedSessions += 1;
    return send(res, 204);
  }
  return send(res, 400, { error: 'invalid_request' });
});

const content = {
  contentId: CONTENT,
  categoryKey: 'movie',
  title: '통합 테스트 작품',
  originalTitle: null,
  description: '실제 BFF를 거쳐 온 테스트 설명입니다.',
  parentId: null,
  tags: ['테스트'],
  externalIds: [],
  releaseDate: '2026-01-31',
  attributes: {},
  visibility: 'PUBLIC',
  reviewStatus: 'APPROVED',
  registeredBy: { type: 'USER', id: USER },
  version: 1,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};
const page = (items) => ({
  items,
  page: { number: 0, size: 20, totalElements: items.length, totalPages: items.length ? 1 : 0 },
});
const services = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://services');
  const body = await read(req);
  // Test control; nginx and web-bff never route here.
  if (url.pathname === '/test/empty') {
    state.empty = url.searchParams.get('value') === 'true';
    return send(res, 200, {});
  }
  if (url.pathname === '/test/logout-fails') {
    state.logoutFails = url.searchParams.get('value') === 'true';
    return send(res, 200, {});
  }
  if (url.pathname === '/test/ended-sessions') return send(res, 200, state.endedSessions);
  if (url.pathname === '/test/registrations') return send(res, 200, state.registrations);
  if (!req.headers.authorization?.startsWith('Bearer ')) {
    return problem(res, 401, 'AUTH_REQUIRED', url.pathname);
  }
  const etag = () => `"${USER}-${state.revision}"`;
  const profile = () => ({
    userId: USER,
    nickname: state.nickname,
    bio: state.bio,
    preferences,
    growth: { level: 1, totalExperience: 0 },
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    actorKind: 'HUMAN',
    actorTags: [],
    badgeCount: 0,
    imageUrl: null,
  });
  switch (`${req.method} ${url.pathname}`) {
    case 'GET /api/v1/profiles/me':
      return send(res, 200, profile(), { ETag: etag() });
    case 'PATCH /api/v1/profiles/me': {
      if (req.headers['if-match'] && req.headers['if-match'] !== etag()) {
        return problem(res, 412, 'PRECONDITION_FAILED', url.pathname);
      }
      const { preferences: changed, ...fields } = JSON.parse(body);
      Object.assign(state, fields);
      Object.assign(preferences, changed);
      state.revision += 1;
      return send(res, 200, profile(), { ETag: etag() });
    }
    case 'GET /api/v1/categories':
      return send(
        res,
        200,
        page([
          {
            key: 'movie',
            parentKey: null,
            names: { ko: '영화', en: 'Movies' },
            active: true,
            createdAt: content.createdAt,
            updatedAt: content.updatedAt,
          },
        ]),
      );
    case 'GET /api/v1/contents':
      return send(res, 200, page(state.empty ? [] : [content]));
    case `GET /api/v1/contents/${CONTENT}`:
      return send(res, 200, content);
    case `GET /api/v1/contents/${CONTENT}/like`:
      return send(res, 200, { contentId: CONTENT, liked: false, likeCount: 0 });
    case `GET /api/v1/contents/${CONTENT}/children`:
    case `GET /api/v1/contents/${CONTENT}/reviews`:
      return send(res, 200, page([]));
  }
  return problem(res, 404, 'CONTENT_NOT_FOUND', url.pathname);
});

const pem = (name) => join(dir, name);
const certificate =
  '-x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 -addext subjectAltName=IP:127.0.0.1';
execFileSync(
  'openssl',
  ['req', ...certificate.split(' '), '-keyout', pem('tls.key'), '-out', pem('tls.crt')],
  { stdio: 'ignore' },
);
const front = createTlsServer(
  { key: readFileSync(pem('tls.key')), cert: readFileSync(pem('tls.crt')) },
  (req, res) => {
    const { url: path, method, headers } = req;
    const upstream = httpRequest(
      { host: '127.0.0.1', port: PORT.web, path, method, headers },
      (answer) => {
        res.writeHead(answer.statusCode, answer.headers);
        answer.pipe(res);
      },
    );
    upstream.on('error', () => res.writeHead(502).end());
    req.pipe(upstream);
  },
);

const containers = [];
function docker(name, ...args) {
  const container = `${run}-${name}`;
  containers.push(container);
  const flags = ['run', '--rm', '--name', container, '--network', 'host'];
  const child = spawn('docker', [...flags, ...args], { stdio: ['ignore', 'pipe', 'inherit'] });
  child.stdout.on('data', (data) => process.env.STACK_LOGS && process.stderr.write(data));
}
function stop() {
  try {
    execFileSync('docker', ['rm', '-f', ...containers], { stdio: 'ignore' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
    process.exit(0);
  }
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

issuer.listen(PORT.issuer, '127.0.0.1');
services.listen(PORT.services, '127.0.0.1');
front.listen(PORT.front, '127.0.0.1');

// Containers read these as another user; both files are throwaway and deleted on exit.
chmodSync(dir, 0o755);
writeFileSync(pem('bff.jwk'), JSON.stringify(jwk('bff').secret), { mode: 0o644 });
const template = readFileSync('deploy/nginx/platform-web.conf.template', 'utf8');
writeFileSync(
  pem('web.conf.template'),
  template.replace('listen 8080;', `listen 127.0.0.1:${PORT.web};`),
);

docker('redis', 'redis:7.4-alpine', 'redis-server', '--bind', '127.0.0.1', '--port', PORT.redis);
docker(
  'web',
  ...['-e', `BFF_UPSTREAM=http://127.0.0.1:${PORT.bff}`],
  ...['-v', `${pem('web.conf.template')}:/etc/nginx/templates/default.conf.template:ro`],
  ...['-v', `${resolve('dist')}:/usr/share/nginx/html:ro`],
  'nginx:alpine',
);
const environment = {
  SERVER_ADDRESS: '127.0.0.1',
  SERVER_PORT: PORT.bff,
  BFF_ISSUER: ISSUER,
  BFF_BROWSER_ORIGIN: ORIGIN,
  BFF_POST_LOGOUT_REDIRECT_URI: `${ORIGIN}/`,
  BFF_SIGNING_JWK: '/run/bff.jwk',
  BFF_SCOPES: SCOPES.replaceAll(' ', ','),
  BFF_ACCESS_TOKEN_AUDIENCE: 'user-service',
  BFF_SESSION_LIFETIME: '1h',
  BFF_IDLE_TIMEOUT: '30m',
  SPRING_DATA_REDIS_URL: `redis://127.0.0.1:${PORT.redis}`,
  BFF_USER_SERVICE_BASE_URL: `http://127.0.0.1:${PORT.services}`,
  BFF_CONTENT_SERVICE_BASE_URL: `http://127.0.0.1:${PORT.services}`,
};
docker(
  'bff',
  ...Object.entries(environment).flatMap(([name, value]) => ['-e', `${name}=${value}`]),
  ...['-v', `${jar}:/app.jar:ro`, '-v', `${pem('bff.jwk')}:/run/bff.jwk:ro`],
  ...['eclipse-temurin:25-jdk', 'java', '-Xmx512m', '-jar', '/app.jar'],
);
