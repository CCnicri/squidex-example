const http = require('http');
const crypto = require('crypto');
const urlMod = require('url');
const querystring = require('querystring');

// --- HTTP helpers (reused from setup.js) ---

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

function mergeCookies(headers) {
  (headers['set-cookie'] || []).forEach((c) => {
    const kv = c.split(';')[0];
    const eq = kv.indexOf('=');
    cookies[kv.substring(0, eq).trim()] = kv.substring(eq + 1);
  });
}

function cookieHeader() {
  return Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
}

// --- Auth (PKCE flow) ---

async function authenticate() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');
  const nonce = crypto.randomBytes(16).toString('hex');

  const authQ = querystring.stringify({
    client_id: 'squidex-frontend',
    redirect_uri: 'http://localhost:8085/client-callback-popup.html',
    response_type: 'code',
    response_mode: 'query',
    scope: 'openid profile email permissions squidex-api',
    state, nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256'
  });

  let res = await req({ hostname: 'localhost', port: 8085, path: '/identity-server/connect/authorize?' + authQ, method: 'GET' });
  mergeCookies(res.headers);

  if (res.status === 302) {
    res = await req({ hostname: 'localhost', port: 8085, path: res.headers.location, method: 'GET', headers: { Cookie: cookieHeader() } });
    mergeCookies(res.headers);
  }

  const csrf = res.body.match(/name="__RequestVerificationToken"[^>]*value="([^"]*)"/)?.[1];
  const action = res.body.match(/action="([^"]*)"/)?.[1]?.replace(/&amp;/g, '&') || '/identity-server/account/login';
  if (!csrf) throw new Error('No CSRF token');

  const loginBody = querystring.stringify({ Email: 'admin@example.com', Password: 'Admin123!', __RequestVerificationToken: csrf });
  res = await req({
    hostname: 'localhost', port: 8085, path: action, method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(loginBody), Cookie: cookieHeader() }
  }, loginBody);
  mergeCookies(res.headers);

  let maxRedir = 10;
  while ((res.status === 302 || res.status === 301) && maxRedir-- > 0) {
    let loc = res.headers.location || '';
    const parsed = urlMod.parse(loc, true);
    if (parsed.query?.code) {
      const tokenBody = querystring.stringify({
        grant_type: 'authorization_code', code: parsed.query.code,
        redirect_uri: 'http://localhost:8085/client-callback-popup.html',
        client_id: 'squidex-frontend', code_verifier: verifier
      });
      res = await req({
        hostname: 'localhost', port: 8085, path: '/identity-server/connect/token', method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(tokenBody) }
      }, tokenBody);
      const data = JSON.parse(res.body);
      if (data.access_token) return data.access_token;
      throw new Error('Token exchange failed: ' + res.body);
    }
    if (loc.startsWith('http://')) loc = urlMod.parse(loc).path;
    res = await req({ hostname: 'localhost', port: 8085, path: loc, method: 'GET', headers: { Cookie: cookieHeader() } });
    mergeCookies(res.headers);
  }
  throw new Error('Auth flow failed');
}

// --- API helper ---

async function api(token, method, path, body) {
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const bodyStr = body ? JSON.stringify(body) : null;
  if (bodyStr) headers['Content-Length'] = Buffer.byteLength(bodyStr);
  const res = await req({ hostname: 'localhost', port: 8085, path, method, headers }, bodyStr);
  let data;
  try { data = JSON.parse(res.body); } catch { data = res.body; }
  return { status: res.status, data };
}

// Squidex content uses "iv" (invariant) for non-localized fields
function iv(val) { return { iv: val }; }

// --- Content data ---

const pages = [
  {
    title: 'Home',
    slug: 'home',
    body: `<h2>Welcome to Our Website</h2>
<p>We are a small creative studio based in Oslo, building modern digital experiences for businesses of all sizes.</p>
<p>Our team combines design thinking with technical expertise to deliver websites, apps, and digital strategies that truly make an impact.</p>
<h3>What We Do</h3>
<ul>
<li><strong>Web Design</strong> — Beautiful, responsive websites tailored to your brand</li>
<li><strong>Development</strong> — Robust applications built with modern technologies</li>
<li><strong>Consulting</strong> — Strategic advice to grow your digital presence</li>
</ul>
<p>Ready to start your next project? <a href="/contact">Get in touch</a> today.</p>`,
    metaTitle: 'Home — Creative Digital Studio',
    metaDescription: 'We are a small creative studio building modern digital experiences. Web design, development, and consulting.'
  },
  {
    title: 'About Us',
    slug: 'about',
    body: `<h2>Our Story</h2>
<p>Founded in 2020, we started as a two-person team with a shared passion for clean design and solid engineering. Today we are a tight-knit group of five, working with clients across Scandinavia and beyond.</p>
<h3>Our Values</h3>
<p><strong>Simplicity</strong> — We believe the best solutions are the simplest ones. Every feature we build serves a clear purpose.</p>
<p><strong>Quality</strong> — We take pride in our craft. From pixel-perfect designs to well-tested code, we sweat the details.</p>
<p><strong>Transparency</strong> — No jargon, no hidden fees. We keep our clients in the loop at every stage.</p>
<h3>The Team</h3>
<p>Our team brings together expertise in UX design, frontend and backend development, DevOps, and project management. We work in short cycles, ship often, and iterate based on real feedback.</p>`,
    metaTitle: 'About Us — Our Story and Values',
    metaDescription: 'Learn about our team, our story, and the values that drive us. Founded in 2020, we build digital experiences with simplicity and quality.'
  },
  {
    title: 'Contact',
    slug: 'contact',
    body: `<h2>Get in Touch</h2>
<p>We would love to hear from you. Whether you have a project in mind, a question about our services, or just want to say hello — drop us a line.</p>
<h3>Email</h3>
<p><a href="mailto:hello@example.com">hello@example.com</a></p>
<h3>Office</h3>
<p>Storgata 1<br>0155 Oslo<br>Norway</p>
<h3>Hours</h3>
<p>Monday – Friday: 09:00 – 17:00<br>Saturday – Sunday: Closed</p>
<p>We typically respond within one business day.</p>`,
    metaTitle: 'Contact Us — Get in Touch',
    metaDescription: 'Reach out to us via email or visit our office in Oslo. We respond within one business day.'
  },
  {
    title: 'Services',
    slug: 'services',
    body: `<h2>Our Services</h2>
<h3>Web Design & Development</h3>
<p>From single-page marketing sites to complex web applications, we design and build digital products that look great and perform even better. We work with modern frameworks like Next.js, React, and Svelte.</p>
<h3>E-Commerce</h3>
<p>Launch your online store with a platform that scales. We integrate with Shopify, WooCommerce, and custom headless commerce solutions to match your business needs.</p>
<h3>Content Management</h3>
<p>We set up headless CMS solutions that give your team full control over content without touching code. Easy to use, easy to maintain.</p>
<h3>SEO & Performance</h3>
<p>Speed matters. We optimize every site for fast load times, strong Core Web Vitals, and search engine visibility from day one.</p>`,
    metaTitle: 'Services — Web Design, Development & More',
    metaDescription: 'Web design, e-commerce, content management, and SEO. Modern digital services tailored to your business.'
  }
];

const blogPosts = [
  {
    title: 'Why We Switched to a Headless CMS',
    slug: 'why-we-switched-to-headless-cms',
    excerpt: 'After years of using traditional CMS platforms, we made the leap to headless. Here is what we learned and why we are not looking back.',
    body: `<p>For the longest time, our go-to stack included a monolithic CMS tightly coupled to the frontend. It worked, but it came with trade-offs: slow builds, limited flexibility, and a frustrating editing experience.</p>
<h3>The Breaking Point</h3>
<p>The trigger was a client project that needed to publish content to both a website and a mobile app. Maintaining two separate content pipelines was a nightmare. We needed a single source of truth.</p>
<h3>What Changed</h3>
<p>With a headless CMS, content lives behind an API. The frontend — whether it is a Next.js site, a React Native app, or a digital signage display — fetches exactly what it needs. No duplication, no sync issues.</p>
<h3>The Results</h3>
<ul>
<li>Build times dropped from 4 minutes to under 30 seconds</li>
<li>Content editors could preview changes instantly</li>
<li>Adding new channels became trivial</li>
</ul>
<p>If you are still on a traditional CMS and feeling the friction, a headless approach might be worth exploring.</p>`,
    author: 'Emma Larsen',
    tags: ['CMS', 'Architecture', 'Developer Experience'],
    metaTitle: 'Why We Switched to a Headless CMS',
    metaDescription: 'Our journey from monolithic CMS to headless architecture. Faster builds, better editing, and multi-channel publishing.'
  },
  {
    title: 'A Practical Guide to Core Web Vitals',
    slug: 'practical-guide-core-web-vitals',
    excerpt: 'Core Web Vitals are now a Google ranking factor. Here is a no-nonsense guide to understanding and improving your scores.',
    body: `<p>Google's Core Web Vitals measure three aspects of user experience: loading performance, interactivity, and visual stability. Let us break each one down.</p>
<h3>LCP — Largest Contentful Paint</h3>
<p>This measures how quickly the main content of a page loads. Aim for under 2.5 seconds. Common fixes include optimizing images, using a CDN, and preloading critical resources.</p>
<h3>INP — Interaction to Next Paint</h3>
<p>INP replaced FID in 2024 and measures responsiveness across the entire page lifecycle. Keep event handlers lean, break up long tasks, and avoid blocking the main thread.</p>
<h3>CLS — Cumulative Layout Shift</h3>
<p>Nobody likes content jumping around. Set explicit dimensions on images and embeds, avoid injecting content above the fold, and use CSS containment where possible.</p>
<h3>Measuring</h3>
<p>Use Chrome DevTools, Lighthouse, and the CrUX dashboard to monitor your scores. Fix the biggest offenders first — small wins compound quickly.</p>`,
    author: 'Jonas Berg',
    tags: ['Performance', 'SEO', 'Web Development'],
    metaTitle: 'A Practical Guide to Core Web Vitals',
    metaDescription: 'Understand LCP, INP, and CLS. Actionable tips to improve your Core Web Vitals scores and boost search rankings.'
  },
  {
    title: 'Designing for Accessibility: Beyond Compliance',
    slug: 'designing-for-accessibility',
    excerpt: 'Accessibility is not just a checklist. It is a design philosophy that makes your product better for everyone.',
    body: `<p>When most teams think about accessibility, they think about compliance — WCAG checklists, audit scores, legal requirements. That is a fine starting point, but it misses the bigger picture.</p>
<h3>Accessibility Is Usability</h3>
<p>Captions help people in noisy environments. High contrast benefits users in bright sunlight. Keyboard navigation speeds up power users. Designing for accessibility improves the experience for all users, not just those with disabilities.</p>
<h3>Practical Steps</h3>
<ul>
<li><strong>Semantic HTML first</strong> — Use the right elements (button, nav, main) before reaching for ARIA</li>
<li><strong>Color is not enough</strong> — Never convey meaning through color alone. Add icons, patterns, or text labels</li>
<li><strong>Test with real tools</strong> — Navigate your site using only a keyboard. Try a screen reader. You will find issues immediately</li>
<li><strong>Write good alt text</strong> — Describe the purpose of the image, not just what it looks like</li>
</ul>
<h3>Building a Culture</h3>
<p>The most impactful change is making accessibility part of your design and development process from day one, not an afterthought bolted on before launch.</p>`,
    author: 'Sofia Hansen',
    tags: ['Accessibility', 'Design', 'UX'],
    metaTitle: 'Designing for Accessibility: Beyond Compliance',
    metaDescription: 'Why accessibility matters beyond checklists. Practical tips for building inclusive digital products.'
  },
  {
    title: 'Getting Started with Docker for Web Developers',
    slug: 'getting-started-with-docker',
    excerpt: 'Docker can feel intimidating at first, but it solves real problems. Here is a gentle introduction for web developers.',
    body: `<p>If you have ever heard "it works on my machine," Docker is the answer. It packages your application and its dependencies into a container that runs the same way everywhere.</p>
<h3>Why Bother?</h3>
<p>As a web developer, you might wonder why you need containers. Here are three compelling reasons:</p>
<ul>
<li><strong>Consistent environments</strong> — No more debugging Node version mismatches or missing system libraries</li>
<li><strong>Easy onboarding</strong> — New team members run one command and have the full stack running</li>
<li><strong>Production parity</strong> — Your local setup mirrors production, reducing deployment surprises</li>
</ul>
<h3>Your First docker-compose.yml</h3>
<p>Start with a simple setup: your app plus a database. Docker Compose lets you define both services in a single YAML file. Run <code>docker compose up</code> and everything spins up together.</p>
<h3>Tips for Beginners</h3>
<p>Use official images when possible. Mount your source code as a volume for live reloading. Keep your Dockerfiles simple — you can optimize later. And do not forget to add a <code>.dockerignore</code> file to keep your images lean.</p>`,
    author: 'Emma Larsen',
    tags: ['Docker', 'DevOps', 'Tutorial'],
    metaTitle: 'Getting Started with Docker for Web Developers',
    metaDescription: 'A beginner-friendly introduction to Docker. Learn why containers matter and how to set up your first project.'
  },
  {
    title: 'The Case for Boring Technology',
    slug: 'the-case-for-boring-technology',
    excerpt: 'Shiny new frameworks are tempting, but there is real value in choosing proven, well-understood tools.',
    body: `<p>Every few months a new JavaScript framework tops Hacker News. The demos look amazing, the benchmarks are impressive, and the developer experience feels magical. So why do we keep reaching for "boring" tools?</p>
<h3>Innovation Tokens</h3>
<p>Dan McKinley coined the idea of "innovation tokens" — every team has a limited number of new, unproven technologies they can adopt before complexity spirals out of control. Spend them wisely.</p>
<h3>What Makes Technology Boring?</h3>
<p>Boring technology is not bad technology. It is technology that has been around long enough to have well-known failure modes, solid documentation, and a large community. PostgreSQL is boring. React is boring. Nginx is boring. They are also excellent.</p>
<h3>When to Be Exciting</h3>
<p>There are legitimate reasons to adopt new technology: when it solves a problem that existing tools genuinely cannot, when the team has capacity to absorb the risk, or when the cost of not adopting is higher than the cost of learning.</p>
<p>The key is making that choice deliberately, not because something looked cool in a conference talk.</p>`,
    author: 'Jonas Berg',
    tags: ['Opinion', 'Architecture', 'Strategy'],
    metaTitle: 'The Case for Boring Technology',
    metaDescription: 'Why proven, well-understood tools often beat the latest frameworks. A pragmatic take on technology choices.'
  }
];

const navigation = {
  items: [
    { label: 'Home', url: '/' },
    { label: 'About', url: '/about' },
    { label: 'Services', url: '/services' },
    { label: 'Blog', url: '/blog' },
    { label: 'Contact', url: '/contact' }
  ]
};

const siteSettings = {
  siteName: 'Studio Digital',
  siteDescription: 'A small creative studio building modern digital experiences. Web design, development, and consulting based in Oslo.',
  footerText: '© 2026 Studio Digital. All rights reserved.'
};

// --- Main ---

async function run() {
  console.log('Authenticating...');
  const token = await authenticate();
  console.log('Authenticated!\n');

  // Create pages
  for (const page of pages) {
    console.log(`Creating page: ${page.title}`);
    const r = await api(token, 'POST', '/api/content/website/page?publish=true', {
      title: iv(page.title),
      slug: iv(page.slug),
      body: iv(page.body),
      metaTitle: iv(page.metaTitle),
      metaDescription: iv(page.metaDescription)
    });
    console.log(`  -> ${r.status}${r.status >= 400 ? ' ' + JSON.stringify(r.data).substring(0, 150) : ''}`);
  }

  // Create blog posts
  console.log('');
  for (const post of blogPosts) {
    console.log(`Creating blog post: ${post.title}`);
    const r = await api(token, 'POST', '/api/content/website/blog-post?publish=true', {
      title: iv(post.title),
      slug: iv(post.slug),
      excerpt: iv(post.excerpt),
      body: iv(post.body),
      author: iv(post.author),
      tags: iv(post.tags),
      metaTitle: iv(post.metaTitle),
      metaDescription: iv(post.metaDescription)
    });
    console.log(`  -> ${r.status}${r.status >= 400 ? ' ' + JSON.stringify(r.data).substring(0, 150) : ''}`);
  }

  // Create navigation (singleton — need to get the content ID first, then PATCH)
  console.log('\nCreating navigation...');
  // For singletons, first GET to see if content exists, then POST or PATCH
  let r = await api(token, 'GET', '/api/content/website/navigation');
  if (r.status === 200 && r.data.items && r.data.items.length > 0) {
    // Update existing singleton
    const id = r.data.items[0].id;
    r = await api(token, 'PATCH', `/api/content/website/navigation/${id}`, {
      items: iv(navigation.items.map(item => ({ label: iv(item.label), url: iv(item.url) })))
    });
    console.log(`  -> Updated ${r.status}`);
  } else {
    // Create new
    r = await api(token, 'POST', '/api/content/website/navigation?publish=true', {
      items: iv(navigation.items.map(item => ({ label: iv(item.label), url: iv(item.url) })))
    });
    console.log(`  -> ${r.status}${r.status >= 400 ? ' ' + JSON.stringify(r.data).substring(0, 200) : ''}`);
  }

  // Create site settings (singleton)
  console.log('Creating site settings...');
  r = await api(token, 'GET', '/api/content/website/site-settings');
  if (r.status === 200 && r.data.items && r.data.items.length > 0) {
    const id = r.data.items[0].id;
    r = await api(token, 'PATCH', `/api/content/website/site-settings/${id}`, {
      siteName: iv(siteSettings.siteName),
      siteDescription: iv(siteSettings.siteDescription),
      footerText: iv(siteSettings.footerText)
    });
    console.log(`  -> Updated ${r.status}`);
  } else {
    r = await api(token, 'POST', '/api/content/website/site-settings?publish=true', {
      siteName: iv(siteSettings.siteName),
      siteDescription: iv(siteSettings.siteDescription),
      footerText: iv(siteSettings.footerText)
    });
    console.log(`  -> ${r.status}${r.status >= 400 ? ' ' + JSON.stringify(r.data).substring(0, 200) : ''}`);
  }

  console.log('\n=== All demo content created! ===');
  console.log('Visit http://localhost:8085 to view and manage your content.');
}

run().catch(console.error);
