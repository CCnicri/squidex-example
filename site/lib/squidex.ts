// --- Types ---

export interface Page {
  id: string;
  title: string;
  slug: string;
  body: string;
  metaTitle: string;
  metaDescription: string;
}

export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  coverImage: string[];
  author: string;
  tags: string[];
  metaTitle: string;
  metaDescription: string;
}

export interface NavItem {
  label: string;
  url: string;
}

export interface Navigation {
  items: NavItem[];
}

export interface SiteSettings {
  siteName: string;
  siteDescription: string;
  logo: string[];
  favicon: string[];
  footerText: string;
}

// --- Config ---

const SQUIDEX_URL = process.env.SQUIDEX_URL!;
const SQUIDEX_APP = process.env.SQUIDEX_APP!;
const SQUIDEX_CLIENT_ID = process.env.SQUIDEX_CLIENT_ID!;
const SQUIDEX_CLIENT_SECRET = process.env.SQUIDEX_CLIENT_SECRET!;

// --- Token cache ---

let cachedToken: string | null = null;
let tokenExpiry = 0;

export async function getToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken;

  const res = await fetch(`${SQUIDEX_URL}/identity-server/connect/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: SQUIDEX_CLIENT_ID,
      client_secret: SQUIDEX_CLIENT_SECRET,
      scope: "squidex-api",
    }),
  });

  if (!res.ok) {
    throw new Error(`Token request failed: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();
  cachedToken = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
  return cachedToken!;
}

// --- Unwrap Squidex "iv" (invariant) fields ---

function unwrapIv(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value && typeof value === "object" && "iv" in (value as Record<string, unknown>)) {
      result[key] = (value as Record<string, unknown>).iv;
    } else {
      result[key] = value;
    }
  }
  return result;
}

// --- API functions ---

export async function fetchContent<T>(
  schema: string,
  params?: Record<string, string>
): Promise<T[]> {
  const token = await getToken();
  const qs = params ? "?" + new URLSearchParams(params).toString() : "";
  const res = await fetch(
    `${SQUIDEX_URL}/api/content/${SQUIDEX_APP}/${schema}${qs}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "force-cache" }
  );

  if (!res.ok) {
    throw new Error(`Fetch ${schema} failed: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();
  return (data.items || []).map((item: { id: string; data: Record<string, unknown> }) => ({
    id: item.id,
    ...unwrapIv(item.data),
  })) as T[];
}

export async function fetchSingleton<T>(schema: string): Promise<T> {
  const items = await fetchContent<T>(schema);
  return items[0];
}

export function getAssetUrl(id: string): string {
  return `${SQUIDEX_URL}/api/assets/${id}`;
}
