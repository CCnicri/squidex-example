const http = require('http');
const crypto = require('crypto');
const urlMod = require('url');
const querystring = require('querystring');

// --- HTTP + Auth helpers (reused from setup.js) ---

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
function mergeCookies(h) {
  (h['set-cookie'] || []).forEach(c => {
    const kv = c.split(';')[0];
    const eq = kv.indexOf('=');
    cookies[kv.substring(0, eq).trim()] = kv.substring(eq + 1);
  });
}
function ck() { return Object.entries(cookies).map(([k, v]) => k + '=' + v).join('; '); }

async function authenticate() {
  const v = crypto.randomBytes(32).toString('base64url');
  const ch = crypto.createHash('sha256').update(v).digest('base64url');
  const st = crypto.randomBytes(16).toString('hex');
  const q = querystring.stringify({
    client_id: 'squidex-frontend',
    redirect_uri: 'http://localhost:8085/client-callback-popup.html',
    response_type: 'code', response_mode: 'query',
    scope: 'openid profile email permissions squidex-api',
    state: st, nonce: st, code_challenge: ch, code_challenge_method: 'S256'
  });

  let r = await req({ hostname: 'localhost', port: 8085, path: '/identity-server/connect/authorize?' + q, method: 'GET' });
  mergeCookies(r.headers);
  if (r.status === 302) {
    r = await req({ hostname: 'localhost', port: 8085, path: r.headers.location, method: 'GET', headers: { Cookie: ck() } });
    mergeCookies(r.headers);
  }

  const csrf = r.body.match(/name="__RequestVerificationToken"[^>]*value="([^"]*)"/)?.[1];
  const act = r.body.match(/action="([^"]*)"/)?.[1]?.replace(/&amp;/g, '&') || '/identity-server/account/login';
  if (!csrf) throw new Error('No CSRF token found');

  const lb = querystring.stringify({ Email: 'admin@example.com', Password: 'Admin123!', __RequestVerificationToken: csrf });
  r = await req({
    hostname: 'localhost', port: 8085, path: act, method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(lb), Cookie: ck() }
  }, lb);
  mergeCookies(r.headers);

  for (let i = 0; i < 10 && (r.status === 302 || r.status === 301); i++) {
    let loc = r.headers.location || '';
    const p = urlMod.parse(loc, true);
    if (p.query?.code) {
      const tb = querystring.stringify({
        grant_type: 'authorization_code', code: p.query.code,
        redirect_uri: 'http://localhost:8085/client-callback-popup.html',
        client_id: 'squidex-frontend', code_verifier: v
      });
      r = await req({
        hostname: 'localhost', port: 8085, path: '/identity-server/connect/token', method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(tb) }
      }, tb);
      const data = JSON.parse(r.body);
      if (data.access_token) return data.access_token;
      throw new Error('Token exchange failed: ' + r.body);
    }
    if (loc.startsWith('http://')) loc = urlMod.parse(loc).path;
    r = await req({ hostname: 'localhost', port: 8085, path: loc, method: 'GET', headers: { Cookie: ck() } });
    mergeCookies(r.headers);
  }
  throw new Error('Auth flow failed');
}

async function api(token, method, path, body) {
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const bs = body ? JSON.stringify(body) : null;
  if (bs) headers['Content-Length'] = Buffer.byteLength(bs);
  const r = await req({ hostname: 'localhost', port: 8085, path, method, headers }, bs);
  let data;
  try { data = JSON.parse(r.body); } catch { data = r.body; }
  return { status: r.status, data };
}

// --- Main ---

async function run() {
  console.log('Authenticating as admin...');
  const token = await authenticate();
  console.log('Authenticated!\n');

  const clientId = 'site';

  // Create client on the "website" app
  console.log('Creating API client "site" on app "website"...');
  let r = await api(token, 'POST', '/api/apps/website/clients', { id: clientId });

  if (r.status === 409) {
    console.log('Client already exists, fetching details...');
    r = await api(token, 'GET', '/api/apps/website/clients');
    const client = r.data?.items?.find(c => c.id === clientId) || r.data?.find?.(c => c.id === clientId);
    if (client) {
      console.log('\n=== API Client Credentials ===');
      console.log(`SQUIDEX_CLIENT_ID=website:${client.id}`);
      console.log(`SQUIDEX_CLIENT_SECRET=${client.secret}`);
      return { id: client.id, secret: client.secret };
    }
  }

  if (r.status >= 400 && r.status !== 409) {
    console.log('Error creating client:', r.status, JSON.stringify(r.data).substring(0, 300));
    return null;
  }

  console.log(`Client created! (status: ${r.status})`);

  // Assign Reader role
  console.log('Assigning Reader role...');
  r = await api(token, 'PUT', `/api/apps/website/clients/${clientId}`, { role: 'Reader' });
  console.log(`Role assignment: ${r.status}`);

  // Fetch client list to get the secret (create response wraps it differently)
  r = await api(token, 'GET', '/api/apps/website/clients');
  const client = r.data?.items?.find(c => c.id === clientId);
  const secret = client?.secret;

  console.log('\n=== API Client Credentials ===');
  console.log(`SQUIDEX_CLIENT_ID=website:${clientId}`);
  console.log(`SQUIDEX_CLIENT_SECRET=${secret}`);
  console.log('\nAdd these to site/.env.local');

  return { id: clientId, secret };
}

run().catch(console.error);
