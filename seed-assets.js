const http = require('http');
const crypto = require('crypto');
const urlMod = require('url');
const querystring = require('querystring');

// --- Auth (same as before) ---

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
    if (p.query?.code) { const tb = querystring.stringify({ grant_type: 'authorization_code', code: p.query.code, redirect_uri: 'http://localhost:8085/client-callback-popup.html', client_id: 'squidex-frontend', code_verifier: v }); r = await req({ hostname: 'localhost', port: 8085, path: '/identity-server/connect/token', method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(tb) } }, tb); return JSON.parse(r.body).access_token; }
    if (loc.startsWith('http://')) loc = urlMod.parse(loc).path;
    r = await req({ hostname: 'localhost', port: 8085, path: loc, method: 'GET', headers: { Cookie: ck() } }); mergeCookies(r.headers);
  }
}

// --- SVG generators ---

function makeSvg(width, height, content) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`;
}

function logo() {
  return makeSvg(240, 60, `
    <rect width="240" height="60" rx="8" fill="#1a1a2e"/>
    <circle cx="30" cy="30" r="16" fill="none" stroke="#e94560" stroke-width="3"/>
    <circle cx="30" cy="30" r="8" fill="#e94560"/>
    <text x="56" y="36" font-family="Arial,sans-serif" font-size="22" font-weight="bold" fill="#eee">Studio Digital</text>
  `);
}

function favicon() {
  return makeSvg(64, 64, `
    <rect width="64" height="64" rx="14" fill="#1a1a2e"/>
    <circle cx="32" cy="32" r="20" fill="none" stroke="#e94560" stroke-width="4"/>
    <circle cx="32" cy="32" r="10" fill="#e94560"/>
  `);
}

function heroImage(title, bgColor, accentColor) {
  // Abstract geometric hero
  const shapes = [];
  const seed = Array.from(title).reduce((a, c) => a + c.charCodeAt(0), 0);
  const rng = (i) => ((seed * (i + 1) * 9301 + 49297) % 233280) / 233280;

  shapes.push(`<rect width="1200" height="630" fill="${bgColor}"/>`);

  // Grid of geometric shapes
  for (let i = 0; i < 12; i++) {
    const x = rng(i * 3) * 1100 + 50;
    const y = rng(i * 3 + 1) * 530 + 50;
    const size = rng(i * 3 + 2) * 80 + 30;
    const opacity = (rng(i * 5) * 0.3 + 0.1).toFixed(2);
    const type = Math.floor(rng(i * 7) * 3);
    if (type === 0) {
      shapes.push(`<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(size / 2).toFixed(0)}" fill="${accentColor}" opacity="${opacity}"/>`);
    } else if (type === 1) {
      shapes.push(`<rect x="${(x - size / 2).toFixed(0)}" y="${(y - size / 2).toFixed(0)}" width="${size.toFixed(0)}" height="${size.toFixed(0)}" rx="6" fill="${accentColor}" opacity="${opacity}" transform="rotate(${(rng(i * 11) * 45).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)})"/>`);
    } else {
      const pts = `${x.toFixed(0)},${(y - size / 2).toFixed(0)} ${(x + size / 2).toFixed(0)},${(y + size / 2).toFixed(0)} ${(x - size / 2).toFixed(0)},${(y + size / 2).toFixed(0)}`;
      shapes.push(`<polygon points="${pts}" fill="${accentColor}" opacity="${opacity}"/>`);
    }
  }

  // Title text
  const lines = title.length > 30 ? [title.substring(0, title.lastIndexOf(' ', 30)), title.substring(title.lastIndexOf(' ', 30) + 1)] : [title];
  lines.forEach((line, i) => {
    shapes.push(`<text x="600" y="${290 + i * 55}" text-anchor="middle" font-family="Arial,sans-serif" font-size="44" font-weight="bold" fill="white" opacity="0.9">${line}</text>`);
  });

  return makeSvg(1200, 630, shapes.join('\n'));
}

function teamPhoto() {
  // Stylized team illustration
  return makeSvg(800, 500, `
    <rect width="800" height="500" fill="#16213e"/>
    <rect x="0" y="350" width="800" height="150" fill="#0f3460"/>
    <!-- Person 1 -->
    <circle cx="200" cy="220" r="45" fill="#e94560"/>
    <rect x="165" y="270" width="70" height="90" rx="10" fill="#e94560"/>
    <!-- Person 2 -->
    <circle cx="400" cy="200" r="50" fill="#533483"/>
    <rect x="360" y="255" width="80" height="100" rx="10" fill="#533483"/>
    <!-- Person 3 -->
    <circle cx="600" cy="225" r="42" fill="#0f3460"/>
    <rect x="568" y="272" width="64" height="85" rx="10" fill="#0f3460"/>
    <!-- Decorative dots -->
    <circle cx="100" cy="100" r="8" fill="#e94560" opacity="0.3"/>
    <circle cx="700" cy="80" r="12" fill="#533483" opacity="0.3"/>
    <circle cx="650" cy="150" r="6" fill="#e94560" opacity="0.2"/>
    <circle cx="150" cy="400" r="10" fill="#533483" opacity="0.2"/>
    <text x="400" y="460" text-anchor="middle" font-family="Arial,sans-serif" font-size="28" fill="white" opacity="0.7">Our Team</text>
  `);
}

function officePhoto() {
  // Stylized office/workspace illustration
  return makeSvg(800, 500, `
    <rect width="800" height="500" fill="#1a1a2e"/>
    <!-- Desk -->
    <rect x="100" y="300" width="600" height="20" rx="4" fill="#16213e"/>
    <rect x="130" y="320" width="20" height="120" fill="#16213e"/>
    <rect x="650" y="320" width="20" height="120" fill="#16213e"/>
    <!-- Monitor -->
    <rect x="280" y="160" width="240" height="140" rx="8" fill="#0f3460"/>
    <rect x="290" y="170" width="220" height="110" rx="4" fill="#533483"/>
    <rect x="380" y="300" width="40" height="10" fill="#0f3460"/>
    <!-- Code lines on screen -->
    <rect x="310" y="190" width="100" height="6" rx="3" fill="#e94560" opacity="0.7"/>
    <rect x="310" y="205" width="150" height="6" rx="3" fill="#eee" opacity="0.3"/>
    <rect x="310" y="220" width="80" height="6" rx="3" fill="#eee" opacity="0.3"/>
    <rect x="310" y="235" width="130" height="6" rx="3" fill="#e94560" opacity="0.5"/>
    <rect x="310" y="250" width="60" height="6" rx="3" fill="#eee" opacity="0.3"/>
    <!-- Coffee cup -->
    <rect x="580" y="270" width="30" height="30" rx="4" fill="#e94560"/>
    <rect x="610" y="278" width="12" height="14" rx="7" fill="none" stroke="#e94560" stroke-width="3"/>
    <!-- Plant -->
    <circle cx="170" cy="260" r="25" fill="#16a085" opacity="0.8"/>
    <circle cx="190" cy="250" r="20" fill="#1abc9c" opacity="0.7"/>
    <circle cx="155" cy="248" r="18" fill="#16a085" opacity="0.6"/>
    <rect x="172" y="280" width="8" height="25" fill="#795548"/>
    <rect x="162" y="290" width="28" height="15" rx="4" fill="#0f3460"/>
    <text x="400" y="470" text-anchor="middle" font-family="Arial,sans-serif" font-size="24" fill="white" opacity="0.5">Our Workspace</text>
  `);
}

function serviceIcon(name, color) {
  const icons = {
    'web-design': `<rect x="14" y="10" width="72" height="48" rx="6" fill="none" stroke="${color}" stroke-width="3"/><rect x="22" y="18" width="56" height="32" rx="2" fill="${color}" opacity="0.2"/><line x1="50" y1="58" x2="50" y2="72" stroke="${color}" stroke-width="3"/><line x1="34" y1="72" x2="66" y2="72" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`,
    'ecommerce': `<circle cx="50" cy="40" r="30" fill="none" stroke="${color}" stroke-width="3"/><path d="M35 35 L45 50 L65 30" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><rect x="20" y="70" width="60" height="8" rx="4" fill="${color}" opacity="0.3"/>`,
    'consulting': `<circle cx="50" cy="30" r="18" fill="none" stroke="${color}" stroke-width="3"/><path d="M30 80 Q30 55 50 50 Q70 55 70 80" fill="none" stroke="${color}" stroke-width="3"/><circle cx="50" cy="30" r="8" fill="${color}" opacity="0.3"/>`,
    'seo': `<circle cx="42" cy="42" r="22" fill="none" stroke="${color}" stroke-width="3"/><line x1="58" y1="58" x2="78" y2="78" stroke="${color}" stroke-width="4" stroke-linecap="round"/><path d="M32 48 L42 38 L52 45 L62 32" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`
  };
  return makeSvg(100, 100, `<rect width="100" height="100" rx="16" fill="#1a1a2e"/>${icons[name]}`);
}

// --- Upload helper ---

async function uploadAsset(token, filename, svgContent, folder) {
  const boundary = '----FormBoundary' + crypto.randomBytes(16).toString('hex');
  const svgBuf = Buffer.from(svgContent, 'utf-8');

  let bodyParts = [];

  // File part
  bodyParts.push(Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: image/svg+xml\r\n\r\n`
  ));
  bodyParts.push(svgBuf);
  bodyParts.push(Buffer.from('\r\n'));

  // Folder tag (parentId would be for subfolder, but we use tags for organization)
  if (folder) {
    bodyParts.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="parentPath"\r\nContent-Type: text/plain\r\n\r\n${folder}\r\n`
    ));
  }

  bodyParts.push(Buffer.from(`--${boundary}--\r\n`));

  const fullBody = Buffer.concat(bodyParts);

  const res = await req({
    hostname: 'localhost', port: 8085,
    path: '/api/apps/website/assets',
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'multipart/form-data; boundary=' + boundary,
      'Content-Length': fullBody.length
    }
  }, fullBody);

  let data;
  try { data = JSON.parse(res.body); } catch { data = res.body; }
  return { status: res.status, data };
}

async function api(token, method, path, body) {
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const bs = body ? JSON.stringify(body) : null;
  if (bs) headers['Content-Length'] = Buffer.byteLength(bs);
  const r = await req({ hostname: 'localhost', port: 8085, path, method, headers }, bs);
  try { return { status: r.status, data: JSON.parse(r.body) }; } catch { return { status: r.status, data: r.body }; }
}

// --- Main ---

async function run() {
  console.log('Authenticating...');
  const token = await auth();
  console.log('Authenticated!\n');

  const assetIds = {};

  // 1. Logo & Favicon
  console.log('Uploading logo...');
  let r = await uploadAsset(token, 'logo.svg', logo(), 'branding');
  console.log(`  -> ${r.status} ${r.data?.id || ''}`);
  assetIds.logo = r.data?.id;

  console.log('Uploading favicon...');
  r = await uploadAsset(token, 'favicon.svg', favicon(), 'branding');
  console.log(`  -> ${r.status} ${r.data?.id || ''}`);
  assetIds.favicon = r.data?.id;

  // 2. Page hero images
  const pageHeroes = [
    { name: 'hero-home.svg', title: 'Creative Digital Studio', bg: '#1a1a2e', accent: '#e94560' },
    { name: 'hero-about.svg', title: 'Our Story', bg: '#16213e', accent: '#533483' },
    { name: 'hero-services.svg', title: 'What We Do', bg: '#0f3460', accent: '#e94560' },
    { name: 'hero-contact.svg', title: 'Get in Touch', bg: '#1a1a2e', accent: '#0f3460' },
  ];

  console.log('\nUploading page hero images...');
  for (const hero of pageHeroes) {
    r = await uploadAsset(token, hero.name, heroImage(hero.title, hero.bg, hero.accent), 'heroes');
    console.log(`  ${hero.name} -> ${r.status} ${r.data?.id || ''}`);
    assetIds[hero.name] = r.data?.id;
  }

  // 3. Blog post cover images
  const blogCovers = [
    { name: 'cover-headless-cms.svg', title: 'Why We Switched to a Headless CMS', bg: '#2d3436', accent: '#00b894' },
    { name: 'cover-web-vitals.svg', title: 'Core Web Vitals', bg: '#2d3436', accent: '#fdcb6e' },
    { name: 'cover-accessibility.svg', title: 'Designing for Accessibility', bg: '#2d3436', accent: '#a29bfe' },
    { name: 'cover-docker.svg', title: 'Getting Started with Docker', bg: '#2d3436', accent: '#74b9ff' },
    { name: 'cover-boring-tech.svg', title: 'The Case for Boring Technology', bg: '#2d3436', accent: '#ff7675' },
  ];

  console.log('\nUploading blog cover images...');
  for (const cover of blogCovers) {
    r = await uploadAsset(token, cover.name, heroImage(cover.title, cover.bg, cover.accent), 'blog');
    console.log(`  ${cover.name} -> ${r.status} ${r.data?.id || ''}`);
    assetIds[cover.name] = r.data?.id;
  }

  // 4. Team & office photos
  console.log('\nUploading team and office illustrations...');
  r = await uploadAsset(token, 'team.svg', teamPhoto(), 'photos');
  console.log(`  team.svg -> ${r.status} ${r.data?.id || ''}`);
  assetIds.team = r.data?.id;

  r = await uploadAsset(token, 'office.svg', officePhoto(), 'photos');
  console.log(`  office.svg -> ${r.status} ${r.data?.id || ''}`);
  assetIds.office = r.data?.id;

  // 5. Service icons
  const services = [
    { name: 'icon-web-design.svg', key: 'web-design', color: '#e94560' },
    { name: 'icon-ecommerce.svg', key: 'ecommerce', color: '#533483' },
    { name: 'icon-consulting.svg', key: 'consulting', color: '#0f3460' },
    { name: 'icon-seo.svg', key: 'seo', color: '#16a085' },
  ];

  console.log('\nUploading service icons...');
  for (const svc of services) {
    r = await uploadAsset(token, svc.name, serviceIcon(svc.key, svc.color), 'icons');
    console.log(`  ${svc.name} -> ${r.status} ${r.data?.id || ''}`);
    assetIds[svc.name] = r.data?.id;
  }

  // 6. Link assets to content

  // Update site-settings with logo and favicon
  console.log('\nLinking logo & favicon to site settings...');
  r = await api(token, 'GET', '/api/content/website/site-settings');
  if (r.data?.items?.[0]?.id) {
    const id = r.data.items[0].id;
    const patch = {};
    if (assetIds.logo) patch.logo = { iv: [assetIds.logo] };
    if (assetIds.favicon) patch.favicon = { iv: [assetIds.favicon] };
    r = await api(token, 'PATCH', `/api/content/website/site-settings/${id}`, patch);
    console.log(`  -> ${r.status}`);
  }

  // Update blog posts with cover images
  console.log('Linking cover images to blog posts...');
  r = await api(token, 'GET', '/api/content/website/blog-post?$orderby=created asc');
  if (r.data?.items) {
    const slugToCover = {
      'why-we-switched-to-headless-cms': assetIds['cover-headless-cms.svg'],
      'practical-guide-core-web-vitals': assetIds['cover-web-vitals.svg'],
      'designing-for-accessibility': assetIds['cover-accessibility.svg'],
      'getting-started-with-docker': assetIds['cover-docker.svg'],
      'the-case-for-boring-technology': assetIds['cover-boring-tech.svg'],
    };
    for (const item of r.data.items) {
      const slug = item.data?.slug?.iv;
      const coverId = slugToCover[slug];
      if (coverId) {
        const pr = await api(token, 'PATCH', `/api/content/website/blog-post/${item.id}`, {
          coverImage: { iv: [coverId] }
        });
        console.log(`  ${slug} -> ${pr.status}`);
      }
    }
  }

  console.log('\n=== All assets uploaded and linked! ===');
  console.log(`Total assets: ${Object.keys(assetIds).length}`);
  console.log('Visit http://localhost:8085 to view them.');
}

run().catch(console.error);
