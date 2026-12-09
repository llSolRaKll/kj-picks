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

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon' };
// Fuentes e imágenes cambian muy poco: se cachean una semana. HTML, JS y CSS se revalidan siempre.
const LONG_CACHE = new Set(['.woff2', '.png', '.webp', '.jpg', '.jpeg', '.svg', '.ico']);
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.json']);

// Envía el cuerpo comprimido con gzip si el navegador lo acepta (los JSON de ESPN y los JS pesan mucho menos)
function send(req, res, status, headers, body, gz) {
  if (gz && /gzip/.test(req.headers['accept-encoding'] || '')) {
    res.writeHead(status, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
    return res.end(gz);
  }
  res.writeHead(status, headers);
  res.end(body);
}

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
  if (hit && Date.now() - hit.t < CACHE_MS) return send(req, res, 200, { 'Content-Type': 'application/json' }, hit.body, hit.gz);
  try {
    const r = await fetchShared(target);
    const gz = r.status === 200 ? zlib.gzipSync(r.body, { level: 6 }) : null;
    if (r.status === 200) cache.set(target, { t: Date.now(), body: r.body, gz });
    send(req, res, r.status, { 'Content-Type': 'application/json' }, r.body, gz);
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
    const ext = path.extname(file);
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': LONG_CACHE.has(ext) ? 'public, max-age=604800' : 'no-cache' };
    send(req, res, 200, headers, data, COMPRESSIBLE.has(ext) && data.length > 1024 ? zlib.gzipSync(data) : null);
  });
}

// Cada 10 minutos se borran las respuestas caducadas
setInterval(() => { const now = Date.now(); for (const [k, v] of cache) if (now - v.t > CACHE_MS) cache.delete(k); }, 10 * 60 * 1000).unref();

http.createServer((req, res) => {
  const urlObj = new URL(req.url, 'http://localhost');
  if (urlObj.pathname.startsWith('/api/')) return handleApi(req, res, urlObj);
  serveStatic(req, res, urlObj);
}).listen(PORT, () => console.log(`KJ Picks en http://localhost:${PORT}`));
