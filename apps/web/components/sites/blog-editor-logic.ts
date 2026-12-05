import type { BlogPost } from "@systemcraft/shared";

export const BLOG_PUBLISH_STATUSES = ["draft", "published"] as const;
export type EditableBlogStatus = (typeof BLOG_PUBLISH_STATUSES)[number];

export function isLegacyScheduled(post: BlogPost): boolean {
  return post.status === "scheduled";
}

export function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

export function isValidSlug(value: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.trim()) && value.length <= 120;
}

export function parseKeywords(value: string): string[] {
  const keywords: string[] = [];
  for (const entry of value.split(",")) {
    const keyword = entry.trim().slice(0, 60);
    if (keyword && !keywords.includes(keyword)) keywords.push(keyword);
    if (keywords.length === 30) break;
  }
  return keywords;
}

export function createBlogPost(
  title: string,
  category: string,
  existingSlugs: string[],
): BlogPost {
  const base = slugify(title) || "post";
  let slug = base;
  let suffix = 2;
  while (existingSlugs.includes(slug)) {
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
  return {
    id: crypto.randomUUID(),
    title,
    slug,
    content: "",
    description: "",
    status: "draft",
    category,
    author: "",
    keywords: [],
    coverImageKey: null,
    scheduledAt: null,
    seo: { title: "", description: "" },
    updatedAt: new Date().toISOString(),
  };
}

export function updateBlogPost(
  post: BlogPost,
  patch: Partial<Omit<BlogPost, "id">>,
): BlogPost {
  return { ...post, ...patch, id: post.id, updatedAt: new Date().toISOString() };
}

export function setBlogStatus(
  post: BlogPost,
  status: EditableBlogStatus,
): BlogPost {
  // scheduledAt is left untouched: legacy scheduled rows keep their data.
  return updateBlogPost(post, { status });
}
