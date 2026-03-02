import Link from "next/link";
import { NavItem, getAssetUrl } from "@/lib/squidex";

export default function Header({
  navItems,
  siteName,
  logoId,
}: {
  navItems: NavItem[];
  siteName: string;
  logoId?: string;
}) {
  return (
    <header className="border-b border-border bg-bg-secondary">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
        <Link href="/" className="flex items-center gap-3">
          {logoId && (
            <img
              src={getAssetUrl(logoId)}
              alt={siteName}
              className="h-10"
            />
          )}
          {!logoId && (
            <span className="text-xl font-bold text-accent">{siteName}</span>
          )}
        </Link>
        <nav className="flex gap-6">
          {navItems.map((item) => (
            <Link
              key={item.url}
              href={item.url}
              className="text-sm font-medium text-text-secondary transition-colors hover:text-accent"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
