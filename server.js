// Servidor local de KJ Picks: sirve la web y hace de proxy a la API pública de ESPN
// (evita problemas de CORS y cachea respuestas 5 minutos).
// Uso: node server.js  ->  http://localhost:3000
const http = require('http');
const https = require('https');
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const UPSTREAM = {
  site: 'https://site.api.espn.com/apis/',
  web: 'https://site.web.api.espn.com/apis/',
};
const CACHE_MS = 5 * 60 * 1000;
const cache = new Map();

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

// Pide los datos comprimidos (más rápido) y los descomprime; también cubre respuestas de error comprimidas
function fetchUpstream(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'KJPicks/1.0', Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate, br' } }, (res) => {
      const enc = res.headers['content-encoding'];
      const stream = enc === 'gzip' ? res.pipe(zlib.createGunzip()) : enc === 'deflate' ? res.pipe(zlib.createInflate())
        : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res;
      const chunks = [];
      stream.on('data', (c) => chunks.push(c));
      stream.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      stream.on('error', reject);
    }).on('error', reject);
  });
}

// Si varias peticiones iguales llegan a la vez, se hace una sola llamada a ESPN
const inflight = new Map();
function fetchShared(url) {
  if (!inflight.has(url)) inflight.set(url, fetchUpstream(url).finally(() => inflight.delete(url)));
  return inflight.get(url);
}

async function handleApi(req, res, urlObj) {
  // /api/site/...  o  /api/web/...
  const m = urlObj.pathname.match(/^\/api\/(site|web)\/(.+)$/);
  if (!m || m[2].includes('..')) { res.writeHead(400); return res.end('Bad request'); }
  const target = UPSTREAM[m[1]] + m[2] + urlObj.search;
  const hit = cache.get(target);
  if (hit && Date.now() - hit.t < CACHE_MS) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(hit.body);
  }
  try {
    const r = await fetchShared(target);
    if (r.status === 200) cache.set(target, { t: Date.now(), body: r.body });
    res.writeHead(r.status, { 'Content-Type': 'application/json' });
    res.end(r.body);
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'No se pudo contactar con la fuente de datos', detail: e.message }));
  }
}

function serveStatic(req, res, urlObj) {
  let p = decodeURIComponent(urlObj.pathname);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('No encontrado'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

http.createServer((req, res) => {
  const urlObj = new URL(req.url, 'http://localhost');
  if (urlObj.pathname.startsWith('/api/')) return handleApi(req, res, urlObj);
  serveStatic(req, res, urlObj);
}).listen(PORT, () => console.log(`KJ Picks en http://localhost:${PORT}`));
