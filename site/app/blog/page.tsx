import { Metadata } from "next";
import { fetchContent, BlogPost } from "@/lib/squidex";
import BlogCard from "@/components/BlogCard";

export const metadata: Metadata = {
  title: "Blog",
  description: "Articles about web development, design, and technology.",
};

export default async function BlogPage() {
  const posts = await fetchContent<BlogPost>("blog-post", {
    "$orderby": "created desc",
  });

  return (
    <div className="mx-auto max-w-5xl px-6 py-16">
      <h1 className="mb-10 text-4xl font-bold text-accent">Blog</h1>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {posts.map((post) => (
          <BlogCard key={post.id} post={post} />
        ))}
      </div>
    </div>
  );
}
