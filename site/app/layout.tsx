import type { Metadata } from "next";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { fetchSingleton, Navigation, SiteSettings } from "@/lib/squidex";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await fetchSingleton<SiteSettings>("site-settings");
  return {
    title: { default: settings.siteName, template: `%s — ${settings.siteName}` },
    description: settings.siteDescription,
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [nav, settings] = await Promise.all([
    fetchSingleton<Navigation>("navigation"),
    fetchSingleton<SiteSettings>("site-settings"),
  ]);

  // Navigation array items have nested iv wrapping: { label: { iv: "Home" }, url: { iv: "/" } }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navItems = (nav.items || []).map((item: any) => ({
    label: typeof item.label === "object" && item.label?.iv ? item.label.iv : item.label,
    url: typeof item.url === "object" && item.url?.iv ? item.url.iv : item.url,
  }));

  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col antialiased">
        <Header
          navItems={navItems}
          siteName={settings.siteName}
          logoId={settings.logo?.[0]}
        />
        <main className="flex-1">{children}</main>
        <Footer footerText={settings.footerText} />
      </body>
    </html>
  );
}
