import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./site/', import.meta.url));
const port = Number(process.env.PORT || 8083);
const mime = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const server = createServer((req, res) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  const pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  const backgroundAsset = pathname.match(/^\/assets\/background-removal\/([a-zA-Z0-9_./-]+)$/);
  if (backgroundAsset && !backgroundAsset[1].split('/').some((part) => part === '..')) {
    const upstreamPath = `/@imgly/background-removal-data/1.7.0/dist/${backgroundAsset[1]}`;
    const upstream = httpsRequest({
      host: 'staticimgly.com',
      port: 443,
      path: upstreamPath,
      method: req.method,
      headers: { host: 'staticimgly.com' },
    });
    upstream.on('response', (response) => {
      res.writeHead(response.statusCode || 502, {
        ...response.headers,
        'cache-control': 'public, max-age=31536000, immutable',
        'cross-origin-resource-policy': 'same-origin',
      });
      response.pipe(res);
    });
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end('Background asset upstream unavailable');
    });
    upstream.end();
    return;
  }
  const relative = normalize(pathname).replace(/^([/\\]|\.\.(?:[/\\]|$))+/, '');
  let target = join(root, relative);
  if (!target.startsWith(root) || !existsSync(target) || !statSync(target).isFile()) {
    target = join(root, 'index.html');
  }
  res.setHeader('Content-Type', mime[extname(target).toLowerCase()] || 'application/octet-stream');
  if (target.includes('/assets/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  else res.setHeader('Cache-Control', 'no-cache');
  createReadStream(target).pipe(res);
});

server.on('upgrade', (req, client, head) => {
  const pathname = new URL(req.url || '/', 'http://localhost').pathname;
  if (!/^\/room\/\d{6}$/.test(pathname)) {
    client.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    return;
  }

  const upstream = httpRequest({
    host: '127.0.0.1',
    port: 8788,
    path: req.url,
    method: 'GET',
    headers: { ...req.headers, host: '127.0.0.1:8788' },
  });
  upstream.on('upgrade', (response, socket, upstreamHead) => {
    client.write(`HTTP/1.1 ${response.statusCode} ${response.statusMessage}\r\n`);
    for (let i = 0; i < response.rawHeaders.length; i += 2) {
      client.write(`${response.rawHeaders[i]}: ${response.rawHeaders[i + 1]}\r\n`);
    }
    client.write('\r\n');
    if (head.length) socket.write(head);
    if (upstreamHead.length) client.write(upstreamHead);
    client.pipe(socket);
    socket.pipe(client);
  });
  upstream.on('response', (response) => {
    response.resume();
    client.end(`HTTP/1.1 ${response.statusCode} ${response.statusMessage}\r\nConnection: close\r\n\r\n`);
  });
  upstream.on('error', () => {
    client.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n');
  });
  upstream.end();
});

server.listen(port, '127.0.0.1', () => console.log(`Privakit web listening on 127.0.0.1:${port}`));
