// Local preview server only (`node serve.js`). The live site runs on
// Cloudflare Pages and never runs this file.
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME = {
  '.html': 'text/html', '.js': 'application/javascript', '.jsx': 'text/jsx',
  '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml'
};

const root = path.resolve(__dirname);
const port = process.env.PORT || 8080;

// Turns a request URL into a file path inside `root`, or returns an
// { status } object when the request must be refused. Anything that would
// land outside the site folder (../, encoded ../, absolute paths, null
// bytes) is refused, so the server can never read other files on the
// machine.
function resolveRequestPath(reqUrl) {
  const raw = String(reqUrl || '/').split(/[?#]/)[0];
  let decoded;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return { status: 400 };
  }
  if (decoded.includes('\0')) return { status: 400 };
  const filePath = path.resolve(root, '.' + path.posix.sep + decoded.replace(/\\/g, '/'));
  if (filePath !== root && !filePath.startsWith(root + path.sep)) return { status: 403 };
  const wantsDir = decoded.endsWith('/') || filePath === root;
  return { filePath: wantsDir ? path.join(filePath, 'index.html') : filePath };
}

const server = http.createServer((req, res) => {
  const resolved = resolveRequestPath(req.url);
  if (resolved.status) {
    res.writeHead(resolved.status);
    res.end(resolved.status === 400 ? 'Bad request' : 'Forbidden');
    return;
  }
  // The live site serves every page at its address without ".html"
  // (/residential, /contact ...) and the site's own links use that form, so
  // a path with no extension falls back to the matching .html file here too.
  const candidates = path.extname(resolved.filePath) ? [resolved.filePath] : [resolved.filePath, resolved.filePath + '.html'];
  const tryNext = (i) => {
    const filePath = candidates[i];
    fs.readFile(filePath, (err, data) => {
      if (err && i + 1 < candidates.length) return tryNext(i + 1);
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(data);
    });
  };
  tryNext(0);
});

if (require.main === module) {
  server.listen(port, () => console.log('Serving Gulf ProClean on http://localhost:' + port));
}

module.exports = { resolveRequestPath, server };
