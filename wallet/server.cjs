const http = require('node:http'),
  fs = require('node:fs');
const port = Number(process.env.QORVEIL_PORT || 4175);
const host = '127.0.0.1:' + port;
const allowed = new Set([
  'getGenesisHash',
  'getAccountInfo',
  'getMinimumBalanceForRentExemption',
  'getBalance',
  'getTokenAccountsByOwner',
  'getSignaturesForAddress',
  'getLatestBlockhash',
  'getSlot','getEpochInfo','getTransaction','getFeeForMessage','getMultipleAccounts',
  'simulateTransaction', 'sendTransaction',
  'getSignatureStatuses',
]);
http
  .createServer(async (req, res) => {
    try {
      if (req.headers.host !== host) return res.writeHead(403).end();
      if (req.url === '/rpc') {
        if (req.method !== 'POST' || req.headers.origin !== 'http://' + host)
          return res.writeHead(403).end();
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 32000) throw Error('size');
        }
        if (!allowed.has(JSON.parse(body).method)) return res.writeHead(403).end();
        const upstream = await fetch('https://api.devnet.solana.com', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
          signal: AbortSignal.timeout(30000),
        });
        return res
          .writeHead(upstream.status, { 'Content-Type': 'application/json' })
          .end(await upstream.text());
      }
      const type = {
        '/logo.png': 'image/png',
        '/': 'text/html',
        '/app.js': 'text/javascript',
        '/style.css': 'text/css',
      };
      if (!Object.hasOwn(type, req.url)) return res.writeHead(404).end();
      res.writeHead(200, {
        'Content-Type': type[req.url] + '; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'self'; connect-src 'self' https:; form-action 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      });
      res.end(fs.readFileSync(__dirname + (req.url === '/' ? '/index.html' : req.url)));
    } catch {
      res.writeHead(502).end('Devnet request failed');
    }
  })
  .listen(port, '127.0.0.1', () => console.log('http://' + host));
