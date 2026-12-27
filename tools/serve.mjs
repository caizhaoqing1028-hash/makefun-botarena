// Serves the page on this computer: node tools/serve.mjs, then open the address it prints.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME = fileURLToPath(new URL('../game/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

/** The free ports a system may hand out that no browser opens. */
export const REFUSED = [1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080];

/** Start the server on `port` (0 picks a free one). Gives { url, stop }. */
export async function serveGame(port = 0) {
  const server = createServer(async (request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
    const file = join(GAME, /[\\/]$/.test(path) ? join(path, 'index.html') : path);
    try {
      if (!file.startsWith(GAME)) throw new Error('outside the page');
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch {
      response.writeHead(404).end('Not found');
    }
  });
  const listen = () => new Promise((resolve, reject) => { server.once('error', reject).listen(port, '127.0.0.1', resolve); });
  await listen();
  while (port === 0 && REFUSED.includes(server.address().port)) {
    await new Promise((resolve) => { server.close(resolve); });
    await listen();
  }
  return { url: `http://127.0.0.1:${server.address().port}/`, stop: () => { server.closeAllConnections(); server.close(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await serveGame(Number(process.env.PORT ?? 8943));
  console.log(`BotArena is at ${url}`);
}
