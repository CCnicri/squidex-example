import { Metadata } from "next";
import { fetchContent, Page } from "@/lib/squidex";

export async function generateMetadata(): Promise<Metadata> {
  const pages = await fetchContent<Page>("page", {
    "$filter": "data/slug/iv eq 'services'",
  });
  const page = pages[0];
  return {
    title: page?.metaTitle || "Services",
    description: page?.metaDescription,
  };
}

export default async function ServicesPage() {
  const pages = await fetchContent<Page>("page", {
    "$filter": "data/slug/iv eq 'services'",
  });
  const page = pages[0];

  if (!page) return <div className="p-10 text-center">Page not found</div>;

  return (
    <article className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="mb-8 text-4xl font-bold text-accent">{page.title}</h1>
      <div
        className="prose prose-invert max-w-none text-text-secondary [&_h2]:text-text-primary [&_h3]:text-text-primary [&_a]:text-accent [&_strong]:text-text-primary [&_li]:marker:text-accent"
        dangerouslySetInnerHTML={{ __html: page.body }}
      />
    </article>
  );
}
