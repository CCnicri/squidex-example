import Link from "next/link";
import { BlogPost, getAssetUrl } from "@/lib/squidex";

export default function BlogCard({ post }: { post: BlogPost }) {
  const coverUrl = post.coverImage?.[0]
    ? getAssetUrl(post.coverImage[0])
    : null;

  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group block overflow-hidden rounded-lg border border-border bg-bg-secondary transition-colors hover:border-accent/50"
    >
      {coverUrl && (
        <img
          src={coverUrl}
          alt={post.title}
          className="aspect-video w-full object-cover"
        />
      )}
      <div className="p-5">
        <h2 className="mb-2 text-lg font-semibold text-text-primary group-hover:text-accent transition-colors">
          {post.title}
        </h2>
        <p className="mb-3 text-sm leading-relaxed text-text-secondary">
          {post.excerpt}
        </p>
        <div className="flex items-center justify-between text-xs text-text-muted">
          <span>{post.author}</span>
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
      </div>
    </Link>
  );
}
