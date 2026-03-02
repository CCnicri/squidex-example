export default function Footer({ footerText }: { footerText: string }) {
  return (
    <footer className="border-t border-border bg-bg-secondary">
      <div className="mx-auto max-w-5xl px-6 py-6 text-center text-sm text-text-muted">
        {footerText}
      </div>
    </footer>
  );
}
