const http = require('http');
const crypto = require('crypto');
const urlMod = require('url');
const querystring = require('querystring');

function req(opts, body) {
  return new Promise(function(resolve, reject) {
    var r = http.request(opts, function(res) {
      var d = '';
      res.on('data', function(c) { d += c; });
      res.on('end', function() { resolve({ status: res.statusCode, headers: res.headers, body: d }); });
    });
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}

var cookies = {};

function mergeCookies(headers) {
  var sc = headers['set-cookie'] || [];
  sc.forEach(function(c) {
    var kv = c.split(';')[0];
    var eq = kv.indexOf('=');
    var k = kv.substring(0, eq).trim();
    var v = kv.substring(eq + 1);
    cookies[k] = v;
  });
}

function cookieHeader() {
  return Object.keys(cookies).map(function(k) { return k + '=' + cookies[k]; }).join('; ');
}

function getLoc(headers) {
  return headers.location || '';
}

async function main() {
  // PKCE
  var verifierBuf = crypto.randomBytes(32);
  var verifier = verifierBuf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  var challenge = crypto.createHash('sha256').update(verifier).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  var state = crypto.randomBytes(16).toString('hex');
  var nonce = crypto.randomBytes(16).toString('hex');

  // Step 1: Start authorization
  var authQ = querystring.stringify({
    client_id: 'squidex-frontend',
    redirect_uri: 'http://localhost:8085/client-callback-popup.html',
    response_type: 'code',
    response_mode: 'query',
    scope: 'openid profile email permissions squidex-api',
    state: state,
    nonce: nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256'
  });

  var res = await req({ hostname: 'localhost', port: 8085, path: '/identity-server/connect/authorize?' + authQ, method: 'GET' });
  mergeCookies(res.headers);
  console.log('1. Auth:', res.status, getLoc(res.headers).substring(0, 80));

  // Step 2: Follow redirect to login
  if (res.status === 302) {
    res = await req({ hostname: 'localhost', port: 8085, path: getLoc(res.headers), method: 'GET', headers: { Cookie: cookieHeader() } });
    mergeCookies(res.headers);
  }

  // Step 3: Extract CSRF and login
  var csrfMatch = res.body.match(/name="__RequestVerificationToken"[^>]*value="([^"]*)"/);
  var actionMatch = res.body.match(/action="([^"]*)"/);
  var action = actionMatch ? actionMatch[1].replace(/&amp;/g, '&') : '/identity-server/account/login';

  if (!csrfMatch) { console.log('No CSRF token found'); console.log(res.body.substring(0, 300)); return; }
  var csrf = csrfMatch[1];

  var loginBody = querystring.stringify({
    Email: 'admin@example.com',
    Password: 'Admin123!',
    __RequestVerificationToken: csrf
  });

  res = await req({
    hostname: 'localhost', port: 8085, path: action, method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(loginBody), Cookie: cookieHeader() }
  }, loginBody);
  mergeCookies(res.headers);
  console.log('2. Login:', res.status, getLoc(res.headers).substring(0, 120));

  // Step 4: Follow redirects to get the authorization code
  var maxRedir = 10;
  while ((res.status === 302 || res.status === 301) && maxRedir-- > 0) {
    var loc = getLoc(res.headers);
    if (!loc) break;

    // Check if we got the code
    var parsed = urlMod.parse(loc, true);
    if (parsed.query && parsed.query.code) {
      console.log('3. Got auth code!');

      // Step 5: Exchange code for token
      var tokenBody = querystring.stringify({
        grant_type: 'authorization_code',
        code: parsed.query.code,
        redirect_uri: 'http://localhost:8085/client-callback-popup.html',
        client_id: 'squidex-frontend',
        code_verifier: verifier
      });

      res = await req({
        hostname: 'localhost', port: 8085, path: '/identity-server/connect/token', method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(tokenBody) }
      }, tokenBody);

      var tokenData = JSON.parse(res.body);
      if (tokenData.access_token) {
        console.log('4. Got access token!');
        return tokenData.access_token;
      } else {
        console.log('Token error:', res.body.substring(0, 300));
        return null;
      }
    }

    // Handle absolute URLs
    if (loc.startsWith('http://')) {
      var p = urlMod.parse(loc);
      loc = p.path;
    }

    res = await req({
      hostname: 'localhost', port: 8085, path: loc, method: 'GET',
      headers: { Cookie: cookieHeader() }
    });
    mergeCookies(res.headers);
    console.log('  Redirect:', res.status, getLoc(res.headers).substring(0, 120));
  }

  console.log('Did not get code. Final status:', res.status);
  return null;
}

async function apiCall(token, method, path, body) {
  var headers = {
    'Authorization': 'Bearer ' + token,
    'Content-Type': 'application/json'
  };
  var bodyStr = body ? JSON.stringify(body) : null;
  if (bodyStr) headers['Content-Length'] = Buffer.byteLength(bodyStr);

  var res = await req({
    hostname: 'localhost', port: 8085, path: path, method: method,
    headers: headers
  }, bodyStr);

  var result = null;
  try { result = JSON.parse(res.body); } catch(e) { result = res.body; }
  return { status: res.status, data: result };
}

async function run() {
  console.log('=== Authenticating ===');
  var token = await main();
  if (!token) { console.log('FAILED to get token'); return; }

  console.log('\n=== Creating app "website" ===');
  var r = await apiCall(token, 'POST', '/api/apps', { name: 'website' });
  console.log('Create app:', r.status);
  if (r.status === 409) console.log('App already exists, continuing...');
  else if (r.status >= 400) { console.log(JSON.stringify(r.data).substring(0, 200)); }

  // Schema 1: page
  console.log('\n=== Creating schema "page" ===');
  r = await apiCall(token, 'POST', '/api/apps/website/schemas', {
    name: 'page',
    type: 'Default',
    isPublished: true,
    properties: { label: 'Page' },
    fields: [
      {
        name: 'title',
        properties: { fieldType: 'String', label: 'Title', isRequired: true, editor: 'Input' }
      },
      {
        name: 'slug',
        properties: { fieldType: 'String', label: 'Slug', isRequired: true, isUnique: true, editor: 'Slug' }
      },
      {
        name: 'body',
        properties: { fieldType: 'String', label: 'Body', editor: 'RichText' }
      },
      {
        name: 'metaTitle',
        properties: { fieldType: 'String', label: 'Meta Title', editor: 'Input' }
      },
      {
        name: 'metaDescription',
        properties: { fieldType: 'String', label: 'Meta Description', editor: 'TextArea' }
      }
    ],
    fieldsInLists: ['title', 'slug'],
    fieldsInReferences: ['title']
  });
  console.log('Create page schema:', r.status);
  if (r.status >= 400) console.log(JSON.stringify(r.data).substring(0, 300));

  // Schema 2: blog-post
  console.log('\n=== Creating schema "blog-post" ===');
  r = await apiCall(token, 'POST', '/api/apps/website/schemas', {
    name: 'blog-post',
    type: 'Default',
    isPublished: true,
    properties: { label: 'Blog Post' },
    fields: [
      {
        name: 'title',
        properties: { fieldType: 'String', label: 'Title', isRequired: true, editor: 'Input' }
      },
      {
        name: 'slug',
        properties: { fieldType: 'String', label: 'Slug', isRequired: true, isUnique: true, editor: 'Slug' }
      },
      {
        name: 'excerpt',
        properties: { fieldType: 'String', label: 'Excerpt', editor: 'TextArea' }
      },
      {
        name: 'body',
        properties: { fieldType: 'String', label: 'Body', editor: 'RichText' }
      },
      {
        name: 'coverImage',
        properties: { fieldType: 'Assets', label: 'Cover Image' }
      },
      {
        name: 'author',
        properties: { fieldType: 'String', label: 'Author', editor: 'Input' }
      },
      {
        name: 'tags',
        properties: { fieldType: 'Tags', label: 'Tags' }
      },
      {
        name: 'metaTitle',
        properties: { fieldType: 'String', label: 'Meta Title', editor: 'Input' }
      },
      {
        name: 'metaDescription',
        properties: { fieldType: 'String', label: 'Meta Description', editor: 'TextArea' }
      }
    ],
    fieldsInLists: ['title', 'slug', 'author'],
    fieldsInReferences: ['title']
  });
  console.log('Create blog-post schema:', r.status);
  if (r.status >= 400) console.log(JSON.stringify(r.data).substring(0, 300));

  // Schema 3: navigation
  console.log('\n=== Creating schema "navigation" ===');
  r = await apiCall(token, 'POST', '/api/apps/website/schemas', {
    name: 'navigation',
    type: 'Singleton',
    isPublished: true,
    properties: { label: 'Navigation' },
    fields: [
      {
        name: 'items',
        properties: { fieldType: 'Array', label: 'Menu Items' },
        nested: [
          {
            name: 'label',
            properties: { fieldType: 'String', label: 'Label', isRequired: true, editor: 'Input' }
          },
          {
            name: 'url',
            properties: { fieldType: 'String', label: 'URL', editor: 'Input' }
          },
          {
            name: 'page',
            properties: { fieldType: 'References', label: 'Page', schemaIds: [] }
          }
        ]
      }
    ]
  });
  console.log('Create navigation schema:', r.status);
  if (r.status >= 400) console.log(JSON.stringify(r.data).substring(0, 300));

  // Schema 4: site-settings
  console.log('\n=== Creating schema "site-settings" ===');
  r = await apiCall(token, 'POST', '/api/apps/website/schemas', {
    name: 'site-settings',
    type: 'Singleton',
    isPublished: true,
    properties: { label: 'Site Settings' },
    fields: [
      {
        name: 'siteName',
        properties: { fieldType: 'String', label: 'Site Name', isRequired: true, editor: 'Input' }
      },
      {
        name: 'siteDescription',
        properties: { fieldType: 'String', label: 'Site Description', editor: 'TextArea' }
      },
      {
        name: 'logo',
        properties: { fieldType: 'Assets', label: 'Logo' }
      },
      {
        name: 'favicon',
        properties: { fieldType: 'Assets', label: 'Favicon' }
      },
      {
        name: 'footerText',
        properties: { fieldType: 'String', label: 'Footer Text', editor: 'Input' }
      }
    ]
  });
  console.log('Create site-settings schema:', r.status);
  if (r.status >= 400) console.log(JSON.stringify(r.data).substring(0, 300));

  console.log('\n=== Done! ===');
  console.log('App "website" with 4 schemas created.');
  console.log('Visit http://localhost:8085 to manage content.');
}

run().catch(function(e) { console.error(e); });
