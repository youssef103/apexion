"use client";

import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldDescription,
  FieldLabel,
  IconButton,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@systemcraft/design-system/components";
import {
  ArrowLeftIcon,
  CopyIcon,
  EyeIcon,
  SparklesIcon,
  Trash2Icon,
  WandSparklesIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { PreviewLink } from "./preview-link";
import { sitePreviewPath } from "@/lib/sites/preview";
import { useId, useState } from "react";
import type { BlogPost } from "@systemcraft/shared";
import {
  htmlToText,
  isLegacyScheduled,
  isValidSlug,
  parseKeywords,
  postStats,
  retitlePost,
  setBlogStatus,
  slugify,
  uniquePostSlug,
  updateBlogPost,
  type EditableBlogStatus,
} from "../blog-editor-logic";
import { BlogRichEditor } from "./blog-rich-editor";
import { DraftInput } from "./draft-input";
import {
  SEO_DESCRIPTION_RECOMMENDED,
  seoDescriptionState,
  serpPreview,
} from "./seo-helpers";

const EXCERPT_MAX = 250;

/** Excerpt suggestion: the first sentences of the post, cut at a word boundary. */
function suggestExcerpt(html: string): string {
  const text = htmlToText(html);
  if (text.length <= SEO_DESCRIPTION_RECOMMENDED) return text;
  const cut = text.slice(0, SEO_DESCRIPTION_RECOMMENDED);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Full-width editor for one post: writing surface plus publishing, URL and search settings. */
export function BlogPostEditor({
  post,
  posts,
  blogPath,
  objectId,
  onFlushForPreview,
  onChange,
  onBack,
  onDuplicate,
  onDelete,
}: {
  post: BlogPost;
  posts: readonly BlogPost[];
  /** Public base path of the blog, for the URL preview. */
  blogPath: string;
  objectId: string;
  onFlushForPreview: () => Promise<boolean>;
  onChange: (post: BlogPost) => void;
  onBack: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("sites");
  const ids = useId();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const stats = postStats(post);
  const patch = (changes: Partial<Omit<BlogPost, "id">>) =>
    onChange(updateBlogPost(post, changes));
  const slugTaken = (slug: string) =>
    posts.some((other) => other.id !== post.id && other.slug === slug);
  const normalizeSlug = (text: string) =>
    text.trim().toLowerCase().replace(/[\s_]+/g, "-");
  const titleMissing = post.title.trim().length === 0;
  const preview = serpPreview({
    title: post.title,
    fallbackTitle: t("blog.untitled"),
    description: post.description,
  });
  const descriptionState = seoDescriptionState(post.description);
  const statusItems: Array<{ value: string; label: string }> = [
    { value: "draft", label: t("blog.status.draft") },
    { value: "published", label: t("blog.status.published") },
    ...(isLegacyScheduled(post)
      ? [{ value: "scheduled", label: t("blog.status.scheduled") }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeftIcon className="size-4 rtl:-scale-x-100" /> {t("blog.backToPosts")}
        </Button>
        <Badge variant={post.status === "published" ? "default" : "secondary"}>
          {t(`blog.status.${post.status}`)}
        </Badge>
        <div className="ms-auto flex items-center gap-1">
          <PreviewLink
            href={sitePreviewPath(objectId, { page: post.slug })}
            label={t("blog.previewPost")}
            icon={<EyeIcon className="size-4" />}
            flush={onFlushForPreview}
          />
          <IconButton label={t("blog.duplicatePost")} onClick={onDuplicate}>
            <CopyIcon />
          </IconButton>
          <IconButton label={t("blog.deletePost")} onClick={() => setConfirmDelete(true)}>
            <Trash2Icon />
          </IconButton>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-3">
          <Input
            aria-label={t("common.title")}
            aria-invalid={titleMissing || undefined}
            placeholder={t("blog.titlePlaceholder")}
            value={post.title}
            maxLength={200}
            dir="auto"
            className="h-12 text-xl font-semibold md:text-xl"
            onChange={(event) =>
              onChange(retitlePost(post, event.target.value, posts))
            }
          />
          {titleMissing ? (
            <p className="-mt-1 text-xs text-destructive" role="alert">
              {t("blog.titleRequired")}
            </p>
          ) : null}
          <BlogRichEditor
            key={post.id}
            value={post.content}
            onChange={(html) => patch({ content: html })}
            placeholder={t("blog.writePost")}
            ariaLabel={t("blog.postContent")}
          />
          <p
            className="flex flex-wrap gap-x-4 text-xs text-muted-foreground tabular-nums"
            aria-live="polite"
          >
            <span>{t("blog.wordCount", { count: stats.words })}</span>
            <span>
              {stats.words === 0
                ? t("blog.readingTimeEmpty")
                : t("blog.readingTime", { minutes: stats.minutes })}
            </span>
          </p>
        </div>

        <aside className="flex min-w-0 flex-col gap-5 rounded-xl border p-4 xl:self-start">
          <section className="flex flex-col gap-2">
            <Field>
              <FieldLabel htmlFor={`${ids}-status`}>{t("blog.publishSettings")}</FieldLabel>
              <Select
                value={post.status}
                items={statusItems}
                onValueChange={(value) => {
                  if (value === "draft" || value === "published") {
                    onChange(setBlogStatus(post, value as EditableBlogStatus));
                  }
                }}
              >
                <SelectTrigger id={`${ids}-status`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusItems.map((item) => (
                    <SelectItem
                      key={item.value}
                      value={item.value}
                      disabled={item.value === "scheduled"}
                    >
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>
                {t(`blog.statusNote.${post.status}`)}
              </FieldDescription>
            </Field>
          </section>

          <section className="flex flex-col gap-2 border-t pt-4">
            <Field>
              <FieldLabel htmlFor={`${ids}-slug`}>{t("blog.urlSlug")}</FieldLabel>
              <div className="flex gap-2">
                <DraftInput
                  id={`${ids}-slug`}
                  dir="ltr"
                  value={post.slug}
                  maxLength={120}
                  isValid={(text) =>
                    isValidSlug(normalizeSlug(text)) && !slugTaken(normalizeSlug(text))
                  }
                  onCommit={(text) => patch({ slug: normalizeSlug(text) })}
                />
                <IconButton
                  label={t("blog.slugFromTitle")}
                  variant="outline"
                  size="icon"
                  disabled={titleMissing}
                  onClick={() => patch({ slug: uniquePostSlug(post.title, posts, post.id) })}
                >
                  <WandSparklesIcon />
                </IconButton>
              </div>
              <FieldDescription dir="ltr" className="truncate">
                {blogPath}/{post.slug || slugify(post.title) || "post"}
              </FieldDescription>
              {post.status === "published" ? (
                <FieldDescription>{t("blog.slugLiveWarning")}</FieldDescription>
              ) : null}
            </Field>
          </section>

          <section className="flex flex-col gap-3 border-t pt-4">
            <Field>
              <FieldLabel htmlFor={`${ids}-category`}>{t("blog.category")}</FieldLabel>
              <Input
                id={`${ids}-category`}
                value={post.category}
                maxLength={80}
                onChange={(event) => patch({ category: event.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${ids}-author`}>{t("blog.author")}</FieldLabel>
              <Input
                id={`${ids}-author`}
                value={post.author}
                maxLength={80}
                onChange={(event) => patch({ author: event.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${ids}-keywords`}>{t("blog.keywords")}</FieldLabel>
              <DraftInput
                id={`${ids}-keywords`}
                value={post.keywords.join(", ")}
                isValid={() => true}
                onCommit={(text) => patch({ keywords: parseKeywords(text) })}
              />
              <FieldDescription>
                {t("blog.keywordCount", { count: post.keywords.length })}
              </FieldDescription>
            </Field>
          </section>

          <section className="flex flex-col gap-2 border-t pt-4">
            <Field>
              <FieldLabel htmlFor={`${ids}-excerpt`}>{t("blog.postDescription")}</FieldLabel>
              <Textarea
                id={`${ids}-excerpt`}
                rows={4}
                maxLength={EXCERPT_MAX}
                dir="auto"
                value={post.description}
                onChange={(event) => patch({ description: event.target.value })}
              />
              <div className="flex items-center justify-between gap-2">
                <p
                  className={
                    descriptionState === "long"
                      ? "text-xs text-destructive tabular-nums"
                      : "text-xs text-muted-foreground tabular-nums"
                  }
                >
                  {post.description.length}/{EXCERPT_MAX}
                </p>
                {!post.description.trim() && stats.words > 0 ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => patch({ description: suggestExcerpt(post.content) })}
                  >
                    <SparklesIcon /> {t("blog.excerptFromContent")}
                  </Button>
                ) : null}
              </div>
            </Field>
            <div className="rounded-lg bg-muted/50 p-3" dir="auto">
              <p className="text-xs font-medium text-muted-foreground">{t("seo.preview")}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground" dir="ltr">
                {blogPath}/{post.slug}
              </p>
              <p className="mt-0.5 text-base leading-snug font-medium text-primary">
                {preview.title}
              </p>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {preview.description || t("seo.noDescription")}
              </p>
            </div>
          </section>
        </aside>
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("blog.deleteTitle", { title: post.title || t("blog.untitled") })}</DialogTitle>
            <DialogDescription>{t("blog.deleteBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmDelete(false);
                onDelete();
              }}
            >
              {t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
