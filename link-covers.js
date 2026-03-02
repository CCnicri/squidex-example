const http = require('http');
const crypto = require('crypto');
const urlMod = require('url');
const querystring = require('querystring');

function req(opts, body) {
  return new Promise((resolve, reject) => {
    const r = http.request(opts, (res) => {
      let d = '';
      res.on('data', (c) => { d += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: d }));
    });
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}
const cookies = {};
function mergeCookies(h) { (h['set-cookie'] || []).forEach(c => { const kv = c.split(';')[0]; const eq = kv.indexOf('='); cookies[kv.substring(0, eq).trim()] = kv.substring(eq + 1); }); }
function ck() { return Object.entries(cookies).map(([k, v]) => k + '=' + v).join('; '); }

async function auth() {
  const v = crypto.randomBytes(32).toString('base64url');
  const ch = crypto.createHash('sha256').update(v).digest('base64url');
  const st = crypto.randomBytes(16).toString('hex');
  const q = querystring.stringify({ client_id: 'squidex-frontend', redirect_uri: 'http://localhost:8085/client-callback-popup.html', response_type: 'code', response_mode: 'query', scope: 'openid profile email permissions squidex-api', state: st, nonce: st, code_challenge: ch, code_challenge_method: 'S256' });
  let r = await req({ hostname: 'localhost', port: 8085, path: '/identity-server/connect/authorize?' + q, method: 'GET' });
  mergeCookies(r.headers);
  if (r.status === 302) { r = await req({ hostname: 'localhost', port: 8085, path: r.headers.location, method: 'GET', headers: { Cookie: ck() } }); mergeCookies(r.headers); }
  const csrf = r.body.match(/name="__RequestVerificationToken"[^>]*value="([^"]*)"/)?.[1];
  const act = r.body.match(/action="([^"]*)"/)?.[1]?.replace(/&amp;/g, '&') || '/identity-server/account/login';
  const lb = querystring.stringify({ Email: 'admin@example.com', Password: 'Admin123!', __RequestVerificationToken: csrf });
  r = await req({ hostname: 'localhost', port: 8085, path: act, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(lb), Cookie: ck() } }, lb);
  mergeCookies(r.headers);
  for (let i = 0; i < 10 && (r.status === 302 || r.status === 301); i++) {
    let loc = r.headers.location || ''; const p = urlMod.parse(loc, true);
    if (p.query && p.query.code) {
      const tb = querystring.stringify({ grant_type: 'authorization_code', code: p.query.code, redirect_uri: 'http://localhost:8085/client-callback-popup.html', client_id: 'squidex-frontend', code_verifier: v });
      r = await req({ hostname: 'localhost', port: 8085, path: '/identity-server/connect/token', method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(tb) } }, tb);
      return JSON.parse(r.body).access_token;
    }
    if (loc.startsWith('http://')) loc = urlMod.parse(loc).path;
    r = await req({ hostname: 'localhost', port: 8085, path: loc, method: 'GET', headers: { Cookie: ck() } }); mergeCookies(r.headers);
  }
}

async function api(token, method, path, body) {
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const bs = body ? JSON.stringify(body) : null;
  if (bs) headers['Content-Length'] = Buffer.byteLength(bs);
  const r = await req({ hostname: 'localhost', port: 8085, path: encodeURI(path), method, headers }, bs);
  try { return { status: r.status, data: JSON.parse(r.body) }; } catch { return { status: r.status, data: r.body }; }
}

async function run() {
  console.log('Authenticating...');
  const token = await auth();

  // Get all blog posts
  const r = await api(token, 'GET', '/api/content/website/blog-post');
  if (!r.data || !r.data.items) { console.log('No blog posts found'); return; }

  // Get all assets
  const assets = await api(token, 'GET', '/api/apps/website/assets');
  const assetMap = {};
  if (assets.data && assets.data.items) {
    for (const a of assets.data.items) {
      assetMap[a.fileName] = a.id;
    }
  }
  console.log('Assets found:', Object.keys(assetMap).join(', '));

  const slugToCoverFile = {
    'why-we-switched-to-headless-cms': 'cover-headless-cms.svg',
    'practical-guide-core-web-vitals': 'cover-web-vitals.svg',
    'designing-for-accessibility': 'cover-accessibility.svg',
    'getting-started-with-docker': 'cover-docker.svg',
    'the-case-for-boring-technology': 'cover-boring-tech.svg',
  };

  console.log('\nLinking cover images to blog posts...');
  for (const item of r.data.items) {
    const slug = item.data && item.data.slug && item.data.slug.iv;
    const coverFile = slugToCoverFile[slug];
    const coverId = coverFile ? assetMap[coverFile] : null;
    if (coverId) {
      const pr = await api(token, 'PATCH', '/api/content/website/blog-post/' + item.id, {
        coverImage: { iv: [coverId] }
      });
      console.log('  ' + slug + ' -> ' + pr.status);
    } else {
      console.log('  ' + slug + ' -> no cover found');
    }
  }
  console.log('\nDone!');
}

run().catch(console.error);
