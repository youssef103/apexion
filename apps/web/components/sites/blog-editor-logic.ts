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

/** A slug based on `value` that no other post uses. `ignoreId` is the post being edited. */
export function uniquePostSlug(
  value: string,
  posts: readonly BlogPost[],
  ignoreId?: string,
): string {
  const base = slugify(value) || "post";
  const taken = new Set(
    posts.filter((post) => post.id !== ignoreId).map((post) => post.slug),
  );
  let slug = base;
  let suffix = 2;
  while (taken.has(slug)) {
    const tail = `-${suffix}`;
    slug = `${base.slice(0, 120 - tail.length)}${tail}`;
    suffix += 1;
  }
  return slug;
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

/**
 * While a post is still a draft and its slug is just the slug of its previous
 * title, editing the title keeps the slug in step. Once the author edits the
 * slug by hand, or the post is live, the slug is left alone so URLs stay stable.
 */
export function followsTitleSlug(
  post: BlogPost,
  posts: readonly BlogPost[],
): boolean {
  return (
    post.status === "draft" &&
    post.slug === uniquePostSlug(post.title, posts, post.id)
  );
}

export function retitlePost(
  post: BlogPost,
  title: string,
  posts: readonly BlogPost[],
): BlogPost {
  return updateBlogPost(post, {
    title,
    ...(followsTitleSlug(post, posts)
      ? { slug: uniquePostSlug(title, posts, post.id) }
      : {}),
  });
}

export function duplicateBlogPost(
  post: BlogPost,
  copyLabel: string,
  posts: readonly BlogPost[],
): BlogPost {
  const title = `${post.title} ${copyLabel}`.slice(0, 200);
  return {
    ...post,
    id: crypto.randomUUID(),
    title,
    slug: uniquePostSlug(title, posts),
    status: "draft",
    scheduledAt: null,
    keywords: [...post.keywords],
    seo: { ...post.seo },
    updatedAt: new Date().toISOString(),
  };
}

const ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

/** Plain text of stored blog HTML: block ends become spaces, tags and entities are dropped. */
export function htmlToText(html: string): string {
  return html
    .replace(/<\/(p|div|h[1-6]|li|blockquote|pre|tr)>|<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, " ")
    .trim();
}

const WORD = /[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*/gu;

export function countWords(text: string): number {
  return text.match(WORD)?.length ?? 0;
}

export const READING_WORDS_PER_MINUTE = 200;

/** Whole minutes, never zero for a non-empty post. */
export function readingMinutes(words: number): number {
  return words <= 0 ? 0 : Math.max(1, Math.ceil(words / READING_WORDS_PER_MINUTE));
}

export function postStats(post: Pick<BlogPost, "content">): {
  words: number;
  minutes: number;
} {
  const words = countWords(htmlToText(post.content));
  return { words, minutes: readingMinutes(words) };
}

/** Case-insensitive match over title, category and keywords. */
export function matchesPostQuery(post: BlogPost, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [post.title, post.category, post.author, ...post.keywords].some((value) =>
    value.toLowerCase().includes(needle),
  );
}
