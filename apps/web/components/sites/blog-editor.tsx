"use client";

import {
  Badge,
  Button,
  Card,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Field,
  FieldDescription,
  FieldLabel,
  IconButton,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import { CopyIcon, FileTextIcon, PlusIcon, SearchIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import type { BlogPost, SiteDocument } from "@systemcraft/shared";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { cn } from "@/lib/utils";
import {
  createBlogPost,
  duplicateBlogPost,
  matchesPostQuery,
  postStats,
} from "./blog-editor-logic";
import { BlogPostEditor } from "./object/blog-post-editor";
import { sitesPressClass } from "./sites-ui";

function PostWords({ content }: { content: string }) {
  const format = useFormatter();
  const words = useMemo(() => postStats({ content }).words, [content]);
  return <>{format.number(words)}</>;
}

type BlogDocument = Extract<SiteDocument, { kind: "blogs" }>;
type StatusFilter = "all" | BlogPost["status"];

const MAX_POSTS = 500;
const STATUS_FILTERS: StatusFilter[] = ["all", "draft", "published"];

/**
 * A request to open a post. `seq` changes on every request, so asking for the
 * same post again (after closing it) opens it again.
 */
export type BlogPostRequest = { id: string; seq: number };

export function BlogPanel({
  document,
  onChange,
  blogPath,
  objectId,
  onFlushForPreview,
  requestedPostId = null,
}: {
  document: BlogDocument;
  onChange: (next: SiteDocument) => void;
  /** Public base path of the blog, shown in URL previews. */
  blogPath: string;
  objectId: string;
  onFlushForPreview: () => Promise<boolean>;
  /** A post to open, for example from the publish checklist. */
  requestedPostId?: BlogPostRequest | null;
}) {
  const t = useTranslations("sites");
  const format = useFormatter();
  const cols = useTableColumns("site-blog-posts", [
    { id: "post", label: t("blog.post"), locked: true },
    { id: "lastUpdated", label: t("common.lastUpdated") },
    { id: "category", label: t("blog.category") },
    { id: "words", label: t("blog.words") },
    { id: "status", label: t("common.status") },
    { id: "actions", label: t("list.rowActions"), locked: true },
  ]);
  const [view, setView] = useState("posts");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [handledSeq, setHandledSeq] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");

  // Adjust state while rendering when a new post is requested (no effect needed).
  if (requestedPostId && requestedPostId.seq !== handledSeq) {
    setHandledSeq(requestedPostId.seq);
    if (document.posts.some((post) => post.id === requestedPostId.id)) {
      setView("posts");
      setActiveId(requestedPostId.id);
    }
  }

  const active = document.posts.find((post) => post.id === activeId) ?? null;
  const visible = useMemo(
    () =>
      document.posts.filter(
        (post) =>
          (filter === "all" || post.status === filter) &&
          matchesPostQuery(post, query),
      ),
    [document.posts, filter, query],
  );
  const atLimit = document.posts.length >= MAX_POSTS;

  const replacePost = (post: BlogPost) =>
    onChange({
      ...document,
      posts: document.posts.map((item) => (item.id === post.id ? post : item)),
    });
  const addPost = () => {
    if (atLimit) return;
    const post = createBlogPost(
      t("blog.newPost"),
      t("blog.defaultCategory"),
      document.posts.map((item) => item.slug),
    );
    onChange({ ...document, posts: [post, ...document.posts] });
    setFilter("all");
    setQuery("");
    setActiveId(post.id);
  };
  const duplicate = (post: BlogPost) => {
    if (atLimit) return;
    const copy = duplicateBlogPost(post, t("blog.copySuffix"), document.posts);
    const index = document.posts.findIndex((item) => item.id === post.id);
    const posts = [...document.posts];
    posts.splice(index + 1, 0, copy);
    onChange({ ...document, posts });
    setActiveId(copy.id);
  };
  const remove = (id: string) => {
    onChange({
      ...document,
      posts: document.posts.filter((post) => post.id !== id),
    });
    setActiveId(null);
  };

  const views = [
    ["posts", t("blog.posts")],
    ["imported", t("blog.imported")],
    ["csv", t("blog.csvImports")],
    ["rss", t("blog.rssImports")],
    ["comments", t("blog.comments")],
  ] as const;

  return (
    <div className="flex flex-col gap-4">
      <nav aria-label={t("blog.views")} className="flex flex-wrap gap-4 border-b">
        {views.map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setView(value)}
            aria-current={view === value ? "page" : undefined}
            className={cn(
              sitesPressClass,
              "border-b-2 pb-3 text-sm font-medium",
              view === value
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </nav>

      {view !== "posts" ? (
        <Card className="p-5">
          <p className="text-sm text-muted-foreground">
            {view === "imported"
              ? t("blog.importedPlanned")
              : view === "comments"
                ? t("blog.commentsPlanned")
                : t("blog.importsPlanned")}
          </p>
        </Card>
      ) : active ? (
        <BlogPostEditor
          key={active.id}
          post={active}
          posts={document.posts}
          blogPath={blogPath}
          objectId={objectId}
          onFlushForPreview={onFlushForPreview}
          onChange={replacePost}
          onBack={() => setActiveId(null)}
          onDuplicate={() => duplicate(active)}
          onDelete={() => remove(active.id)}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="blogeditor-siteaddress">{t("blog.siteAddress")}</FieldLabel>
              <Input
                id="blogeditor-siteaddress"
                dir="ltr"
                value={document.slug}
                maxLength={120}
                onChange={(event) => onChange({ ...document, slug: event.target.value })}
                placeholder={t("blog.siteAddressPlaceholder")}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="blogeditor-description">{t("common.description")}</FieldLabel>
              <Input
                id="blogeditor-description"
                dir="auto"
                value={document.metaDescription}
                maxLength={100}
                onChange={(event) =>
                  onChange({ ...document, metaDescription: event.target.value })
                }
                placeholder={t("blog.blogDescriptionPlaceholder")}
              />
              <FieldDescription className="tabular-nums">
                {document.metaDescription.length}/100
              </FieldDescription>
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={addPost} disabled={atLimit}>
              <PlusIcon className="size-4" /> {t("blog.newPost")}
            </Button>
            {document.posts.length > 0 ? (
              <>
                <div className="relative min-w-48 flex-1 sm:max-w-xs sm:flex-none">
                  <SearchIcon
                    className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    type="search"
                    className="ps-8"
                    aria-label={t("blog.searchPosts")}
                    placeholder={t("blog.searchPosts")}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </div>
                <div role="group" aria-label={t("blog.filterByStatus")} className="flex gap-1">
                  {STATUS_FILTERS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={filter === value}
                      onClick={() => setFilter(value)}
                      className={cn(
                        sitesPressClass,
                        "h-7 rounded-md px-2.5 text-xs font-medium",
                        filter === value
                          ? "bg-secondary text-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {value === "all" ? t("blog.filterAll") : t(`blog.status.${value}`)}
                    </button>
                  ))}
                </div>
                <ManageFieldsButton manager={cols.managerProps} className="ms-auto" />
              </>
            ) : null}
          </div>

          <Card className="py-0">
            {document.posts.length === 0 ? (
              <Empty className="py-16">
                <EmptyHeader>
                  <FileTextIcon className="size-6 text-muted-foreground" aria-hidden />
                  <EmptyTitle>{t("blog.noPosts")}</EmptyTitle>
                  <EmptyDescription>{t("blog.noPostsHint")}</EmptyDescription>
                </EmptyHeader>
                <Button onClick={addPost}>
                  <PlusIcon className="size-4" /> {t("blog.newPost")}
                </Button>
              </Empty>
            ) : visible.length === 0 ? (
              <p className="px-4 py-12 text-center text-sm text-muted-foreground">
                {t("blog.noMatches")}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("blog.post")}</TableHead>
                    {cols.isVisible("lastUpdated") && (
                      <TableHead>{t("common.lastUpdated")}</TableHead>
                    )}
                    {cols.isVisible("category") && <TableHead>{t("blog.category")}</TableHead>}
                    {cols.isVisible("words") && (
                      <TableHead className="text-end">{t("blog.words")}</TableHead>
                    )}
                    {cols.isVisible("status") && <TableHead>{t("common.status")}</TableHead>}
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((post) => (
                    <TableRow key={post.id}>
                      <TableCell className="max-w-xs">
                        <button
                          type="button"
                          onClick={() => setActiveId(post.id)}
                          className={cn(
                            sitesPressClass,
                            "block max-w-full truncate rounded-sm text-start font-medium hover:underline",
                          )}
                        >
                          {post.title || t("blog.untitled")}
                        </button>
                        <p className="truncate text-xs text-muted-foreground" dir="ltr">
                          /{post.slug}
                        </p>
                      </TableCell>
                      {cols.isVisible("lastUpdated") && (
                        <TableCell
                          className="whitespace-nowrap text-muted-foreground"
                          suppressHydrationWarning
                        >
                          {format.dateTime(new Date(post.updatedAt), { dateStyle: "medium" })}
                        </TableCell>
                      )}
                      {cols.isVisible("category") && <TableCell>{post.category}</TableCell>}
                      {cols.isVisible("words") && (
                        <TableCell className="text-end tabular-nums">
                          <PostWords content={post.content} />
                        </TableCell>
                      )}
                      {cols.isVisible("status") && (
                        <TableCell>
                          <Badge variant={post.status === "published" ? "default" : "secondary"}>
                            {t(`blog.status.${post.status}`)}
                          </Badge>
                        </TableCell>
                      )}
                      <TableCell>
                        <IconButton
                          label={t("blog.duplicatePost")}
                          disabled={atLimit}
                          onClick={() => duplicate(post)}
                        >
                          <CopyIcon />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
