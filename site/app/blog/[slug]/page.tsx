import { Metadata } from "next";
import Link from "next/link";
import { fetchContent, BlogPost, getAssetUrl } from "@/lib/squidex";

export async function generateStaticParams() {
  const posts = await fetchContent<BlogPost>("blog-post");
  return posts.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const posts = await fetchContent<BlogPost>("blog-post", {
    "$filter": `data/slug/iv eq '${slug}'`,
  });
  const post = posts[0];
  return {
    title: post?.metaTitle || post?.title,
    description: post?.metaDescription || post?.excerpt,
  };
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const posts = await fetchContent<BlogPost>("blog-post", {
    "$filter": `data/slug/iv eq '${slug}'`,
  });
  const post = posts[0];

  if (!post) return <div className="p-10 text-center">Post not found</div>;

  const coverUrl = post.coverImage?.[0]
    ? getAssetUrl(post.coverImage[0])
    : null;

  return (
    <article className="mx-auto max-w-3xl px-6 py-16">
      <Link
        href="/blog"
        className="mb-6 inline-block text-sm text-accent hover:underline"
      >
        &larr; Back to Blog
      </Link>

      {coverUrl && (
        <img
          src={coverUrl}
          alt={post.title}
          className="mb-8 w-full rounded-lg"
        />
      )}

      <h1 className="mb-4 text-4xl font-bold text-text-primary">
        {post.title}
      </h1>

      <div className="mb-8 flex items-center gap-4 text-sm text-text-muted">
        <span>By {post.author}</span>
        {post.tags?.length > 0 && (
          <div className="flex gap-2">
            {post.tags.map((tag) => (
              <span
                key={tag}
                className="rounded bg-secondary/30 px-2 py-0.5"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div
        className="prose prose-invert max-w-none text-text-secondary [&_h2]:text-text-primary [&_h3]:text-text-primary [&_a]:text-accent [&_strong]:text-text-primary [&_li]:marker:text-accent [&_code]:rounded [&_code]:bg-bg-secondary [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-accent"
        dangerouslySetInnerHTML={{ __html: post.body }}
      />
    </article>
  );
}
