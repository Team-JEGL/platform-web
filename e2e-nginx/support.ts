import { randomUUID } from 'node:crypto';
import { connect } from 'node:net';
import { expect, type APIRequestContext } from '@playwright/test';

export const CONTROL = 'http://127.0.0.1:19482/test';

export interface Seen {
  log: string;
  forwarded: { method: string; url: string; headers: Record<string, string> }[];
}

/** Everything nginx logged and forwarded so far. The marker proves the log has caught up. */
export async function seen(request: APIRequestContext): Promise<Seen> {
  const marker = `/assets/${randomUUID()}`;
  await request.get(marker);
  let result: Seen | undefined;
  await expect
    .poll(async () => {
      result = (await (await request.get(`${CONTROL}/seen`)).json()) as Seen;
      return result.log;
    })
    .toContain(marker);
  return result!;
}

/** Sends bytes as they are, where a URL parser would tidy them up. Resolves to the status. */
export function raw(requestLine: string, headers: Record<string, string> = {}): Promise<number> {
  const lines = Object.entries({ Host: '127.0.0.1', Connection: 'close', ...headers });
  return new Promise((resolve, reject) => {
    let answer = '';
    const socket = connect(19480, '127.0.0.1', () =>
      socket.write(
        `${requestLine}\r\n${lines.map(([name, value]) => `${name}: ${value}\r\n`).join('')}\r\n`,
      ),
    );
    socket.setTimeout(5_000, () => socket.destroy(new Error(`No answer: ${requestLine}`)));
    socket.on('data', (data) => (answer += data));
    socket.on('error', reject);
    socket.on('close', () => resolve(Number(/^HTTP\/1\.1 (\d{3}) /.exec(answer)?.[1])));
  });
}
