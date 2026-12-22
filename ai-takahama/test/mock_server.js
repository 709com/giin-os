// 試し用の小さなサーバー。偽のDify・Claude・ElevenLabsにつないだ中継係と、対話ページを手元で動かす。
//   node test/mock_server.js  → http://localhost:8787/ を開く（?mode=video ?voice=1 ?stop=1 で切替）
const http = require('http');
const fs = require('fs');
const path = require('path');
const { create } = require('./harness');

function start(port) {
  const h = create();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const cors = { 'Access-Control-Allow-Origin': '*' };
    if (url.pathname === '/exec') {
      if (req.method === 'GET') {
        res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors));
        return res.end(JSON.stringify(h.get(Object.fromEntries(url.searchParams))));
      }
      let body = '';
      req.on('data', c => body += c);
      req.on('end', () => {
        const out = h.post(body);
        setTimeout(() => { res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors)); res.end(JSON.stringify(out)); }, 400);
      });
      return;
    }
    if (/\.webm$/.test(url.pathname)) {
      const f = path.join(process.env.VIDEO_DIR || '/nai', path.basename(url.pathname));
      if (!url.pathname.startsWith('/v/') || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'video/webm' });
      return res.end(fs.readFileSync(f));
    }
    const file = url.pathname === '/kanshin' ? 'kanshin.html' : 'ai-takahama.html';
    h.setSetting('音声を使う', url.searchParams.get('voice') === '1' ? 'はい' : 'いいえ');
    h.setSetting('強制停止', url.searchParams.get('stop') === '1' ? 'はい' : 'いいえ');
    const mode = url.searchParams.get('mode') || 'photo';
    const svg = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#cfe3d6"/><circle cx="100" cy="80" r="38" fill="#7fae93"/><rect x="40" y="130" width="120" height="90" rx="50" fill="#7fae93"/></svg>');
    const cfg = { GAS_URL: `http://localhost:${port}/exec`, MODE: mode, PHOTO: svg, VIDEO: url.searchParams.get('broken') ? { idle: '/nai.webm', think: '/nai.webm', talk: '/nai.webm' } : { idle: '/v/idle.webm', think: '/v/think.webm', talk: '/v/talk.webm', poster: svg } };
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AIたかはま（試し）</title></head><body style="margin:16px"><script>window.AI_TAKAHAMA_CONFIG=${JSON.stringify(cfg)}</script>${fs.readFileSync(path.join(__dirname, '..', 'site', file), 'utf8')}</body></html>`);
  });
  return new Promise(r => server.listen(port, () => r({ server, h })));
}
module.exports = { start };
if (require.main === module) start(8787).then(() => console.log('http://localhost:8787/'));
